// Production-bundle guard (threat model C-15): the plugin must not reference tldraw's CDN.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Allowed occurrence counts. Raise only with a recorded reason (see the Phase 5 plan, decision 4).
 *
 * cdn.tldraw.com: 1. The one occurrence is the CDN base URL in @tldraw/editor lib/utils/assets.mjs, also used by
 * lib/license/LicenseManager.mjs. The asset defaults built from it are all overridden
 * (tests/ui/sketches/assets.test.ts). Its only live use is LicenseManager.maybeTrack. Since tldraw 5 treats
 * Obsidian's app:// origin as production, that fires when the license key is watermarked (such as a hobby
 * key), tracked or an evaluation key, and when there is no valid key (threat model C-15).
 */
export const ALLOWED_OCCURRENCES = { "cdn.tldraw.com": 1 };

export function bundleViolations(text, allowed = ALLOWED_OCCURRENCES) {
  return Object.keys(allowed).flatMap((needle) => {
    const count = text.split(needle).length - 1;
    const limit = allowed[needle] ?? 0;
    return count > limit ? [`${needle} appears ${count} time(s) (allowed ${limit})`] : [];
  });
}

/**
 * True when `argv1` (process.argv[1]) is this module. Compares real paths: through a symlinked checkout
 * Node resolves import.meta.url to the real file while argv[1] keeps the link, and a plain string
 * comparison would skip the check and let the build pass (fail open).
 */
export function isEntryPoint(argv1, moduleUrl) {
  if (!argv1) return false;
  try {
    return realpathSync(argv1) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}

if (isEntryPoint(process.argv[1], import.meta.url)) {
  const file = process.argv[2] ?? "main.js";
  const violations = bundleViolations(readFileSync(file, "utf8"));
  if (violations.length > 0) {
    for (const violation of violations) console.error(`bundle guard: ${violation}`);
    process.exit(1);
  }
  console.log("bundle guard: ok");
}
