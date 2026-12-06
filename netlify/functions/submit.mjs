// Netlify Function: POST /api/submit  (see netlify/lib/core.mjs)
import { handle } from "../lib/core.mjs";

export default async (request) => handle(request, process.env);

export const config = { path: "/api/submit" };
