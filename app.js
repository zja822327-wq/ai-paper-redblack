// Red & Black List: static front end. Data lives in data/entries.json,
// which the GitHub Action updates when a moderator labels an issue.

// Set this if the site is NOT served from <owner>.github.io/<repo>/ (e.g. a custom domain).
const REPO_OVERRIDE = "zja822327-wq/ai-paper-redblack";

function detectRepo() {
  if (REPO_OVERRIDE) return REPO_OVERRIDE;
  const h = location.hostname;
  if (h.endsWith(".github.io")) {
    const owner = h.replace(/\.github\.io$/, "");
    const repo = location.pathname.split("/").filter(Boolean)[0] || `${owner}.github.io`;
    return `${owner}/${repo}`;
  }
  return "OWNER/ai-paper-redblack";
}
const REPO = detectRepo();
const GH = `https://github.com/${REPO}`;
const formUrl = (list) => `${GH}/issues/new?template=${list}.yml`;

const $ = (id) => document.getElementById(id);
$("submit-red").href = formUrl("red");
$("submit-black").href = formUrl("black");
$("appeal-btn").href = `${GH}/issues/new?template=appeal.yml`;
$("repo-link").href = GH;

const KIND = { group: "Lab / research group", person: "Individual researcher", team: "Company / industry team" };
const SUBS_SHOWN = 2;

let all = [];
const state = { list: "red", q: "", cat: "", expanded: new Set() };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const linkify = (s) => esc(s).replace(/https?:\/\/[^\s<]+/g,
  (u) => `<a href="${u}" target="_blank" rel="noopener nofollow">${u}</a>`);
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) : "";

// --- URL state: #black?q=foo&reason=Hype -------------------------------------
function readHash() {
  const [list, qs] = location.hash.replace(/^#/, "").split("?");
  if (list === "red" || list === "black") state.list = list;
  const p = new URLSearchParams(qs || "");
  state.q = p.get("q") || "";
  state.cat = p.get("reason") || "";
  $("q").value = state.q;
}
function writeHash() {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.cat) p.set("reason", state.cat);
  const s = p.toString();
  history.replaceState(null, "", `#${state.list}${s ? "?" + s : ""}`);
}

// --- Data shaping ------------------------------------------------------------
// Several approved submissions about the same target merge into one card.
function groupByTarget(entries) {
  const map = new Map();
  for (const e of entries) {
    const key = `${e.list}::${e.name.trim().toLowerCase()}`;
    if (!map.has(key)) map.set(key, { key, list: e.list, name: e.name, kind: e.kind, homepage: e.homepage, subs: [] });
    const g = map.get(key);
    if (!g.homepage && e.homepage) g.homepage = e.homepage;
    g.subs.push(e);
  }
  return [...map.values()].map((g) => {
    const counts = {};
    g.subs.forEach((s) => (s.categories || []).forEach((c) => (counts[c] = (counts[c] || 0) + 1)));
    g.cats = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    g.contested = g.subs.some((s) => s.contested);
    g.subs.sort((a, b) => (b.approved_at || "").localeCompare(a.approved_at || ""));
    g.papers = g.subs.reduce((n, s) => n + (s.cases || []).length, 0);
    return g;
  }).sort((a, b) => b.subs.length - a.subs.length || b.papers - a.papers || a.name.localeCompare(b.name));
}

function matches(g) {
  if (state.cat && !g.cats.includes(state.cat)) return false;
  if (!state.q) return true;
  const hay = [g.name, ...g.subs.flatMap((s) => [s.reason, ...(s.cases || []).map((c) => `${c.title} ${c.note}`)])]
    .join(" ").toLowerCase();
  return state.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
}

// --- Rendering -----------------------------------------------------------------
function renderSub(s) {
  const cases = (s.cases || []).map((c) => {
    const u = safeUrl(c.url);
    const t = esc(c.title || c.url);
    return `<li>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener nofollow">${t}</a>` : t}` +
      (c.note ? `<span class="note">${esc(c.note)}</span>` : "") + `</li>`;
  }).join("");
  const ev = s.evidence
    ? `<details class="evidence"><summary>Additional evidence</summary><div class="evidence-body">${linkify(s.evidence)}</div></details>` : "";
  return `<div class="sub">
    <p class="reason">${esc(s.reason)}</p>
    <ul class="cases">${cases}</ul>
    <div class="sub-foot">
      <span>Added ${esc(fmtDate(s.approved_at))}</span>
      <a href="${esc(safeUrl(s.issue_url))}" target="_blank" rel="noopener">Discussion #${esc(s.id)}</a>
      ${ev}
    </div>
  </div>`;
}

function renderCard(g, i) {
  const hp = safeUrl(g.homepage);
  const name = hp ? `<a href="${esc(hp)}" target="_blank" rel="noopener nofollow">${esc(g.name)} ↗</a>` : esc(g.name);
  const open = state.expanded.has(g.key);
  const subs = open ? g.subs : g.subs.slice(0, SUBS_SHOWN);
  const hidden = g.subs.length - subs.length;
  const n = g.subs.length;
  return `<article class="card">
    <div class="card-head">
      <span class="rank">${i + 1}</span>
      <div class="card-title">
        <h3>${name}</h3>
        <div class="card-meta">${esc(KIND[g.kind] || "")} · ${n} nomination${n > 1 ? "s" : ""} · ${g.papers} paper${g.papers !== 1 ? "s" : ""} cited</div>
      </div>
    </div>
    <div class="tags">${g.cats.map((c) => `<span class="tag">${esc(c)}</span>`).join("")}
      ${g.contested ? `<span class="flag" title="An appeal is open for this entry">Under appeal</span>` : ""}</div>
    ${subs.map(renderSub).join("")}
    ${hidden > 0 ? `<button class="more" data-key="${esc(g.key)}">Show ${hidden} more nomination${hidden > 1 ? "s" : ""} ↓</button>` : ""}
    ${open && n > SUBS_SHOWN ? `<button class="more" data-key="${esc(g.key)}">Show less ↑</button>` : ""}
  </article>`;
}

function render() {
  document.body.dataset.list = state.list;
  document.querySelectorAll(".switch-btn").forEach((b) => {
    const on = b.dataset.list === state.list;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on);
  });
  $("submit-btn").href = formUrl(state.list);
  $("submit-btn").innerHTML = `+ Nominate<span class="long"> for ${state.list === "red" ? "Red" : "Black"} List</span>`;

  const groups = groupByTarget(all);
  for (const l of ["red", "black"]) $(`n-${l}`).textContent = groups.filter((g) => g.list === l).length;
  const inList = groups.filter((g) => g.list === state.list);

  // Reason chips with counts
  const counts = {};
  inList.forEach((g) => g.cats.forEach((c) => (counts[c] = (counts[c] || 0) + 1)));
  const cats = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  if (state.cat && !cats.includes(state.cat)) state.cat = "";
  $("chips").innerHTML = cats.length < 2 ? "" :
    `<button class="chip ${state.cat ? "" : "on"}" data-cat="">All</button>` +
    cats.map((c) => `<button class="chip ${c === state.cat ? "on" : ""}" data-cat="${esc(c)}">${esc(c)}<small>${counts[c]}</small></button>`).join("");

  const shown = inList.filter(matches);
  const root = $("entries");
  if (!inList.length) {
    root.innerHTML = `<div class="empty"><p>Nobody is on the ${state.list === "red" ? "Red" : "Black"} List yet.</p>
      <a class="btn btn-primary" href="${formUrl(state.list)}" target="_blank" rel="noopener">Be the first to nominate</a></div>`;
  } else if (!shown.length) {
    root.innerHTML = `<div class="empty"><p>No entries match your search.</p>
      <button class="btn" id="clear">Clear filters</button></div>`;
    $("clear").onclick = () => { state.q = ""; state.cat = ""; $("q").value = ""; update(); };
  } else {
    root.innerHTML = shown.map(renderCard).join("");
  }
  writeHash();
}
const update = () => render();

// --- Events --------------------------------------------------------------------
document.querySelectorAll(".switch-btn").forEach((b) =>
  b.addEventListener("click", () => { state.list = b.dataset.list; state.cat = ""; update(); }));
let t;
$("q").addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); update(); }, 120); });
$("chips").addEventListener("click", (e) => {
  const b = e.target.closest(".chip"); if (!b) return;
  state.cat = b.dataset.cat; update();
});
$("entries").addEventListener("click", (e) => {
  const b = e.target.closest(".more"); if (!b) return;
  const k = b.dataset.key;
  state.expanded.has(k) ? state.expanded.delete(k) : state.expanded.add(k);
  update();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && document.activeElement !== $("q")) { e.preventDefault(); $("q").focus(); }
  if (e.key === "Escape" && document.activeElement === $("q")) { $("q").value = ""; state.q = ""; $("q").blur(); update(); }
});
window.addEventListener("hashchange", () => { readHash(); update(); });

readHash();
render();
fetch("data/entries.json", { cache: "no-store" })
  .then((r) => r.json())
  .then((d) => { all = Array.isArray(d) ? d.filter((e) => !e.removed) : []; render(); })
  .catch(() => { $("entries").innerHTML = `<div class="empty"><p>Couldn't load the list. Try refreshing.</p></div>`; });
