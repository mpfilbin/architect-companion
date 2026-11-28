export interface RecentProject {
  path: string;
  name: string;
  openedAt: string;
}

export interface ArchitectCompanionSettings {
  recentProjects: RecentProject[];
}

export const MAX_RECENT_PROJECTS = 10;

export const DEFAULT_SETTINGS: ArchitectCompanionSettings = { recentProjects: [] };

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
  };
}

export function addRecent(list: RecentProject[], entry: RecentProject): RecentProject[] {
  return [entry, ...list.filter((item) => item.path !== entry.path)].slice(0, MAX_RECENT_PROJECTS);
}

export function removeRecent(list: RecentProject[], path: string): RecentProject[] {
  return list.filter((item) => item.path !== path);
}
