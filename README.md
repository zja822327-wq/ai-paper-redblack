# The Red & Black List

A community-curated, evidence-backed list of AI research groups: the ones worth reading, and the ones you can skip.
A fully static site on GitHub Pages. No server, no cost.

- **Red List**: groups that consistently produce high-quality, insightful work. Read what they publish.
- **Black List**: groups whose output is mostly filler, hype, AI slop, or unreproducible. Safe to skip.

## How it works

```
Visitor fills in nominate.html
  → the form opens a pre-filled GitHub issue (nomination.yml); they click Create
  → moderator checks the evidence and adds the `approved` label
  → Action runs scripts/ingest.js, updates data/entries.json, closes the issue
  → GitHub Pages rebuilds; the entry is live
```

| Label | Effect |
|---|---|
| `approved` | Publish the nomination. If its text can't be parsed, the bot comments why and removes the label. |
| `contested` | Show an "Under appeal" badge. Remove the label to clear it. |
| `removed` | Hide the entry from the site (kept in the JSON for the record). Remove the label to restore it. |

Appeals come in the same way (`nominate.html?appeal`, template `appeal.yml`) with the `appeal` label.
The site publishes what `scripts/ingest.js` parses from the issue text (`**List:**`, `**Name:**`, `#### Why`, `#### Paper N:`), so to fix a typo, edit the issue before approving.
Only users with triage access or higher can add labels, so labels are the moderation gate.
Multiple nominations for the same name are merged into one card.

## Setup (one time, in the GitHub web UI)

1. **Settings → Pages**: Source *Deploy from a branch*, branch `main`, folder `/ (root)`.
2. **Settings → Actions → General → Workflow permissions**: *Read and write permissions*.
3. **Labels** are created by `.github/workflows/labels.yml`.

The site is served at `https://zja822327-wq.github.io/ai-paper-redblack/`.
The repo name and the paper tags live in `config.js`.

## Local preview

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Notes

- Nominators need a GitHub account, and their username is visible on the public issue. For anonymous nominations, a small serverless function (e.g. Netlify) could file issues instead.
- Review Black List nominations carefully. Wrong or unsupported accusations do real harm to the people named and can create legal risk for the maintainers.
