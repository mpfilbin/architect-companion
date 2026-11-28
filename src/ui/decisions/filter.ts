import type { Adr, AdrStatus } from "../../domain/types";

export type StatusFilter = "all" | AdrStatus;

export function filterAdrs(adrs: Adr[], status: StatusFilter, query: string): Adr[] {
  const q = query.trim().toLowerCase();
  return [...adrs]
    .sort((a, b) => b.id.localeCompare(a.id))
    .filter((adr) => status === "all" || adr.status === status)
    .filter(
      (adr) =>
        !q ||
        adr.title.toLowerCase().includes(q) ||
        adr.id.toLowerCase().includes(q) ||
        adr.tags.some((tag) => tag.toLowerCase().includes(q)),
    );
}
