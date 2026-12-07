// Parser for nomination issue bodies (shared by ingest.js and review.js).
// The body is readable Markdown: **List:** / **Name:** / **Type:** / **Homepage:** lines,
// a "#### Why" section, and "#### Paper N: Title" sections with **Link:** and **Tags:** lines.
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

module.exports = { readPayload, isUrl, unesc };
