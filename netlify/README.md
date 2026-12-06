# Anonymous submissions (Netlify)

GitHub Pages can't receive form posts, so a tiny Netlify Function does it: it validates the
nomination and files it as an issue in this repo using the maintainer's token. Nominators need
no account; nothing about them (IP, user agent) is stored or forwarded. Netlify only hosts the
function. The site itself stays on GitHub Pages.

```
nominate.html ──POST──▶ https://<site>.netlify.app/api/submit ──GitHub API──▶ issue (submission, red-list/black-list, pending)
```

Files: `functions/submit.mjs` (entry), `lib/core.mjs` (validation + issue text), `public/` (placeholder page),
`ignore-build.sh` (only redeploy when these files change, so the bot's data commits don't use build credits).

## Setup

### 1. GitHub token (signed in as zja822327-wq)

1. github.com → avatar → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Name `netlify-submit`, expiration 1 year.
3. **Repository access** → *Only select repositories* → `ai-paper-redblack`.
4. **Permissions** → **Repository permissions** → **Issues** → *Read and write*. Nothing else.
5. **Generate token** and copy it.

### 2. Netlify (sign in with that GitHub account)

1. https://app.netlify.com/signup → **Sign up with GitHub** → authorize as zja822327-wq.
2. **Add new project** → **Import an existing project** → **GitHub** → when asked which repos Netlify may access, pick *Only select repositories* → `ai-paper-redblack`.
3. Leave the build settings as they are (they come from `netlify.toml`) → **Deploy**.
4. **Project configuration** → **Environment variables** → **Add a variable**: key `GITHUB_TOKEN`, value = the token, tick *Contains secret values* → **Create variable**.
5. **Deploys** → **Trigger deploy** → **Deploy project** (functions only see new variables after a redeploy).
6. Optional: **Project configuration** → **Change project name** to something neutral, e.g. `rb-submit`.
7. Send the `https://….netlify.app` address to whoever maintains `config.js`; `submitEndpoint` becomes `https://….netlify.app/api/submit`.

Optional variables: `REPO` (default `zja822327-wq/ai-paper-redblack`), `ALLOWED_ORIGINS` (default `https://zja822327-wq.github.io`).

## If it stops working

- Form says "Couldn't file your submission": the token probably expired. Generate a new one and replace `GITHUB_TOKEN`, then redeploy.
- Leave `submitEndpoint` empty in `config.js` and the form falls back to opening a pre-filled GitHub issue.
