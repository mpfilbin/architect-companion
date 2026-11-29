// Production-bundle guard (threat model C-15): the plugin must not reference tldraw's CDN.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Allowed occurrence counts. Raise only with a recorded reason (see the Phase 5 plan, decision 4). */
export const ALLOWED_OCCURRENCES = { "cdn.tldraw.com": 0 };

export function bundleViolations(text, allowed = ALLOWED_OCCURRENCES) {
  return Object.keys(allowed).flatMap((needle) => {
    const count = text.split(needle).length - 1;
    const limit = allowed[needle] ?? 0;
    return count > limit ? [`${needle} appears ${count} time(s) (allowed ${limit})`] : [];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2] ?? "main.js";
  const violations = bundleViolations(readFileSync(file, "utf8"));
  if (violations.length > 0) {
    for (const violation of violations) console.error(`bundle guard: ${violation}`);
    process.exit(1);
  }
  console.log("bundle guard: ok");
}
