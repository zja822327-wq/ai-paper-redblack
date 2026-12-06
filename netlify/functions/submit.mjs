// Netlify Function: POST /api/submit  (see netlify/lib/core.mjs)
import { handle } from "../lib/core.mjs";

// Accept either case for the variable names (Netlify env keys are case-sensitive).
const env = {
  GITHUB_TOKEN: process.env.GITHUB_TOKEN || process.env.github_token,
  REPO: process.env.REPO || process.env.repo,
  ALLOWED_ORIGINS: process.env.ALLOWED_ORIGINS || process.env.allowed_origins,
};

export default async (request) => handle(request, env);

export const config = { path: "/api/submit" };
