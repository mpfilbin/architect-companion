import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { type SourceFile, violations } from "./boundaries";

/**
 * Holds `src/` to the dependency rules of the ports-and-adapters migration (docs/superpowers/plans/
 * 2026-12-09-ports-and-adapters-migration.md). The baseline lists the violations that existed when the rules came in;
 * it may only shrink. Fix a violation, then delete its line from architecture-baseline.json.
 */
const SRC = fileURLToPath(new URL("../../src", import.meta.url));
const BASELINE = fileURLToPath(new URL("./architecture-baseline.json", import.meta.url));

function sources(dir = SRC): SourceFile[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|tsx|svelte)$/.test(entry.name) ? [{ file: relative(SRC, path).replaceAll("\\", "/"), text: readFileSync(path, "utf8") }] : [];
  });
}

function check(): { current: string[]; baseline: string[] } {
  return { current: violations(sources()), baseline: JSON.parse(readFileSync(BASELINE, "utf8")) as string[] };
}

describe("The source tree's dependencies", () => {
  it("break no rule beyond the baseline", () => {
    const { current, baseline } = check();
    expect(current.filter((line) => !baseline.includes(line))).toEqual([]);
  });

  it("leave no fixed violation in the baseline", () => {
    const { current, baseline } = check();
    expect(baseline.filter((line) => !current.includes(line))).toEqual([]);
  });

  it("keep the baseline sorted, without duplicates", () => {
    const { baseline } = check();
    expect(baseline).toEqual([...new Set(baseline)].sort());
  });
});
