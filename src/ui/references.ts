import type { ModuleId } from "./routes";

const BY_PATH: Record<string, { module: ModuleId; tab: string | null }> = {
  "/architecture": { module: "architecture", tab: null },
  "/architecture/gaps": { module: "architecture", tab: "gaps" },
  "/roadmap": { module: "roadmap", tab: null },
  "/governance": { module: "governance", tab: null },
  "/governance/changes": { module: "governance", tab: "changes" },
  "/risks": { module: "risks", tab: null },
  "/requirements": { module: "requirements", tab: null },
  "/quality": { module: "quality", tab: null },
  "/decisions": { module: "decisions", tab: null },
  "/principles": { module: "principles", tab: null },
  "/vision/stakeholders": { module: "vision", tab: "stakeholders" },
};

/** Where a health issue's `to` path (domain/health.ts) leads, or null when it leads nowhere. */
export function healthRoute(to: string): { module: ModuleId; tab: string | null } | null {
  return BY_PATH[to] ?? null;
}

/** The module a health issue's `to` path leads to. */
export function healthTarget(to: string): ModuleId | null {
  return healthRoute(to)?.module ?? null;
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
