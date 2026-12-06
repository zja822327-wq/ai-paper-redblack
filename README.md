# The Red & Black List

A community-curated, evidence-backed list of AI research groups: the ones worth reading, and the ones you can skip.
A static site on GitHub Pages plus one tiny Cloudflare Worker for submissions. Both are free.

- **Red List**: groups that consistently produce high-quality, insightful work. Read what they publish.
- **Black List**: groups whose output is mostly filler, hype, AI slop, or unreproducible. Safe to skip.

## How it works

```
Visitor fills in nominate.html (no account needed)
  → Cloudflare Worker validates it and files an issue in this repo (worker/)
  → moderator checks the evidence and adds the `approved` label
  → Action runs scripts/ingest.js, updates data/entries.json, closes the issue
  → GitHub Pages rebuilds; the entry is live
```

| Label | Effect |
|---|---|
| `approved` | Publish the nomination. If its data is invalid, the bot comments why and removes the label. |
| `contested` | Show an "Under appeal" badge. Remove the label to clear it. |
| `removed` | Hide the entry from the site (kept in the JSON for the record). Remove the label to restore it. |

Appeals come in the same way (`nominate.html?appeal`) and are filed with the `appeal` label.
Only users with triage access or higher can add labels, so labels are the moderation gate.
Multiple nominations for the same name are merged into one card.

## Setup (one time, in the GitHub web UI)

1. **Settings → Pages**: Source *Deploy from a branch*, branch `main`, folder `/ (root)`.
2. **Settings → Actions → General → Workflow permissions**: *Read and write permissions*.
3. **Labels** are created by `.github/workflows/labels.yml`.
4. **Submission Worker**: see [worker/README.md](worker/README.md).

The site is served at `https://zja822327-wq.github.io/ai-paper-redblack/`.
Site settings (repo, Worker URL, Turnstile key) and the paper tags live in `config.js`.

## Local preview

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Notes

- Nominators need no account. The review queue (GitHub issues) is public, but issues are filed by the Worker, not by the nominator.
- Review Black List nominations carefully. Wrong or unsupported accusations do real harm to the people named and can create legal risk for the maintainers.
