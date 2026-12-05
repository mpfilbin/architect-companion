import type { ModuleId } from "./host";

const BY_PATH: Record<string, ModuleId> = {
  "/architecture": "architecture",
  "/risks": "risks",
  "/requirements": "requirements",
  "/quality": "quality",
  "/decisions": "decisions",
  "/principles": "principles",
};

/** Health issue `to` paths (domain/health.ts) → module, or null when the module isn't part of the port yet. */
export function healthTarget(to: string): ModuleId | null {
  return BY_PATH[to] ?? null;
}

/**
 * Where a "Referenced by" row leads. Keys come from domain/traceability.ts (`prn-<id>`, `risk-<id>`, `req-<id>`, `qa-<id>`,
 * `trade-<id>`) plus the editor's own `adr-<fileName>` rows. Trade-offs open the Quality module's Trade-offs tab (no item).
 */
export function referenceTarget(ref: { key: string; to: string }): { module: ModuleId; item: string | null; tab: string | null } | null {
  const prefixes: [string, ModuleId, boolean, string | null][] = [
    ["prn-", "principles", true, null],
    ["risk-", "risks", true, null],
    ["req-", "requirements", true, null],
    ["qa-", "quality", true, null],
    ["trade-", "quality", false, "tradeoffs"],
    ["adr-", "decisions", true, null],
  ];
  for (const [prefix, module, hasItem, tab] of prefixes) {
    if (ref.key.startsWith(prefix)) return { module, item: hasItem ? ref.key.slice(prefix.length) : null, tab };
  }
  return null;
}
