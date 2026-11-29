import { DEFAULT_KROKI_URL, normalizeKrokiUrl } from "./domain/kroki-url";

export interface RecentProject {
  path: string;
  name: string;
  openedAt: string;
}

export interface KrokiSettings {
  enabled: boolean;
  url: string;
}

export interface ArchitectCompanionSettings {
  recentProjects: RecentProject[];
  kroki: KrokiSettings;
  /** The user's tldraw license key; empty means none. Passed to every tldraw editor the plugin mounts. */
  tldrawLicenseKey: string;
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

export const MAX_RECENT_PROJECTS = 10;

export const DEFAULT_SETTINGS: ArchitectCompanionSettings = { recentProjects: [], kroki: { ...DEFAULT_KROKI }, tldrawLicenseKey: "" };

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
  };
}

export function addRecent(list: RecentProject[], entry: RecentProject): RecentProject[] {
  return [entry, ...list.filter((item) => item.path !== entry.path)].slice(0, MAX_RECENT_PROJECTS);
}

export function removeRecent(list: RecentProject[], path: string): RecentProject[] {
  return list.filter((item) => item.path !== path);
}
