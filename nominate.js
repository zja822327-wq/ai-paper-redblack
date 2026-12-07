// Nomination + appeal form. If config.submitEndpoint is set, posts anonymously to the
// Netlify function, which files the issue. Otherwise opens a pre-filled GitHub issue
// (templates nomination.yml / appeal.yml) for the nominator to post under their account.
(() => {
  const CFG = window.RB_CONFIG;
  const TAGS = window.RB_TAGS;
  const MAX_PAPERS = 5;
  const MAX_URL = 7000; // stay under GitHub's URL length limit
  const DRAFT_KEY = "rb-draft-v1";
  const started = Date.now();
  const ANON = !!CFG.submitEndpoint;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const params = new URLSearchParams(location.search);

  const store = {
    get() { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch { return null; } },
    set(v) { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(v)); } catch {} },
    clear() { try { localStorage.removeItem(DRAFT_KEY); } catch {} },
  };

  // ---------- Shared helpers ----------
  function setErr(form, key, msg) {
    const el = $(`.err[data-for="${key}"]`, form);
    if (el) el.textContent = msg || "";
    return !msg;
  }
  const KIND_TEXT = { group: "Lab / research group", person: "Individual researcher", team: "Company / industry team" };
  // Free text: stop @mentions pinging people, and escape lines that would look like our headings.
  const freeText = (s) => s.replace(/@/g, "@\u200b").replace(/<!--|-->/g, "").split("\n")
    .map((l) => l.replace(/^(\s*)#/, "$1\\#").replace(/^(\s*)\*\*(List|Name|Type|Homepage|Link|Tags|Entry):\*\*/i, "$1\\*\\*$2:\\*\\*")).join("\n");
  const oneLine = (s) => freeText(s.replace(/\s+/g, " ").trim());

  function nominationText(d) {
    const out = [
      "<!-- Filled in by the site's form. Please keep the lines that start with ** or ####. -->",
      `**List:** ${d.list === "red" ? "Red" : "Black"} List`,
      `**Name:** ${oneLine(d.name)}`,
      `**Type:** ${KIND_TEXT[d.kind]}`,
      `**Homepage:** ${d.homepage || "-"}`,
      "", "#### Why", freeText(d.reason),
    ];
    d.papers.forEach((p, i) => {
      out.push("", `#### Paper ${i + 1}: ${oneLine(p.title)}`, `**Link:** ${p.url}`, `**Tags:** ${p.tags.join(" · ")}`, "", freeText(p.note));
    });
    return out.join("\n");
  }
  function appealText(d) {
    return [
      "<!-- Filled in by the site's form. Please keep the lines that start with ** or ####. -->",
      `**Entry:** #${d.entry}`, "", "#### What's wrong", freeText(d.argument), "", "#### Counter-evidence", freeText(d.evidence),
    ].join("\n");
  }

  let lastText = "";
  function openGitHub(template, field, title, text) {
    lastText = text;
    const enc = encodeURIComponent;
    const base = `https://github.com/${CFG.repo}/issues/new?template=${template}&title=${enc(title)}`;
    const full = `${base}&${field}=${enc(text)}`;
    const tooLong = full.length > MAX_URL;
    const url = tooLong ? base : full;
    try { navigator.clipboard && navigator.clipboard.writeText(text).catch(() => {}); } catch {}
    const w = window.open(url, "_blank");
    if (w) w.opener = null;
    return { url, tooLong, opened: !!w };
  }
  async function post(payload) {
    const r = await fetch(CFG.submitEndpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, elapsed: Date.now() - started }),
    });
    let data = {};
    try { data = await r.json(); } catch {}
    if (!r.ok || !data.ok) throw new Error(data.error || `Something went wrong (${r.status}). Please try again.`);
    return data;
  }
  function showFiled(data, appeal) {
    $("#nom-form").hidden = true; $("#appeal-form").hidden = true;
    $("#done").hidden = false;
    $(".done-mark").textContent = "✓";
    $("#done-title").textContent = appeal ? "Thanks, your appeal is filed" : "Thanks, it's in the queue";
    $("#done-text").textContent = appeal
      ? "A moderator will review it against the original nomination."
      : "A moderator will check the evidence. If approved, it appears on the list within minutes.";
    $("#copy-text").hidden = true;
    $("#done-after").hidden = true;
    const link = $("#done-link");
    if (data.issue_url) { link.href = data.issue_url; link.textContent = "Follow the review"; link.classList.remove("btn-primary"); }
    else link.hidden = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function submitAnon(btn, label, payload, appeal, errEl) {
    btn.disabled = true; btn.textContent = "Submitting…"; errEl.textContent = "";
    try { showFiled(await post(payload), appeal); return true; }
    catch (err) { errEl.textContent = err.message; btn.disabled = false; btn.textContent = label; return false; }
  }
  if (ANON) {
    $("#page-lede").textContent = "No account needed, and we don't record who you are. A moderator checks the evidence before anything appears on the list.";
    $$("button[type=submit]").forEach((b) => (b.textContent = b.closest("#appeal-form") ? "Submit appeal" : "Submit nomination"));
    const h = $("#submit-hint"); if (h) h.textContent = "Anonymous. The public review shows your text, not who you are.";
  }

  function showDone(info, appeal) {
    $("#nom-form").hidden = true; $("#appeal-form").hidden = true;
    $("#done").hidden = false;
    $("#done-link").href = info.url;
    $("#done-text").innerHTML = info.opened
      ? "We opened a pre-filled GitHub page in a new tab. Sign in if asked, check the text, and click <b>Create</b>."
      : "Tap the button below to open the pre-filled GitHub page. Sign in if asked, check the text, and click <b>Create</b>.";
    $("#done-paste").hidden = !info.tooLong;
    if (appeal) $("#done-after").textContent = "Once posted, a moderator reviews your appeal against the original nomination.";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  $("#copy-text").addEventListener("click", async (e) => {
    try { await navigator.clipboard.writeText(lastText); e.target.textContent = "Copied ✓"; }
    catch { e.target.textContent = "Copy failed. Select the text on GitHub instead."; }
  });

  const urlOk = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && x.hostname.includes("."); } catch { return false; } };

  // =================== Appeal mode ===================
  if (params.has("appeal")) {
    document.title = "Appeal · The AI Publication Red & Black List";
    $("#page-title").textContent = "Appeal or correct an entry";
    $("#page-lede").textContent = "Think an entry is wrong? Explain why and link your evidence. Upheld appeals get entries corrected or removed." +
      (ANON ? " No account needed." : "");
    $("#nom-form").hidden = true;
    const form = $("#appeal-form");
    form.hidden = false;
    const sel = form.entry;
    sel.innerHTML = `<option value="">Loading…</option>`;
    fetch("data/entries.json", { cache: "no-store" }).then((r) => r.json()).then((d) => {
      const live = (Array.isArray(d) ? d : []).filter((e) => !e.removed);
      sel.innerHTML = `<option value="">Choose an entry</option>` + live.map((e) =>
        `<option value="${e.id}">${e.list === "red" ? "Red" : "Black"} · ${e.name.replace(/</g, "&lt;")} (nomination #${e.id})</option>`).join("");
      if (params.get("appeal")) sel.value = params.get("appeal");
    }).catch(() => { sel.innerHTML = `<option value="">Couldn't load entries</option>`; });

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ok = [
        setErr(form, "entry", sel.value ? "" : "Choose the entry you're appealing."),
        setErr(form, "argument", form.argument.value.trim().length >= 40 ? "" : "Please explain in at least 40 characters."),
        setErr(form, "evidence", form.evidence.value.trim() ? "" : "Add at least one piece of evidence."),
      ].every(Boolean);
      if (!ok) return $(".err:not(:empty)", form)?.scrollIntoView({ block: "center", behavior: "smooth" });
      const d = { entry: Number(sel.value), argument: form.argument.value.trim(), evidence: form.evidence.value.trim() };
      if (ANON) {
        await submitAnon($("button[type=submit]", form), "Submit appeal",
          { type: "appeal", ...d, website: form.website.value }, true, $("#appeal-err"));
      } else {
        showDone(openGitHub("appeal.yml", "appeal", `[Appeal] #${d.entry}`, appealText(d)), true);
      }
    });
    return;
  }

  // =================== Nomination mode ===================
  const form = $("#nom-form");
  const papersEl = $("#papers");
  const tpl = $("#paper-tpl");

  const currentList = () => form.list.value || "";

  const COPY = {
    red: {
      reason: "What makes their work reliably worth reading?",
      reasonPh: "e.g. Every paper isolates one clear mechanism with careful ablations, and the code reproduces the tables.",
      tags: "What's great about it?",
      notePh: "e.g. Section 4's ablation cleanly separates the effect of data from the effect of scale; code reproduces every table.",
      intro: "Add at least one paper that shows why they belong here.",
    },
    black: {
      reason: "What's the pattern across their work?",
      reasonPh: "e.g. Most of their papers claim SOTA against outdated baselines, and released code doesn't reproduce the headline numbers.",
      tags: "What's wrong with it?",
      notePh: "e.g. Abstract claims SOTA, but Table 3 compares against a two-year-old baseline. Running the official code gives 41.2, not the reported 55.0.",
      intro: "Add at least one paper. Be specific: name the claim, table, or result.",
    },
  };

  function renderTags(paper, selected = []) {
    const list = currentList() || "black";
    const box = $(".tag-pick", paper);
    box.innerHTML = "";
    TAGS[list].forEach(([name, hint]) => {
      const l = document.createElement("label");
      l.className = "tag-opt"; l.title = hint;
      l.innerHTML = `<input type="checkbox" value=""><span></span>`;
      l.firstChild.value = name; l.firstChild.checked = selected.includes(name);
      l.lastChild.textContent = name;
      box.appendChild(l);
    });
    $(".tags-label", paper).textContent = COPY[list].tags;
    $("textarea[name=note]", paper).placeholder = COPY[list].notePh;
  }

  function addPaper(data = {}) {
    if ($$(".paper", papersEl).length >= MAX_PAPERS) return;
    const node = tpl.content.firstElementChild.cloneNode(true);
    papersEl.appendChild(node);
    node.querySelector("[name=url]").value = data.url || "";
    node.querySelector("[name=title]").value = data.title || "";
    node.querySelector("[name=note]").value = data.note || "";
    renderTags(node, data.tags || []);
    $(".remove", node).addEventListener("click", () => { node.remove(); renumber(); save(); });
    renumber();
    return node;
  }
  function renumber() {
    const ps = $$(".paper", papersEl);
    ps.forEach((p, i) => { $(".paper-n", p).textContent = i + 1; $(".remove", p).hidden = ps.length === 1; });
    $("#add-paper").hidden = ps.length >= MAX_PAPERS;
  }

  function readPapers() {
    return $$(".paper", papersEl).map((p) => ({
      url: $("[name=url]", p).value.trim(),
      title: $("[name=title]", p).value.trim(),
      tags: $$(".tag-pick input:checked", p).map((c) => c.value),
      note: $("[name=note]", p).value.trim(),
    }));
  }
  function read() {
    return {
      list: currentList(), name: form.name.value.trim(), kind: form.kind.value,
      homepage: form.homepage.value.trim(), reason: form.reason.value.trim(), papers: readPapers(),
    };
  }

  function applyList() {
    const list = currentList();
    document.body.dataset.list = list || "red";
    const c = COPY[list || "black"];
    $("#reason-label").textContent = c.reason;
    form.reason.placeholder = c.reasonPh;
    $("#papers-intro").textContent = c.intro;
    $$(".paper", papersEl).forEach((p) => {
      const keep = $$(".tag-pick input:checked", p).map((x) => x.value);
      renderTags(p, keep.filter((k) => TAGS[list || "black"].some(([n]) => n === k)));
    });
    updateNameHint();
  }

  // Existing names → autocomplete, so repeat nominations merge into one card.
  let known = [];
  fetch("data/entries.json", { cache: "no-store" }).then((r) => r.json()).then((d) => {
    known = (Array.isArray(d) ? d : []).filter((e) => !e.removed);
    const dl = document.createElement("datalist"); dl.id = "known-names";
    [...new Set(known.map((e) => e.name))].forEach((n) => { const o = document.createElement("option"); o.value = n; dl.appendChild(o); });
    document.body.appendChild(dl); form.name.setAttribute("list", "known-names");
    updateNameHint();
  }).catch(() => {});
  function updateNameHint() {
    const n = window.RB_NAMEKEY(form.name.value);
    const hit = n && known.find((e) => window.RB_NAMEKEY(e.name) === n);
    $("#name-hint").textContent = !hit ? "" :
      hit.list === currentList() || !currentList()
        ? `Already on the ${hit.list === "red" ? "Red" : "Black"} List. Your nomination will be added to that entry.`
        : `Note: this name is currently on the ${hit.list === "red" ? "Red" : "Black"} List.`;
  }

  function validate(d) {
    const results = [
      setErr(form, "list", d.list ? "" : "Pick a list."),
      setErr(form, "name", d.name ? (d.homepage && !urlOk(d.homepage) ? "The homepage must be a full link starting with https://" : "") : "Enter who you're nominating."),
      setErr(form, "reason", d.reason.length >= 40 ? "" : `Please write at least 40 characters (${d.reason.length} so far).`),
      setErr(form, "pledge", form.pledge.checked ? "" : "Please confirm before submitting."),
    ];
    let paperMsg = "";
    $$(".paper", papersEl).forEach((p, i) => {
      const x = d.papers[i];
      p.classList.toggle("bad", false);
      const miss = [];
      if (!urlOk(x.url)) miss.push("a full link");
      if (!x.title) miss.push("a title");
      if (!x.tags.length) miss.push("at least one tag");
      if (x.note.length < 20) miss.push("a description of 20+ characters");
      if (miss.length) { p.classList.add("bad"); paperMsg ||= `Paper ${i + 1} needs ${miss.join(", ")}.`; }
    });
    results.push(setErr(form, "papers", paperMsg));
    return results.every(Boolean);
  }

  // Draft autosave so a reload or accidental back on a phone doesn't lose work.
  let saveT;
  function save() { clearTimeout(saveT); saveT = setTimeout(() => store.set(read()), 300); }

  form.addEventListener("input", (e) => {
    if (e.target.name === "list") applyList();
    if (e.target.name === "name") updateNameHint();
    $("#reason-count").textContent = form.reason.value.trim().length;
    save();
  });
  form.addEventListener("change", (e) => {
    const opt = e.target.closest(".tag-opt");
    if (opt) $(".tag-hint", opt.closest(".paper")).textContent = e.target.checked ? `${opt.textContent}: ${opt.title}` : "";
    save();
  });
  $("#add-paper").addEventListener("click", () => { const p = addPaper(); p && $("[name=url]", p).focus(); save(); });

  // Fill title from the link's text when someone pastes "Title https://…" into the link box.
  papersEl.addEventListener("paste", (e) => {
    const inp = e.target; if (inp.name !== "url") return;
    const txt = (e.clipboardData || window.clipboardData).getData("text");
    const m = txt.match(/https?:\/\/\S+/);
    if (m && txt.trim() !== m[0]) {
      e.preventDefault();
      inp.value = m[0];
      const title = $("[name=title]", inp.closest(".paper"));
      if (!title.value) title.value = txt.replace(m[0], "").replace(/[|\-–—:]\s*$/, "").trim();
      save();
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = read();
    if (!validate(d)) {
      return $(".err:not(:empty)", form)?.closest(".step")?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
    const title = `[${d.list === "red" ? "Red" : "Black"}] ${d.name}`.slice(0, 200);
    if (ANON) {
      if (await submitAnon($("#submit"), "Submit nomination", { type: "nomination", ...d, website: form.website.value }, false, $("#submit-err"))) store.clear();
    } else {
      showDone(openGitHub("nomination.yml", "nomination", title, nominationText(d)), false);
    }
  });

  // ---------- Init ----------
  const draft = store.get();
  const pre = params.get("list");
  if (draft && (draft.name || draft.reason || (draft.papers || []).some((p) => p.url || p.note))) {
    if (draft.list) form.list.value = draft.list;
    form.name.value = draft.name || ""; form.homepage.value = draft.homepage || "";
    form.reason.value = draft.reason || "";
    if (draft.kind) form.kind.value = draft.kind;
    (draft.papers?.length ? draft.papers : [{}]).forEach(addPaper);
  } else {
    addPaper();
  }
  if ((pre === "red" || pre === "black") && !form.list.value) form.list.value = pre;
  $("#reason-count").textContent = form.reason.value.trim().length;
  applyList();
})();
