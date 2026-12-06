#!/usr/bin/env node
// Turns a labeled submission issue into / updates an entry in data/entries.json.
//   label "approved"  -> parse the issue form and add (or replace) the entry
//   label "contested" -> mark the entry as having an open appeal (unlabel clears it)
//   label "removed"   -> hide the entry from the site (kept in JSON for the record)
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

// Issue forms render as "### <label>\n\n<value>" blocks.
function parseSections(body) {
  const out = {};
  let cur = null;
  for (const line of (body || "").replace(/\r/g, "").split("\n")) {
    const m = line.match(/^###\s+(.+?)\s*$/);
    if (m) { cur = m[1]; out[cur] = []; continue; }
    if (cur) out[cur].push(line);
  }
  for (const k of Object.keys(out)) {
    const v = out[k].join("\n").trim();
    out[k] = v === "_No response_" ? "" : v;
  }
  return out;
}

const checked = (s) => (s || "").split("\n")
  .map((l) => l.match(/^\s*-\s*\[[xX]\]\s+(.+?)\s*$/)).filter(Boolean).map((m) => m[1]);

const URL_RE = /https?:\/\/[^\s|<>"')]+/;

function parseCases(s) {
  return (s || "").split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
    const url = (line.match(URL_RE) || [""])[0];
    const parts = line.split("|").map((p) => p.trim());
    let title = "", note = "";
    if (parts.length >= 3) { title = parts[0]; note = parts.slice(2).join(" | "); }
    else if (parts.length === 2) { title = parts[0].includes(url) && url ? "" : parts[0]; note = parts[1].includes(url) && url ? "" : parts[1]; }
    else { title = line.replace(url, "").trim(); }
    return { title: title.replace(URL_RE, "").trim() || url, url, note };
  });
}

function buildEntry() {
  const f = parseSections(issue.body);
  const labels = (issue.labels || []).map((l) => l.name);
  const list = labels.includes("red-list") ? "red" : labels.includes("black-list") ? "black" : "";
  const kind = { "Lab / research group": "group", "Individual researcher": "person", "Company / industry team": "team" }[f["Target type"]] || "group";
  const name = (f["Target name"] || "").trim();
  const reason = (f["Why it belongs on this list"] || "").trim();
  const cases = parseCases(f["Example papers"]);
  const categories = checked(f["Reasons"]).map((c) => c.replace(/\s*\(explain below\)$/, ""));
  const homepage = (f["Homepage"] || "").match(URL_RE)?.[0] || "";

  const problems = [];
  if (!list) problems.push("The issue needs a `red-list` or `black-list` label.");
  if (!name) problems.push("Target name is missing.");
  if (reason.length < 40) problems.push("The reason is too short (at least 40 characters).");
  if (!cases.some((c) => c.url)) problems.push("Example papers must include at least one http(s) link.");
  if (!categories.length) problems.push("Pick at least one reason.");
  if (checked(f["Confirmation"]).length < 3) problems.push("All confirmation boxes must be ticked.");
  if (problems.length) fail("This nomination couldn't be added:\n- " + problems.join("\n- ") +
    "\n\nPlease edit the issue to fix it; a moderator will re-approve.");

  return {
    id: issue.number,
    list, kind, name, homepage, categories, reason, cases,
    evidence: (f["Additional evidence"] || "").trim(),
    issue_url: issue.html_url,
    submitted_at: issue.created_at,
    approved_at: new Date().toISOString(),
    contested: labels.includes("contested"),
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
