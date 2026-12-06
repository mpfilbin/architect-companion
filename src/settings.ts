import { DEFAULT_KROKI_URL, normalizeKrokiUrl } from "./domain/kroki-url";
import { DEFAULT_SPLIT, clampShare, type DiagramEditorLayout, type DiagramEditorSplit } from "./domain/diagram-layout";
import { DEFAULT_STENCIL_FOLDER, normalizeStencilFolder } from "./domain/stencils";

export interface RecentProject {
  path: string;
  name: string;
  openedAt: string;
}

export interface KrokiSettings {
  enabled: boolean;
  url: string;
}

export type { DiagramEditorLayout };

export interface ArchitectCompanionSettings {
  recentProjects: RecentProject[];
  kroki: KrokiSettings;
  /** The user's tldraw license key; empty means none. Passed to every tldraw editor the plugin mounts. */
  tldrawLicenseKey: string;
  /** Trade-off cards the user collapsed, as `tradeoffKey`s. Only collapsed cards are listed; expanded is the default. */
  collapsedTradeoffs: string[];
  /** Where the stencil library lives, relative to the vault root. */
  stencilFolder: string;
  /** Where the diagram editor puts the source, for every diagram. */
  diagramEditorLayout: DiagramEditorLayout;
  /** How much of the diagram editor the source takes in each layout, as a part of it (0.5 is half). */
  diagramEditorSplit: DiagramEditorSplit;
}

export const DEFAULT_KROKI: KrokiSettings = { enabled: false, url: DEFAULT_KROKI_URL };

/** Kroki settings from data.json (C-5): enabled must be literally true; an invalid URL turns Kroki off. */
export function mergeKroki(value: unknown): KrokiSettings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULT_KROKI };
  const record = value as Record<string, unknown>;
  if ("url" in record && typeof record.url !== "string") return { ...DEFAULT_KROKI };
  try {
    const url = normalizeKrokiUrl(typeof record.url === "string" ? record.url : "");
    return { enabled: record.enabled === true, url };
  } catch {
    return { ...DEFAULT_KROKI };
  }
}

/** Real license keys are a few hundred characters; this only stops a corrupt data.json from being carried around. */
export const MAX_LICENSE_KEY_LENGTH = 4096;

/** The tldraw license key from data.json: a trimmed string within the cap, otherwise none. */
export function mergeLicenseKey(value: unknown): string {
  if (typeof value !== "string") return "";
  const key = value.trim();
  return key.length <= MAX_LICENSE_KEY_LENGTH ? key : "";
}

export const MAX_COLLAPSED_TRADEOFFS = 500;
const MAX_TRADEOFF_KEY_LENGTH = 1024;

/** Identifies one trade-off card: the project folder plus the pair of characteristics. */
export function tradeoffKey(projectRoot: string, leftId: string, rightId: string): string {
  return `${projectRoot}::${leftId}::${rightId}`;
}

/** data.json is user-editable: keep only distinct, reasonably sized strings, and cap the list. */
export function mergeCollapsedTradeoffs(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const keys = value.filter((key): key is string => typeof key === "string" && key.length > 0 && key.length <= MAX_TRADEOFF_KEY_LENGTH);
  return [...new Set(keys)].slice(-MAX_COLLAPSED_TRADEOFFS);
}

/** The list with `key` collapsed or expanded. Returns the same array when nothing changes. */
export function withTradeoffCollapsed(list: string[], key: string, collapsed: boolean): string[] {
  const has = list.includes(key);
  if (collapsed === has) return list;
  return collapsed ? [...list, key].slice(-MAX_COLLAPSED_TRADEOFFS) : list.filter((item) => item !== key);
}

export const MAX_RECENT_PROJECTS = 10;

/** The stencil folder from data.json: a valid vault-relative path, otherwise the default. */
export function mergeStencilFolder(value: unknown): string {
  return (typeof value === "string" ? normalizeStencilFolder(value) : null) ?? DEFAULT_STENCIL_FOLDER;
}

export const DEFAULT_DIAGRAM_LAYOUT: DiagramEditorLayout = "beside";

/** The diagram editor layout from data.json: one of the two known layouts, otherwise the default. */
export function mergeDiagramLayout(value: unknown): DiagramEditorLayout {
  return value === "below" || value === "beside" ? value : DEFAULT_DIAGRAM_LAYOUT;
}

/** The editor's split from data.json: each share a number within its limits, otherwise half. */
export function mergeDiagramSplit(value: unknown): DiagramEditorSplit {
  const record = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return { beside: clampShare(record.beside), below: clampShare(record.below) };
}

export const DEFAULT_SETTINGS: ArchitectCompanionSettings = {
  recentProjects: [],
  kroki: { ...DEFAULT_KROKI },
  tldrawLicenseKey: "",
  collapsedTradeoffs: [],
  stencilFolder: DEFAULT_STENCIL_FOLDER,
  diagramEditorLayout: DEFAULT_DIAGRAM_LAYOUT,
  diagramEditorSplit: { ...DEFAULT_SPLIT },
};

function isRecent(value: unknown): value is RecentProject {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.path === "string" &&
    record.path.length > 0 &&
    typeof record.name === "string" &&
    typeof record.openedAt === "string"
  );
}

/**
 * Builds settings from whatever data.json held. data.json is user-editable,
 * so every field is validated; anything malformed is dropped, not trusted.
 */
export function mergeSettings(stored: unknown): ArchitectCompanionSettings {
  const record = stored && typeof stored === "object" && !Array.isArray(stored) ? (stored as Record<string, unknown>) : {};
  const valid = Array.isArray(record.recentProjects) ? record.recentProjects.filter(isRecent) : [];
  const seen = new Set<string>();
  const recent = valid.filter((item) => !seen.has(item.path) && seen.add(item.path));
  return {
    recentProjects: recent
      .slice(0, MAX_RECENT_PROJECTS)
      .map((item) => ({ path: item.path, name: item.name, openedAt: item.openedAt })),
    kroki: mergeKroki(record.kroki),
    tldrawLicenseKey: mergeLicenseKey(record.tldrawLicenseKey),
    collapsedTradeoffs: mergeCollapsedTradeoffs(record.collapsedTradeoffs),
    stencilFolder: mergeStencilFolder(record.stencilFolder),
    diagramEditorLayout: mergeDiagramLayout(record.diagramEditorLayout),
    diagramEditorSplit: mergeDiagramSplit(record.diagramEditorSplit),
  };
}

export function addRecent(list: RecentProject[], entry: RecentProject): RecentProject[] {
  return [entry, ...list.filter((item) => item.path !== entry.path)].slice(0, MAX_RECENT_PROJECTS);
}

export function removeRecent(list: RecentProject[], path: string): RecentProject[] {
  return list.filter((item) => item.path !== path);
}
