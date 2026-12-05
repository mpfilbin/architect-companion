import type { ItemLink, LinkKind, ProjectData } from "./types";

export type LinkData = Pick<ProjectData, "adrs" | "requirements" | "quality">;

export const LINK_KINDS: Record<LinkKind, { noun: string; plural: string }> = {
  decision: { noun: "decision", plural: "Decisions" },
  requirement: { noun: "requirement", plural: "Requirements" },
  quality: { noun: "quality characteristic", plural: "Quality characteristics" },
};

export interface LinkTarget {
  /** The id a link stores. */
  id: string;
  title: string;
  /** Where "open" leads: a module, and the item as that module's route names it. */
  module: "decisions" | "requirements" | "quality";
  item: string;
}

/** Everything in the project a link of this kind can point at. */
export function linkTargets(kind: LinkKind, data: LinkData): LinkTarget[] {
  if (kind === "decision") {
    return data.adrs.map((adr) => ({ id: adr.id, title: `${adr.id} ${adr.title}`, module: "decisions", item: adr.fileName }));
  }
  if (kind === "requirement") {
    return data.requirements.items.map((item) => ({
      id: item.id,
      title: `${item.id} ${item.statement || "Untitled requirement"}`,
      module: "requirements",
      item: item.id,
    }));
  }
  return data.quality.items.map((item) => ({ id: item.id, title: item.name, module: "quality", item: item.id }));
}

/** Whether this version knows the kind. A newer one may have added others, which are kept but not shown. */
export function isLinkKind(kind: string): kind is LinkKind {
  return Object.prototype.hasOwnProperty.call(LINK_KINDS, kind);
}

/** The item a link points at, or null when it is gone or of a kind this version does not know. */
export function resolveLink(link: ItemLink, data: LinkData): LinkTarget | null {
  return isLinkKind(link.kind) ? linkTargets(link.kind, data).find((target) => target.id === link.id) ?? null : null;
}

/** The ids linked as one kind. */
export function linkedIds(links: ItemLink[], kind: LinkKind): string[] {
  return links.filter((link) => link.kind === kind).map((link) => link.id);
}

/** Links of a kind this version knows whose target is gone. Links of other kinds are not reported: it cannot tell. */
export function brokenLinks(links: ItemLink[], data: LinkData): ItemLink[] {
  return links.filter((link) => isLinkKind(link.kind) && !resolveLink(link, data));
}

/** The titles of the items the links point at, leaving out those that are gone or unknown. */
export function linkTitles(links: ItemLink[], data: LinkData): string[] {
  return links.flatMap((link) => resolveLink(link, data)?.title ?? []);
}
