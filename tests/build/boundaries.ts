import { posix } from "node:path";

/**
 * The architecture's dependency rules, as a pure function over source files, so the rules themselves can be tested.
 * See docs/superpowers/plans/2026-12-09-ports-and-adapters-migration.md, sections 4.1 and 7.
 */

export interface SourceFile {
  /** Path relative to `src/`, with forward slashes. */
  file: string;
  text: string;
}

/** Where a file sits in the architecture, decided by its path alone. */
export type Zone = "entry" | "infrastructure" | "legacy-adapter" | "pure" | "ports" | "app";

export function zoneOf(file: string): Zone {
  if (file === "main.ts" || file.startsWith("composition/")) return "entry";
  if (file.startsWith("infrastructure/")) return "infrastructure";
  // Concrete code that predates the migration; Phase 6 moves what is left.
  if (file.startsWith("storage/")) return "legacy-adapter";
  if (/(^|\/)ports\//.test(file)) return "ports";
  if (file.startsWith("domain/") || file.startsWith("kernel/") || /(^|\/)model\//.test(file)) return "pure";
  return "app";
}

/** Packages that tie code to a platform or library: only adapters and the composition root may import them. */
export function isPlatform(specifier: string): boolean {
  return /^(obsidian|electron|react|react-dom|tldraw|fs|path|child_process)(\/|$)|^@(tldraw|codemirror)\/|^node:/.test(specifier);
}

interface Import {
  specifier: string;
  typeOnly: boolean;
}

const IMPORT = /^\s*(import|export)\s+(type\s+)?([^;]*?\bfrom\s*)?["']([^"']+)["']/gm;

export function importsOf(text: string): Import[] {
  return [...text.matchAll(IMPORT)].filter((match) => match[1] === "import" || match[3] !== undefined).map((match) => ({ specifier: match[4]!, typeOnly: match[2] !== undefined }));
}

/** The `src/`-relative path a relative specifier points at, without its extension; undefined for a package. */
export function resolve(file: string, specifier: string): string | undefined {
  if (!specifier.startsWith(".")) return undefined;
  return posix.join(posix.dirname(file), specifier).replace(/\.(ts|tsx|js|svelte)$/, "");
}

const CONCRETE: Zone[] = ["infrastructure", "legacy-adapter"];
const MAY_USE_CONCRETE: Zone[] = ["entry", ...CONCRETE];
const MAY_USE_PLATFORM: Zone[] = ["entry", "infrastructure"];

/**
 * Whether an import gets into a published module past its index. Pure code and adapters may still read a module's
 * `model/` and `ports/`; screens and the shell go through the index, and the composition root may reach anything.
 */
function reachesInside(target: string, file: string, zone: Zone, published: Set<string>): boolean {
  const [owner, ...rest] = target.split("/");
  if (!published.has(owner!) || file.startsWith(`${owner}/`) || zone === "entry") return false;
  if (rest.length === 0 || rest.join("/") === "index") return false;
  return zone === "app" || (rest[0] !== "model" && rest[0] !== "ports");
}

/** Every broken rule, one line each: `rule: file -> what it reached for`. Sorted and without duplicates. */
export function violations(sources: SourceFile[]): string[] {
  const found = new Set<string>();
  // A top-level folder with an index.ts is a published module.
  const published = new Set(sources.flatMap(({ file }) => /^([^/]+)\/index\.ts$/.exec(file)?.[1] ?? []));
  for (const { file, text } of sources) {
    const zone = zoneOf(file);
    for (const { specifier, typeOnly } of importsOf(text)) {
      const target = resolve(file, specifier);
      if (target === undefined) {
        if (isPlatform(specifier) && !MAY_USE_PLATFORM.includes(zone)) found.add(`platform: ${file} -> ${specifier}`);
        else if (zone === "pure" || zone === "ports") found.add(`pure: ${file} -> ${specifier}`);
        continue;
      }
      const targetZone = zoneOf(target);
      if (reachesInside(target, file, zone, published)) found.add(`module: ${file} -> ${target}`);
      if (CONCRETE.includes(targetZone) && !MAY_USE_CONCRETE.includes(zone)) found.add(`concrete: ${file} -> ${target}`);
      if (zone === "pure" && targetZone !== "pure") found.add(`pure: ${file} -> ${target}`);
      if (zone === "ports" && targetZone !== "pure" && targetZone !== "ports") found.add(`pure: ${file} -> ${target}`);
      if (zone === "ports" && !typeOnly) found.add(`ports-type-only: ${file} -> ${target}`);
    }
    if (zone === "ports" && /^\s*export\s+(default|const|let|var|function|async|class|enum)\b/m.test(text)) found.add(`ports-type-only: ${file} -> value export`);
  }
  return [...found].sort();
}
