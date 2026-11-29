import type { ModuleId } from "./host";

const BY_PATH: Record<string, ModuleId> = {
  "/architecture": "architecture",
  "/risks": "risks",
  "/requirements": "requirements",
  "/quality": "quality",
  "/decisions": "decisions",
};

/** Health issue `to` paths (domain/health.ts) → module, or null when the module isn't part of the port yet. */
export function healthTarget(to: string): ModuleId | null {
  return BY_PATH[to] ?? null;
}

/**
 * Where a "Referenced by" row leads. Keys come from domain/traceability.ts (`risk-<id>`, `req-<id>`, `qa-<id>`,
 * `trade-<id>`) plus the editor's own `adr-<fileName>` rows. Trade-offs open the Quality list (no item).
 */
export function referenceTarget(ref: { key: string; to: string }): { module: ModuleId; item: string | null } | null {
  const prefixes: [string, ModuleId, boolean][] = [
    ["risk-", "risks", true],
    ["req-", "requirements", true],
    ["qa-", "quality", true],
    ["trade-", "quality", false],
    ["adr-", "decisions", true],
  ];
  for (const [prefix, module, hasItem] of prefixes) {
    if (ref.key.startsWith(prefix)) return { module, item: hasItem ? ref.key.slice(prefix.length) : null };
  }
  return null;
}
