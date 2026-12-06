// Cloudflare Worker: receives nominations/appeals from the site and files them as
// GitHub issues in the moderation queue, using the maintainer's token.
// Submitters need no account, and nothing identifying them (IP, user agent) is stored.
//
// Environment (Workers → Settings → Variables and Secrets):
//   GITHUB_TOKEN     secret  fine-grained token, this repo only, Issues: read & write
//   REPO             text    e.g. zja822327-wq/ai-paper-redblack
//   ALLOWED_ORIGINS  text    comma-separated, e.g. https://zja822327-wq.github.io
//   TURNSTILE_SECRET secret  optional; enables Cloudflare Turnstile bot check
//   RATE_LIMITER     binding optional; Workers rate-limiting binding

const TAGS = {
  black: ["Overclaiming / hype", "Not reproducible", "Cherry-picked comparison", "Missing or weak baselines",
    "Test-set leakage", "Incremental / low novelty", "AI-generated slop", "Other"],
  red: ["Deep insight", "Rigorous experiments", "Fully reproducible", "Field-defining idea",
    "Exceptionally clear", "Other"],
};
const KINDS = { group: "Lab / research group", person: "Individual researcher", team: "Company / industry team" };
const MIN_ELAPSED_MS = 4000;

const clean = (s, max) => String(s ?? "").replace(/\r/g, "").replace(/\u0000/g, "").trim().slice(0, max);
// Stop @mentions from pinging people and stop users forging our data marker.
const safe = (s) => s.replace(/@/g, "@​").replace(/rb-data/gi, "rb​-data").replace(/<!--|-->/g, "");
const isUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes("."); } catch { return false; } };
const quote = (s) => s.split("\n").map((l) => `> ${l}`).join("\n");

function b64utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function validateNomination(b) {
  const errors = [];
  const list = b.list === "red" || b.list === "black" ? b.list : "";
  if (!list) errors.push("Pick a list.");
  const name = clean(b.name, 120);
  if (!name) errors.push("Name is required.");
  const kind = KINDS[b.kind] ? b.kind : "group";
  let homepage = clean(b.homepage, 300);
  if (homepage && !isUrl(homepage)) errors.push("Homepage must be a full http(s) link.");
  const reason = clean(b.reason, 2000);
  if (reason.length < 40) errors.push("Reason must be at least 40 characters.");
  const papersIn = Array.isArray(b.papers) ? b.papers.slice(0, 5) : [];
  if (!papersIn.length) errors.push("Add at least one paper.");
  const papers = papersIn.map((p, i) => {
    const url = clean(p?.url, 300), title = clean(p?.title, 300), note = clean(p?.note, 1500);
    const tags = (Array.isArray(p?.tags) ? p.tags : []).filter((t) => list && TAGS[list].includes(t));
    if (!isUrl(url)) errors.push(`Paper ${i + 1}: link must be a full http(s) URL.`);
    if (!title) errors.push(`Paper ${i + 1}: title is required.`);
    if (!tags.length) errors.push(`Paper ${i + 1}: pick at least one tag.`);
    if (note.length < 20) errors.push(`Paper ${i + 1}: description must be at least 20 characters.`);
    return { url, title, tags: [...new Set(tags)], note };
  });
  return { errors, data: { list, name, kind, homepage, reason, papers } };
}

function renderNomination(d) {
  const L = d.list === "red" ? "Red" : "Black";
  const payload = { v: 1, ...d };
  const papers = d.papers.map((p, i) =>
    `**${i + 1}. [${safe(p.title).replace(/[[\]]/g, "")}](${p.url})**\n` +
    `Tags: ${p.tags.map((t) => `\`${t}\``).join(" ")}\n\n${quote(safe(p.note))}`).join("\n\n");
  const body = [
    `## ${L} List nomination: ${safe(d.name)}`,
    `**Type:** ${KINDS[d.kind]}${d.homepage ? `  \n**Homepage:** ${d.homepage}` : ""}`,
    `### Why\n${quote(safe(d.reason))}`,
    `### Example papers\n${papers}`,
    `---\n*Submitted anonymously through the site. Moderators: add \`approved\` to publish, or close with a comment to reject.*`,
    `<!-- rb-data:${b64utf8(JSON.stringify(payload))} -->`,
  ].join("\n\n");
  return { title: `[${L}] ${safe(d.name)}`.slice(0, 200), body, labels: ["submission", `${d.list}-list`, "pending"] };
}

function validateAppeal(b) {
  const errors = [];
  const entry = Number.isInteger(b.entry) && b.entry > 0 ? b.entry : 0;
  if (!entry) errors.push("Choose an entry.");
  const argument = clean(b.argument, 3000);
  if (argument.length < 40) errors.push("Explanation must be at least 40 characters.");
  const evidence = clean(b.evidence, 2000);
  if (!evidence) errors.push("Evidence is required.");
  return { errors, data: { entry, argument, evidence } };
}

function renderAppeal(d) {
  const body = [
    `## Appeal against nomination #${d.entry}`,
    `### What's wrong\n${quote(safe(d.argument))}`,
    `### Counter-evidence\n${quote(safe(d.evidence))}`,
    `---\n*Submitted anonymously through the site. Moderators: if this has merit, add \`contested\` to #${d.entry}; if upheld, add \`removed\` or edit the entry.*`,
  ].join("\n\n");
  return { title: `[Appeal] #${d.entry}`, body, labels: ["appeal"] };
}

async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  return (await r.json()).success === true;
}

async function fileIssue(env, issue) {
  const r = await fetch(`https://api.github.com/repos/${env.REPO}/issues`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "red-black-list-worker",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify(issue),
  });
  if (!r.ok) throw new Error(`GitHub API ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

async function handle(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const cors = {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0] || "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
    status, headers: { ...cors, "Content-Type": "application/json" } });

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ ok: false, error: "POST only." }, 405);
  if (allowed.length && !allowed.includes(origin)) return json({ ok: false, error: "Origin not allowed." }, 403);

  const ip = request.headers.get("CF-Connecting-IP") || "";
  if (env.RATE_LIMITER) {
    const { success } = await env.RATE_LIMITER.limit({ key: ip || "anon" });
    if (!success) return json({ ok: false, error: "Too many submissions. Please wait a minute and try again." }, 429);
  }

  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: "Invalid request." }, 400); }
  if (!b || typeof b !== "object") return json({ ok: false, error: "Invalid request." }, 400);

  // Bots fill the hidden field or submit instantly; pretend success so they don't adapt.
  if (b.website) return json({ ok: true });
  if (!(Number(b.elapsed) >= MIN_ELAPSED_MS)) return json({ ok: false, error: "That was fast. Please review your entry and submit again." }, 400);
  if (!(await verifyTurnstile(env, b.turnstile, ip))) return json({ ok: false, error: "Bot check failed. Please reload and try again." }, 400);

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

export default { fetch: handle };
