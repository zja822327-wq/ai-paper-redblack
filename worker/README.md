# Submission Worker

The site is static, so nominations go through a small Cloudflare Worker (free plan).
It checks the submission and files it as an issue in this repo's moderation queue using
the maintainer's token. Nominators need no account, and the Worker stores nothing about them.

```
nominate.html ──POST JSON──▶ Worker ──GitHub API──▶ issue labelled submission + red-list/black-list + pending
                                                     │ moderator adds `approved`
                                                     ▼
                                     Action (scripts/ingest.js) ──▶ data/entries.json ──▶ site
```

## Setup (about 10 minutes, all in the browser)

### 1. GitHub token (signed in as the repo owner)

1. github.com → avatar → **Settings** → **Developer settings** (bottom of sidebar) → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Name: `red-black-worker`. Expiration: up to you (1 year is fine; you'll need to renew it).
3. **Repository access** → *Only select repositories* → `ai-paper-redblack`.
4. **Permissions** → **Repository permissions** → **Issues** → *Read and write*. Leave everything else at *No access*.
5. **Generate token** and copy it. You'll paste it into Cloudflare in step 2; don't paste it anywhere else.

### 2. Cloudflare Worker

1. Sign up at https://dash.cloudflare.com/sign-up (use the same anonymous email).
2. **Workers & Pages** → **Create** → **Create Worker** → name it (e.g. `rb-submit`) → **Deploy**.
   Your Worker URL looks like `https://rb-submit.<your-subdomain>.workers.dev`.
3. **Edit code** → replace everything with the contents of [`worker.js`](worker.js) → **Deploy**.
4. Back on the Worker → **Settings** → **Variables and Secrets** → **Add**:

   | Type | Name | Value |
   |---|---|---|
   | Text | `REPO` | `zja822327-wq/ai-paper-redblack` |
   | Text | `ALLOWED_ORIGINS` | `https://zja822327-wq.github.io` |
   | Secret | `GITHUB_TOKEN` | the token from step 1 |

5. Put the Worker URL in [`../config.js`](../config.js) as `submitEndpoint` and push. The form opens.

### Optional: bot protection

- **Turnstile** (Cloudflare's free CAPTCHA alternative): dashboard → **Turnstile** → **Add widget**, hostname
  `zja822327-wq.github.io`. Put the *site key* in `config.js` as `turnstileSiteKey`, and add the *secret key*
  to the Worker as a Secret named `TURNSTILE_SECRET`.
- **Rate limit**: Worker → **Settings** → **Bindings** → **Add** → *Rate limiting*, name `RATE_LIMITER`
  (e.g. 5 requests per 60 seconds). The Worker uses it automatically when present.

Even without these, the form has a hidden honeypot field and a minimum fill time, and nothing reaches the
site without a moderator's `approved` label.

## What the Worker enforces

- Only `POST` from `ALLOWED_ORIGINS`.
- Same validation as the form: list, name, reason ≥ 40 chars, 1–5 papers each with a link, title,
  at least one tag from the allowed list, and a description ≥ 20 chars. Length caps on every field.
- `@` mentions in user text are neutralised so submissions can't ping people.
- The structured submission is embedded in the issue as `<!-- rb-data:BASE64 -->`; `ingest.js` reads it,
  and only accepts issues authored by the repo owner (i.e. filed by this Worker).

## Editing a nomination before approving

The site publishes the embedded data, not the issue text. To fix a typo, either ask for a resubmission, or
approve it and then edit `data/entries.json` directly.
