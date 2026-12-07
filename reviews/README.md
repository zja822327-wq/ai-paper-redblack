# Review verdicts

One file per nomination issue, `<issue number>.json`, written by the scheduled Claude Code reviewer.
`scripts/review.js` publishes a nomination only if this verdict passes **and** its own rule checks pass.

```json
{
  "issue": 12,
  "verdict": "pass",
  "reviewer": "Claude Code",
  "reviewed_at": "2026-12-07T10:00:00Z",
  "checks": {
    "no_personal_attack":    { "ok": true, "why": "…" },
    "specific_evidence":     { "ok": true, "why": "…" },
    "tags_fit":              { "ok": true, "why": "…" },
    "pattern_not_one_off":   { "ok": true, "why": "…" },
    "consistent_with_paper": { "ok": true, "why": "…" },
    "no_manipulation":       { "ok": true, "why": "…" }
  },
  "summary": "One or two sentences."
}
```
