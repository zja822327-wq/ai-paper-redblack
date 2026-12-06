// Submission handler: validates a nomination/appeal from the site's form and files it as a
// GitHub issue in the moderation queue using the maintainer's token. Nominators need no
// account, and nothing identifying them (IP, user agent) is stored or forwarded.
//
// The issue body uses the same readable format as the form's GitHub fallback, so
// scripts/ingest.js parses both the same way.
//
// Environment:
//   GITHUB_TOKEN     required  fine-grained token, this repo only, Issues: read & write
//   REPO             optional  default below
//   ALLOWED_ORIGINS  optional  comma-separated; default below

const DEFAULT_REPO = "zja822327-wq/ai-paper-redblack";
const DEFAULT_ORIGINS = "https://zja822327-wq.github.io";

export const TAGS = {
  black: ["Overclaiming / hype", "Not reproducible", "Cherry-picked comparison", "Missing or weak baselines",
    "Test-set leakage", "Incremental / low novelty", "AI-generated slop", "Other"],
  red: ["Deep insight", "Rigorous experiments", "Fully reproducible", "Field-defining idea",
    "Exceptionally clear", "Other"],
};
const KINDS = { group: "Lab / research group", person: "Individual researcher", team: "Company / industry team" };
const MIN_ELAPSED_MS = 4000;

const clean = (s, max) => String(s ?? "").replace(/\r/g, "").replace(/\u0000/g, "").trim().slice(0, max);
// Stop @mentions pinging people, and escape lines that would look like our section headings.
const freeText = (s) => s.replace(/@/g, "@\u200b").replace(/<!--|-->/g, "")
  .split("\n").map((l) => l.replace(/^(\s*)#/, "$1\\#").replace(/^(\s*)\*\*(List|Name|Type|Homepage|Link|Tags|Entry):\*\*/i, "$1\\*\\*$2:\\*\\*")).join("\n");
const oneLine = (s) => freeText(s.replace(/\s+/g, " ").trim());
const isUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes("."); } catch { return false; } };

export function validateNomination(b) {
  const errors = [];
  const list = b.list === "red" || b.list === "black" ? b.list : "";
  if (!list) errors.push("Pick a list.");
  const name = clean(b.name, 120);
  if (!name) errors.push("Name is required.");
  const kind = KINDS[b.kind] ? b.kind : "group";
  const homepage = clean(b.homepage, 300);
  if (homepage && !isUrl(homepage)) errors.push("Homepage must be a full http(s) link.");
  const reason = clean(b.reason, 2000);
  if (reason.length < 40) errors.push("Reason must be at least 40 characters.");
  const papersIn = Array.isArray(b.papers) ? b.papers.slice(0, 5) : [];
  if (!papersIn.length) errors.push("Add at least one paper.");
  const papers = papersIn.map((p, i) => {
    const url = clean(p?.url, 300), title = clean(p?.title, 300), note = clean(p?.note, 1500);
    const tags = [...new Set((Array.isArray(p?.tags) ? p.tags : []).filter((t) => list && TAGS[list].includes(t)))];
    if (!isUrl(url)) errors.push(`Paper ${i + 1}: link must be a full http(s) URL.`);
    if (!title) errors.push(`Paper ${i + 1}: title is required.`);
    if (!tags.length) errors.push(`Paper ${i + 1}: pick at least one tag.`);
    if (note.length < 20) errors.push(`Paper ${i + 1}: description must be at least 20 characters.`);
    return { url, title, tags, note };
  });
  return { errors, data: { list, name, kind, homepage, reason, papers } };
}

export function renderNomination(d) {
  const L = d.list === "red" ? "Red" : "Black";
  const out = [
    "*Submitted anonymously through the site's form.*",
    "",
    `**List:** ${L} List`,
    `**Name:** ${oneLine(d.name)}`,
    `**Type:** ${KINDS[d.kind]}`,
    `**Homepage:** ${d.homepage || "-"}`,
    "", "#### Why", freeText(d.reason),
  ];
  d.papers.forEach((p, i) => {
    out.push("", `#### Paper ${i + 1}: ${oneLine(p.title)}`, `**Link:** ${p.url}`, `**Tags:** ${p.tags.join(" · ")}`, "", freeText(p.note));
  });
  out.push("", "<!-- Moderators: add `approved` to publish, or close with a comment to reject. -->");
  return {
    title: `[${L}] ${oneLine(d.name)}`.slice(0, 200),
    body: out.join("\n"),
    labels: ["submission", `${d.list}-list`, "pending"],
  };
}

export function validateAppeal(b) {
  const errors = [];
  const entry = Number.isInteger(b.entry) && b.entry > 0 ? b.entry : 0;
  if (!entry) errors.push("Choose an entry.");
  const argument = clean(b.argument, 3000);
  if (argument.length < 40) errors.push("Explanation must be at least 40 characters.");
  const evidence = clean(b.evidence, 2000);
  if (!evidence) errors.push("Evidence is required.");
  return { errors, data: { entry, argument, evidence } };
}

export function renderAppeal(d) {
  return {
    title: `[Appeal] #${d.entry}`,
    body: [
      "*Submitted anonymously through the site's form.*", "",
      `**Entry:** #${d.entry}`, "", "#### What's wrong", freeText(d.argument), "", "#### Counter-evidence", freeText(d.evidence),
      "", "<!-- Moderators: if this has merit, add `contested` to the original entry; if upheld, add `removed` or edit it. -->",
    ].join("\n"),
    labels: ["appeal"],
  };
}

async function fileIssue(env, issue) {
  const r = await fetch(`https://api.github.com/repos/${env.REPO || DEFAULT_REPO}/issues`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "red-black-list-submit",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(issue),
  });
  if (!r.ok) throw new Error(`GitHub API ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

export async function handle(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(",").map((s) => s.trim()).filter(Boolean);
  const cors = {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
    status, headers: { ...cors, "Content-Type": "application/json" } });

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ ok: false, error: "POST only." }, 405);
  if (!allowed.includes(origin)) return json({ ok: false, error: "Origin not allowed." }, 403);
  if (!env.GITHUB_TOKEN) return json({ ok: false, error: "Submissions aren't configured yet." }, 503);

  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  if (!b || typeof b !== "object") return json({ ok: false, error: "Invalid request." }, 400);

  // Bots fill the hidden field or submit instantly; pretend success so they don't adapt.
  if (b.website) return json({ ok: true });
  if (!(Number(b.elapsed) >= MIN_ELAPSED_MS)) {
    return json({ ok: false, error: "That was fast. Please review your entry and submit again." }, 400);
  }

  let v, issue;
  if (b.type === "nomination") { v = validateNomination(b); if (!v.errors.length) issue = renderNomination(v.data); }
  else if (b.type === "appeal") { v = validateAppeal(b); if (!v.errors.length) issue = renderAppeal(v.data); }
  else return json({ ok: false, error: "Unknown submission type." }, 400);
  if (v.errors.length) return json({ ok: false, error: v.errors.join(" ") }, 400);

  try {
    const created = await fileIssue(env, issue);
    return json({ ok: true, number: created.number, issue_url: created.html_url });
  } catch (e) {
    console.error(e.message);
    return json({ ok: false, error: "Couldn't file your submission right now. Please try again later." }, 502);
  }
}
