// Site configuration shared by index.html and nominate.html.
window.RB_CONFIG = {
  // GitHub repo that holds the moderation queue and data/entries.json.
  repo: "zja822327-wq/ai-paper-redblack",
  // Anonymous submission endpoint (Netlify function, see netlify/README.md).
  // Empty = the form falls back to opening a pre-filled GitHub issue under the nominator's account.
  submitEndpoint: "https://ai-paper-redblack.netlify.app/api/submit",
};

// Names that differ only in case, punctuation, or spacing count as the same target.
window.RB_NAMEKEY = (s) => String(s || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// What a nominator can flag on each paper. Changing names here is fine; old entries keep their tags.
window.RB_TAGS = {
  black: [
    ["Overclaiming / hype", "Claims in the abstract or PR go beyond what the results show"],
    ["Not reproducible", "Official code or a faithful reimplementation doesn't match the reported numbers"],
    ["Cherry-picked comparison", "Selective settings, seeds, or examples that flatter the method"],
    ["Missing or weak baselines", "Obvious baselines left out, or run with untuned / outdated configs"],
    ["Test-set leakage", "Evaluation data overlaps with training or tuning data"],
    ["Incremental / low novelty", "A minor tweak dressed up as a new method"],
    ["AI-generated slop", "Text, figures, or experiments that look mass-produced with little care"],
    ["Other", "Explain in the description"],
  ],
  red: [
    ["Deep insight", "Changes how you think about the problem"],
    ["Rigorous experiments", "Careful ablations, honest baselines, error bars"],
    ["Fully reproducible", "Code, data, and details are complete and work"],
    ["Field-defining idea", "Others now build on it"],
    ["Exceptionally clear", "A pleasure to read; explains why, not just what"],
    ["Other", "Explain in the description"],
  ],
};
