#!/usr/bin/env node
// Automatic review of pending nominations. Two halves:
//   1. Claude Code (a scheduled task on the maintainer's machine) reads each new nomination and the
//      cited papers, judges it against the house rules, and pushes reviews/<issue>.json.
//   2. This script (run by .github/workflows/auto-review.yml on that push) re-runs mechanical rule
//      checks and publishes the nomination only if BOTH the rule checks and Claude's verdict pass.
//
//   node scripts/review.js review    check open `submission` + `pending` issues that have a verdict file
//                                    and no `auto-reviewed` label; publish passes via ingest.js;
//                                    write the outcome to review_state.json
//   node scripts/review.js finalize  after the data commit is pushed: comment, label, close approved
//
// Anything that fails is labelled `needs-work` with the reasons and left open for a human.
// To re-run the review on an issue, remove its `auto-reviewed` label and delete reviews/<issue>.json.
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { spawnSync } = require("child_process");
const { readPayload, isUrl } = require("./parse");

const ROOT = path.join(__dirname, "..");
const REPO = process.env.GITHUB_REPOSITORY;
const TOKEN = process.env.GITHUB_TOKEN;
const STATE = path.join(ROOT, "review_state.json");
const MAX_PER_RUN = 10;
const UA = "ai-paper-redblack-review";

// Tags and name matching come from the site's own config.js so they never drift.
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "config.js"), "utf8"), ctx);
const TAGS = Object.fromEntries(Object.entries(ctx.window.RB_TAGS).map(([k, v]) => [k, v.map((t) => t[0])]));
const nameKey = ctx.window.RB_NAMEKEY;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gh(p, opts = {}) {
  const r = await fetch(`https://api.github.com${p}`, {
    ...opts,
    headers: { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": UA,
      "X-GitHub-Api-Version": "2022-11-28", ...(opts.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (!r.ok && r.status !== 404) throw new Error(`GitHub ${opts.method || "GET"} ${p}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.status === 204 ? null : r.json().catch(() => null);
}

async function fetchText(url, ms = 15000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow", signal: ac.signal });
    return { status: r.status, text: await r.text() };
  } catch (e) {
    return { status: 0, text: "", error: e.name === "AbortError" ? "timed out" : e.message };
  } finally { clearTimeout(t); }
}

const words = (s) => new Set(String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2));
function titleMatch(a, b) {
  const A = words(a), B = words(b);
  if (!A.size || !B.size) return 0;
  let hit = 0; A.forEach((w) => B.has(w) && hit++);
  return hit / Math.min(A.size, B.size);
}
const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

// Look the paper up at its source. Returns { ok, title, abstract, note }.
async function lookupPaper(url) {
  const ax = url.match(/arxiv\.org\/(?:abs|pdf|html)\/([a-z\-.]*\/?\d{4}\.\d{4,5}|[a-z\-.]+\/\d{7})(?:v\d+)?/i);
  if (ax) {
    await sleep(3000); // arXiv API asks for at most one request every 3 seconds
    const r = await fetchText(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(ax[1])}`);
    const entry = (r.text.match(/<entry>([\s\S]*?)<\/entry>/) || [])[1] || "";
    const title = decode(((entry.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "").replace(/\s+/g, " ").trim());
    if (!title || /^Error$/i.test(title)) return { ok: false, note: `arXiv has no paper with id ${ax[1]}` };
    const abstract = decode(((entry.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || "").replace(/\s+/g, " ").trim());
    return { ok: true, title, abstract, source: "arXiv" };
  }
  const or = url.match(/openreview\.net\/(?:forum|pdf)\?id=([\w-]+)/i);
  if (or) {
    const r = await fetchText(`https://api2.openreview.net/notes?id=${encodeURIComponent(or[1])}`);
    try {
      const c = JSON.parse(r.text).notes[0].content;
      return { ok: true, title: c.title?.value || c.title, abstract: c.abstract?.value || c.abstract || "", source: "OpenReview" };
    } catch {
      return r.status && r.status < 400 ? { ok: true, note: "OpenReview page loads but metadata was unavailable" }
        : { ok: false, note: `OpenReview id ${or[1]} not found (${r.status || r.error})` };
    }
  }
  const r = await fetchText(url);
  if (!r.status || r.status >= 400) return { ok: false, note: `link doesn't load (${r.status || r.error})` };
  const title = decode(((r.text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").replace(/\s+/g, " ").trim());
  return { ok: true, title, abstract: "", source: "web page", loose: true };
}

async function ruleChecks(d, entries) {
  const checks = [];
  const add = (ok, label, detail = "") => checks.push({ ok, label, detail });
  add(d.list === "red" || d.list === "black", "List is Red or Black");
  add(!!d.name, "Target name present");
  add((d.reason || "").length >= 40, "Reason is at least 40 characters");
  add(d.papers.length >= 1, "At least one paper");
  const papers = [];
  for (const [i, p] of d.papers.entries()) {
    const n = `Paper ${i + 1}`;
    const badTags = p.tags.filter((t) => !(TAGS[d.list] || []).includes(t));
    add(p.tags.length > 0 && !badTags.length, `${n}: tags valid for this list`, badTags.join(", "));
    add((p.note || "").length >= 20, `${n}: description at least 20 characters`);
    if (!isUrl(p.url)) { add(false, `${n}: has a link`); continue; }
    const meta = await lookupPaper(p.url);
    add(meta.ok, `${n}: paper exists at the link`, meta.note || meta.source || "");
    if (meta.ok && meta.title && !meta.loose) {
      const score = titleMatch(p.title, meta.title);
      add(score >= 0.6, `${n}: title matches the source`, score >= 0.6 ? "" : `source title: "${meta.title}"`);
    }
    papers.push({ ...p, source_title: meta.title || "", abstract: (meta.abstract || "").slice(0, 1500) });
  }
  const key = nameKey(d.name);
  const same = entries.filter((e) => !e.removed && nameKey(e.name) === key);
  const dupPaper = d.papers.filter((p) => same.some((e) => e.list === d.list && (e.cases || []).some((c) => c.url === p.url)));
  add(!dupPaper.length, "Not a repeat of a paper already cited for this target", dupPaper.map((p) => p.url).join(", "));
  const other = same.find((e) => e.list !== d.list);
  add(!other, "Target isn't on the opposite list", other ? `already on the ${other.list === "red" ? "Red" : "Black"} List` : "");
  return { checks, papers };
}

const REQUIRED = ["no_personal_attack", "specific_evidence", "tags_fit", "pattern_not_one_off", "consistent_with_paper", "no_manipulation"];

// Claude's verdict, written by the scheduled Claude Code task. Returns null if not reviewed yet.
function readVerdict(n) {
  const f = path.join(ROOT, "reviews", `${n}.json`);
  if (!fs.existsSync(f)) return null;
  try {
    const v = JSON.parse(fs.readFileSync(f, "utf8"));
    const checks = Object.entries(v.checks || {}).map(([k, x]) => ({ key: k, ok: x?.ok === true, why: String(x?.why || "") }));
    const complete = REQUIRED.every((k) => checks.some((c) => c.key === k));
    return { model: v.reviewer || "Claude Code", checks, summary: String(v.summary || ""),
      pass: complete && v.verdict === "pass" && checks.every((c) => c.ok) };
  } catch (e) {
    return { model: "Claude Code", checks: [{ key: "verdict_file", ok: false, why: `unreadable: ${e.message}` }], summary: "", pass: false };
  }
}

const LABELS = { no_personal_attack: "No personal attacks", specific_evidence: "Specific, verifiable evidence",
  tags_fit: "Tags fit the descriptions", pattern_not_one_off: "A pattern, not a one-off",
  consistent_with_paper: "Consistent with the papers", no_manipulation: "No attempt to game the review",
  verdict_file: "Review file readable" };

function report(rules, ai, approved) {
  const row = (ok, label, detail) => `| ${ok ? "✅" : "❌"} | ${label} | ${(detail || "").replace(/\|/g, "\\|").replace(/\n/g, " ")} |`;
  return [
    approved
      ? "### ✅ Auto-approved\nEvery check passed, so this nomination is now on the site. A moderator can unpublish it at any time by removing the `approved` label."
      : "### ⚠️ Needs a human look\nAt least one check didn't pass, so this wasn't published automatically. A moderator can still approve it by adding the `approved` label, or close it.",
    "", "| | Check | Detail |", "|---|---|---|",
    ...rules.map((c) => row(c.ok, c.label, c.detail)),
    ...ai.checks.map((c) => row(c.ok, `Claude: ${LABELS[c.key] || c.key}`, c.why)),
    "", ai.summary ? `**Claude's summary:** ${ai.summary}` : "",
    "", "<sub>Automated review. Remove the `auto-reviewed` label to run it again.</sub>",
  ].join("\n");
}

async function review() {
  const entries = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "entries.json"), "utf8"));
  const issues = (await gh(`/repos/${REPO}/issues?state=open&labels=submission,pending&per_page=50&sort=created&direction=asc`)) || [];
  const todo = issues.filter((i) => !i.pull_request && !i.labels.some((l) => l.name === "auto-reviewed")).slice(0, MAX_PER_RUN);
  console.log(`::notice::${todo.length} nomination(s) to review`);
  const state = { results: [] };
  for (const issue of todo) {
    const ai = readVerdict(issue.number);
    if (!ai) { console.log(`::notice::#${issue.number}: waiting for Claude's review`); continue; }
    const d = readPayload(issue.body);
    const { checks } = await ruleChecks(d, entries);
    let approved = checks.every((c) => c.ok) && ai.pass;
    if (approved) {
      const evPath = path.join(ROOT, `review_event_${issue.number}.json`);
      fs.writeFileSync(evPath, JSON.stringify({ action: "labeled", label: { name: "approved" }, issue }));
      const run = spawnSync("node", [path.join(__dirname, "ingest.js")], { env: { ...process.env, GITHUB_EVENT_PATH: evPath }, encoding: "utf8" });
      fs.unlinkSync(evPath);
      if (run.status !== 0) {
        approved = false;
        checks.push({ ok: false, label: "Publishing step", detail: (run.stderr || run.stdout || "").trim().slice(0, 300) });
      } else {
        entries.splice(0, entries.length, ...JSON.parse(fs.readFileSync(path.join(ROOT, "data", "entries.json"), "utf8")));
      }
    }
    console.log(`::notice::#${issue.number}: ${approved ? "approved" : "needs work"}`);
    state.results.push({ number: issue.number, approved, body: report(checks, ai, approved) });
  }
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2));
}

async function finalize() {
  if (!fs.existsSync(STATE)) return;
  const { results } = JSON.parse(fs.readFileSync(STATE, "utf8"));
  for (const r of results) {
    const base = `/repos/${REPO}/issues/${r.number}`;
    await gh(`${base}/comments`, { method: "POST", body: JSON.stringify({ body: r.body }) });
    await gh(`${base}/labels/pending`, { method: "DELETE" });
    await gh(`${base}/labels`, { method: "POST", body: JSON.stringify({ labels: r.approved ? ["approved", "auto-reviewed"] : ["needs-work", "auto-reviewed"] }) });
    if (r.approved) await gh(base, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "completed" }) });
  }
  fs.unlinkSync(STATE);
}

(process.argv[2] === "finalize" ? finalize : review)().catch((e) => { console.error(e); process.exit(1); });
