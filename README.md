# The Red & Black List

A community-curated, evidence-backed list of AI research groups: the ones worth reading, and the ones you can skip.
It's a fully static site on GitHub Pages, with no server and no cost.

- **Red List**: groups that consistently produce high-quality, insightful work. Read what they publish.
- **Black List**: groups whose output is mostly filler, hype, AI slop, or unreproducible. Safe to skip.

## How it works

```
Visitor clicks "Nominate" → GitHub issue form (red.yml / black.yml)
     requires a reason and at least one paper link with a specific example
  → moderator checks the evidence and adds the `approved` label
  → Action runs scripts/ingest.js, updates data/entries.json, closes the issue
  → GitHub Pages rebuilds; the entry is live
```

| Label | Effect |
|---|---|
| `approved` | Parse the form and add the entry. If validation fails, the bot comments why and removes the label. |
| `contested` | Show an "Under appeal" badge. Remove the label to clear it. |
| `removed` | Hide the entry from the site (kept in the JSON for the record). Remove the label to restore it. |

Only users with triage access or higher can add labels, so labels are the moderation gate.
Multiple nominations for the same name are merged into one card.

## Setup (one time, in the GitHub web UI)

1. **Settings → Pages**: Source *Deploy from a branch*, branch `main`, folder `/ (root)`.
2. **Settings → Actions → General → Workflow permissions**: *Read and write permissions*.
3. **Issues → Labels**: create `submission`, `red-list`, `black-list`, `pending`, `approved`, `contested`, `removed`, `appeal`.

The site is served at `https://zja822327-wq.github.io/ai-paper-redblack/`.
If you move it to a custom domain, `REPO_OVERRIDE` at the top of `app.js` already points the forms at the right repo.

## Local preview

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Notes

- Nominators need a GitHub account, and their username is visible on the public issue.
- Review Black List nominations carefully. Wrong or unsupported accusations do real harm to the people named and can create legal risk for the maintainers.
