import { isUnder, renamedPath } from "../kernel/folders";
import type { ReportSelection } from "./types";

/**
 * Which diagrams and sketches go in the report. Notes have their own list (notes/_index.md); these two live in
 * architect.json, as paths under their module folder. A project that has never chosen has no list for a kind, and
 * then everything of that kind is in the report, as it was before the choice existed. The first change writes the
 * whole list, so from then on a new item is not in it until the user puts it there.
 */
export type ReportKind = "diagram" | "sketch";

const KEY = { diagram: "diagrams", sketch: "sketches" } as const;

export function selectedPaths(selection: ReportSelection | undefined, kind: ReportKind): string[] | undefined {
  return selection?.[KEY[kind]];
}

/** Whether the item is in the report: everything is until a list exists. */
export function isInReport(selection: ReportSelection | undefined, kind: ReportKind, path: string): boolean {
  const list = selectedPaths(selection, kind);
  return list === undefined || list.includes(path);
}

/** The selection with `path` put in the report or taken out; `all` is every item of the kind, for the first change. */
export function withReportChoice(selection: ReportSelection | undefined, kind: ReportKind, all: string[], path: string, include: boolean): ReportSelection {
  const list = selectedPaths(selection, kind) ?? all;
  const without = list.filter((entry) => entry !== path);
  return { ...selection, [KEY[kind]]: include ? [...without, path] : without };
}

/** The selection after items moved: each path in `moves` ("from" → "to") is followed, and nothing else changes. */
export function withReportMoves(selection: ReportSelection | undefined, kind: ReportKind, moves: { from: string; to: string }[]): ReportSelection | undefined {
  const list = selectedPaths(selection, kind);
  if (list === undefined || moves.length === 0) return selection;
  const to = new Map(moves.map((move) => [move.from, move.to]));
  return { ...selection, [KEY[kind]]: list.map((entry) => to.get(entry) ?? entry) };
}

/** The selection after a folder was renamed from `from` to `to`: the paths inside it follow. */
export function withReportFolderRenamed(selection: ReportSelection | undefined, kind: ReportKind, from: string, to: string): ReportSelection | undefined {
  const list = selectedPaths(selection, kind);
  if (list === undefined) return selection;
  return { ...selection, [KEY[kind]]: list.map((entry) => (isUnder(entry, from) ? renamedPath(entry, from, to) : entry)) };
}

/** The selection after items were deleted: `gone` says whether a path is one of them. */
export function withReportRemoved(selection: ReportSelection | undefined, kind: ReportKind, gone: (path: string) => boolean): ReportSelection | undefined {
  const list = selectedPaths(selection, kind);
  if (list === undefined || !list.some(gone)) return selection;
  return { ...selection, [KEY[kind]]: list.filter((entry) => !gone(entry)) };
}

/** Only the items in the report, in their own order. */
export function inReport<T extends { fileName: string }>(selection: ReportSelection | undefined, kind: ReportKind, items: T[]): T[] {
  return items.filter((item) => isInReport(selection, kind, item.fileName));
}
