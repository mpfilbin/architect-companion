// eslint-disable-next-line @typescript-eslint/no-empty-interface
export interface ArchitectCompanionSettings {
  // Add persisted settings here; give each one a default below.
}

export const DEFAULT_SETTINGS: ArchitectCompanionSettings = {};

/**
 * Merges persisted settings over a fresh copy of the defaults. Clone any
 * array or object defaults here so callers that mutate the result never
 * change DEFAULT_SETTINGS itself.
 */
export function mergeSettings(
  stored: Partial<ArchitectCompanionSettings> | null | undefined
): ArchitectCompanionSettings {
  return Object.assign({ ...DEFAULT_SETTINGS }, stored);
}
