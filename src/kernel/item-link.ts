import { isRecord } from "./read-values";

/** A link from one item of a project to another, by kind and id. */
export interface ItemLink {
  kind: string;
  id: string;
}

/** Keeps a link of any kind, so one a newer version added is not lost. */
export function normalizeLink(value: unknown): ItemLink | null {
  return isRecord(value) && typeof value.kind === "string" && typeof value.id === "string" ? { kind: value.kind, id: value.id } : null;
}
