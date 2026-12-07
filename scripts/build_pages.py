#!/usr/bin/env python3
"""Generate one static, indexable page per listed lab, plus sitemap.xml.

Reads data/entries.json, groups nominations the same way the homepage does
(same list + same name ignoring case/punctuation/spacing), writes
lab/<list>/<slug>.html for each group, records each entry's page path in
entries.json ("page"), and rewrites sitemap.xml. Run by the ingest workflow
after every moderation change and on pushes that touch the data or this script.
"""
import html
import json
import os
import re
import shutil
import unicodedata
from datetime import datetime

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DATA = os.path.join(ROOT, "data", "entries.json")
OUT = os.path.join(ROOT, "lab")
SITE_URL = os.environ.get("SITE_URL", "https://zja822327-wq.github.io/ai-paper-redblack").rstrip("/")
SITE_NAME = "The AI Publication Red & Black List"
LIST_NAME = {"red": "Red List", "black": "Black List"}
LIST_BLURB = {
    "red": "Consistently excellent work. Read what they publish.",
    "black": "Most of their output is filler, hype, slop, or unreproducible.",
}
KIND = {"group": "Lab / research group", "person": "Individual researcher", "team": "Company / industry team"}
e = lambda s: html.escape(str(s or ""), quote=True)


def name_key(s):
    """Mirror of window.RB_NAMEKEY in config.js."""
    s = unicodedata.normalize("NFKC", str(s or "")).lower()
    return re.sub(r"[\W_]+", " ", s).strip()


def slugify(key, fallback):
    out = []
    for ch in unicodedata.normalize("NFKD", key):
        if unicodedata.combining(ch):
            continue
        out.append(ch if ("a" <= ch <= "z" or "0" <= ch <= "9") else "-")
    slug = re.sub(r"-+", "-", "".join(out)).strip("-")[:80].strip("-")
    return slug or fallback


def safe_url(u):
    return u if re.match(r"^https?://", u or "", re.I) else ""


def linkify(text):
    t = e(text)
    return re.sub(r"https?://[^\s<]+", lambda m: f'<a href="{m.group(0)}" rel="nofollow noopener" target="_blank">{m.group(0)}</a>', t)


def fmt_date(iso):
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).strftime("%b %-d, %Y")
    except Exception:
        return ""


def render_page(g):
    lst, name = g["list"], g["name"]
    subs = g["subs"]
    tags = []
    for s in subs:
        for t in s.get("categories") or []:
            if t not in tags:
                tags.append(t)
    papers = sum(len(s.get("cases") or []) for s in subs)
    first_reason = re.sub(r"\s+", " ", subs[0].get("reason", "")).strip()
    desc = f"{name} on the {LIST_NAME[lst]}: {first_reason}"
    desc = desc[:157] + "…" if len(desc) > 158 else desc
    url = f"{SITE_URL}/{g['page']}"
    hp = safe_url(g.get("homepage"))
    title_html = f'<a href="{e(hp)}" rel="nofollow noopener" target="_blank">{e(name)} ↗</a>' if hp else e(name)

    sub_html = []
    for s in subs:
        cases = []
        for c in s.get("cases") or []:
            cu = safe_url(c.get("url"))
            t = e(c.get("title") or c.get("url"))
            ctags = "".join(f"<span>{e(x)}</span>" for x in c.get("tags") or [])
            cases.append(
                "<li>"
                + (f'<a href="{e(cu)}" rel="nofollow noopener" target="_blank">{t}</a>' if cu else t)
                + (f'<div class="case-tags">{ctags}</div>' if ctags else "")
                + (f'<span class="note">{e(c.get("note"))}</span>' if c.get("note") else "")
                + "</li>"
            )
        ev = (f'<details class="evidence"><summary>Additional evidence</summary>'
              f'<div class="evidence-body">{linkify(s.get("evidence"))}</div></details>') if s.get("evidence") else ""
        sub_html.append(f"""
      <div class="sub">
        <p class="reason">{e(s.get("reason"))}</p>
        <ul class="cases">{"".join(cases)}</ul>
        <div class="sub-foot">
          <span>Added {e(fmt_date(s.get("approved_at", "")))}</span>
          <a href="{e(safe_url(s.get("issue_url")))}" rel="noopener" target="_blank">Review #{e(s.get("id"))}</a>
          <a class="dispute" href="../../nominate.html?appeal={e(s.get("id"))}">Dispute</a>
          {ev}
        </div>
      </div>""")

    flag = '<span class="flag">Under appeal</span>' if any(s.get("contested") for s in subs) else ""
    n = len(subs)
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{e(name)} · {LIST_NAME[lst]} · {e(SITE_NAME)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{e(url)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="{e(SITE_NAME)}">
<meta property="og:title" content="{e(name)} · {LIST_NAME[lst]}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{e(url)}">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#f7f3ec" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#12110f" media="(prefers-color-scheme: dark)">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../../style.css">
</head>
<body data-list="{lst}">
<header class="form-top">
  <div class="wrap narrow">
    <a href="../../#{lst}" class="back">← {e(SITE_NAME)}</a>
    <p class="kicker list-kicker">{LIST_NAME[lst]} · {e(LIST_BLURB[lst])}</p>
    <h1>{title_html}</h1>
    <p class="card-meta">{e(KIND.get(g.get("kind"), ""))} · {n} nomination{"s" if n != 1 else ""} · {papers} paper{"s" if papers != 1 else ""} cited</p>
  </div>
</header>
<main class="wrap narrow">
  <article class="card entry-page">
    <div class="tags">{"".join(f'<span class="tag">{e(t)}</span>' for t in tags)}{flag}</div>
    {"".join(sub_html)}
  </article>
  <div class="how-actions">
    <a class="btn btn-primary" href="../../nominate.html?list={lst}">Nominate another lab</a>
    <a class="btn" href="../../nominate.html?appeal={e(subs[0].get("id"))}">Dispute this entry</a>
    <a class="btn btn-quiet" href="../../#{lst}">See the full {LIST_NAME[lst]}</a>
  </div>
  <p class="fine">Entries reflect the opinions of community members based on public material, not the views of the maintainers. Each nomination was reviewed by a moderator before publication. Anyone can file an appeal with counter-evidence.</p>
</main>
<footer class="foot"><div class="wrap narrow"><a href="../../">{e(SITE_NAME)}</a></div></footer>
</body>
</html>
"""


def main():
    entries = json.load(open(DATA, encoding="utf-8"))
    before = json.dumps(entries, indent=2, ensure_ascii=False) + "\n"

    groups = {}
    for en in entries:
        en.pop("page", None)
        if en.get("removed"):
            continue
        k = (en["list"], name_key(en["name"]))
        g = groups.setdefault(k, {"list": en["list"], "name": en["name"], "kind": en.get("kind"),
                                  "homepage": en.get("homepage"), "subs": []})
        if not g.get("homepage") and en.get("homepage"):
            g["homepage"] = en["homepage"]
        g["subs"].append(en)

    shutil.rmtree(OUT, ignore_errors=True)
    used = set()
    pages = []
    for (lst, key), g in sorted(groups.items()):
        g["subs"].sort(key=lambda s: s.get("approved_at", ""), reverse=True)
        first_id = min(s["id"] for s in g["subs"])
        slug = slugify(key, f"entry-{first_id}")
        if (lst, slug) in used:
            slug = f"{slug}-{first_id}"
        used.add((lst, slug))
        g["page"] = f"lab/{lst}/{slug}.html"
        for s in g["subs"]:
            s["page"] = g["page"]
        os.makedirs(os.path.join(OUT, lst), exist_ok=True)
        with open(os.path.join(ROOT, g["page"]), "w", encoding="utf-8") as f:
            f.write(render_page(g))
        pages.append((g["page"], max(s.get("approved_at", "") for s in g["subs"])[:10]))

    after = json.dumps(entries, indent=2, ensure_ascii=False) + "\n"
    if after != before:
        open(DATA, "w", encoding="utf-8").write(after)

    latest = max([p[1] for p in pages] or [""])
    urls = [(f"{SITE_URL}/", latest, "daily", "1.0"), (f"{SITE_URL}/nominate.html", "", "monthly", "0.5")]
    urls += [(f"{SITE_URL}/{p}", d, "weekly", "0.8") for p, d in pages]
    lines = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for loc, mod, freq, pri in urls:
        lines.append(f"  <url><loc>{e(loc)}</loc>" + (f"<lastmod>{mod}</lastmod>" if mod else "")
                     + f"<changefreq>{freq}</changefreq><priority>{pri}</priority></url>")
    lines.append("</urlset>")
    open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"Built {len(pages)} page(s) and sitemap.xml")


if __name__ == "__main__":
    main()
