#!/usr/bin/env node
// Turns a labeled nomination issue into / updates an entry in data/entries.json.
//   label "approved"  -> read the nomination data and add (or replace) the entry;
//                        removing "approved" deletes the entry
//   label "contested" -> mark the entry as under appeal (unlabel clears it)
//   label "removed"   -> hide the entry from the site (kept in JSON for the record)
// Nomination issues come from the site's form via the nomination.yml issue template; the body
// is readable Markdown with **List:** / **Name:** / #### Why / #### Paper N: lines, parsed below.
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

const KINDS = { "Lab / research group": "group", "Individual researcher": "person", "Company / industry team": "team" };
// Undo the form's escaping of leading "#" and zero-width spaces after "@".
const unesc = (s) => (s || "").replace(/\u200b/g, "").split("\n")
  .map((l) => l.replace(/^(\s*)\\#/, "$1#").replace(/^(\s*)\\\*\\\*(\w+):\\\*\\\*/, "$1**$2:**")).join("\n").trim();

function readPayload(body) {
  const text = (body || "").replace(/\r/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const field = (k) => ((text.match(new RegExp(`^\\*\\*${k}:\\*\\*[ \\t]*(.*)$`, "m")) || [])[1] || "").trim();
  const listRaw = field("List");
  const list = /^red/i.test(listRaw) ? "red" : /^black/i.test(listRaw) ? "black" : "";
  let reason = "";
  const papers = [];
  for (const part of text.split(/^####[ \t]+/m).slice(1)) {
    const nl = part.indexOf("\n");
    const head = (nl < 0 ? part : part.slice(0, nl)).trim();
    const rest = nl < 0 ? "" : part.slice(nl + 1);
    if (/^Why$/i.test(head)) { reason = unesc(rest); continue; }
    const m = head.match(/^Paper\s+\d+:\s*(.*)$/i);
    if (!m) continue;
    let url = "", tags = [];
    const noteLines = [];
    for (const l of rest.split("\n")) {
      const lm = l.match(/^\*\*Link:\*\*\s*(\S+)/);
      if (lm && !url) { url = lm[1]; continue; }
      const tm = l.match(/^\*\*Tags:\*\*\s*(.*)$/);
      if (tm && !tags.length) { tags = tm[1].split("·").map((t) => t.trim()).filter((t) => t && t.length <= 40).slice(0, 8); continue; }
      noteLines.push(l);
    }
    papers.push({ title: unesc(m[1]), url, tags, note: unesc(noteLines.join("\n")) });
  }
  const homepage = field("Homepage");
  return { list, name: unesc(field("Name")), kind: KINDS[field("Type")] || "group", homepage: homepage === "-" ? "" : homepage, reason, papers };
}

function buildEntry() {
  const d = readPayload(issue.body);
  const problems = [];
  if (d.list !== "red" && d.list !== "black") problems.push("The **List:** line must say Red List or Black List.");
  if (!d.name) problems.push("The **Name:** line is empty.");
  if ((d.reason || "").length < 40) problems.push("The #### Why section is missing or shorter than 40 characters.");
  const papers = (d.papers || []).filter((p) => isUrl(p.url));
  if (!papers.length) problems.push("No #### Paper section with a valid **Link:** line.");
  if (problems.length) fail("This nomination couldn't be added:\n- " + problems.join("\n- ") +
    "\n\nPlease edit the issue to fix it (or resubmit from the site's form), and a moderator will re-approve.");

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
} else if (label.name === "approved" && action === "unlabeled") {
  // Un-approving takes the entry off the site.
  if (idx < 0) { console.log("No entry for this issue; nothing to do."); process.exit(0); }
  entries.splice(idx, 1);
} else if (label.name === "contested" || label.name === "removed") {
  if (idx < 0) { console.log("No entry for this issue; nothing to do."); process.exit(0); }
  entries[idx][label.name] = action === "labeled";
} else {
  console.log("Irrelevant label event; nothing to do.");
  process.exit(0);
}

fs.writeFileSync(DATA, JSON.stringify(entries, null, 2) + "\n");
console.log(`Updated entry #${issue.number}`);
