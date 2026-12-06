#!/usr/bin/env node
// Turns a labeled nomination issue into / updates an entry in data/entries.json.
//   label "approved"  -> read the nomination data and add (or replace) the entry
//   label "contested" -> mark the entry as under appeal (unlabel clears it)
//   label "removed"   -> hide the entry from the site (kept in JSON for the record)
// Nomination issues are filed by the Cloudflare Worker (worker/worker.js), which embeds
// the structured submission as base64 JSON in an <!-- rb-data:... --> comment.
// On validation failure writes the reason to ingest_error.txt and exits 1.
const fs = require("fs");
const path = require("path");

const DATA = path.join(__dirname, "..", "data", "entries.json");
const ERR = path.join(process.cwd(), "ingest_error.txt");

const event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const { action, issue, label } = event;

function fail(msg) {
  fs.writeFileSync(ERR, msg + "\n");
  console.error(msg);
  process.exit(1);
}

const isUrl = (u) => /^https?:\/\/[^\s]+\.[^\s]+/.test(u || "");

function readPayload(body) {
  const all = [...(body || "").matchAll(/<!--\s*rb-data:([A-Za-z0-9+/=]+)\s*-->/g)];
  if (!all.length) fail("This issue has no nomination data. Only nominations submitted through the site can be approved.");
  try {
    return JSON.parse(Buffer.from(all[all.length - 1][1], "base64").toString("utf8"));
  } catch {
    fail("The nomination data in this issue is corrupted.");
  }
}

function buildEntry() {
  // Site submissions are filed with the repo owner's token, so anything else is not from the form.
  const owner = process.env.GITHUB_REPOSITORY_OWNER;
  if (owner && issue.user?.login !== owner) {
    fail(`Only nominations filed through the site (by @${owner}'s worker) can be approved.`);
  }
  const d = readPayload(issue.body);
  const problems = [];
  if (d.list !== "red" && d.list !== "black") problems.push("Unknown list.");
  if (!d.name) problems.push("Missing name.");
  if ((d.reason || "").length < 40) problems.push("Reason is too short.");
  const papers = (d.papers || []).filter((p) => isUrl(p.url));
  if (!papers.length) problems.push("No paper with a valid link.");
  if (problems.length) fail("This nomination couldn't be added:\n- " + problems.join("\n- "));

  const categories = [...new Set(papers.flatMap((p) => p.tags || []))].filter((t) => t !== "Other");
  return {
    id: issue.number,
    list: d.list,
    kind: d.kind || "group",
    name: d.name,
    homepage: isUrl(d.homepage) ? d.homepage : "",
    categories: categories.length ? categories : ["Other"],
    reason: d.reason,
    cases: papers.map((p) => ({ title: p.title || p.url, url: p.url, tags: p.tags || [], note: p.note || "" })),
    evidence: "",
    issue_url: issue.html_url,
    submitted_at: issue.created_at,
    approved_at: new Date().toISOString(),
    contested: (issue.labels || []).some((l) => l.name === "contested"),
  };
}

const entries = JSON.parse(fs.readFileSync(DATA, "utf8"));
const idx = entries.findIndex((e) => e.id === issue.number);

if (label.name === "approved" && action === "labeled") {
  const entry = buildEntry();
  if (idx >= 0) entries[idx] = { ...entry, removed: false }; else entries.push(entry);
} else if (label.name === "contested" || label.name === "removed") {
  if (idx < 0) { console.log("No entry for this issue; nothing to do."); process.exit(0); }
  entries[idx][label.name] = action === "labeled";
} else {
  console.log("Irrelevant label event; nothing to do.");
  process.exit(0);
}

fs.writeFileSync(DATA, JSON.stringify(entries, null, 2) + "\n");
console.log(`Updated entry #${issue.number}`);
