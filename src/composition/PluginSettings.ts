import type { Notifier } from "../kernel/ports/Notifier";
import type { SettingsStore } from "../plugin-contract";
import { addRecent, mergeSettings, removeRecent, type ArchitectCompanionSettings } from "../settings";

/** Where data.json is read and written (Obsidian's `loadData` and `saveData`). */
export interface DataFile {
  load(): Promise<unknown>;
  save(data: unknown): Promise<void>;
}

const KROKI_UNCONFIRMED = (url: string) =>
  `Kroki is switched on in this vault's settings for ${url}, but this device has not confirmed that server, so diagrams are not sent to it. Turn it on in the Architect Companion settings to confirm.`;

/** The plugin's settings, loaded from and saved to data.json. */
export class PluginSettings implements SettingsStore {
  settings: ArchitectCompanionSettings = mergeSettings(null);

  /** What data.json held, so keys this version does not know (a newer version's, or the user's) survive its saves. */
  private storedData: Record<string, unknown> = {};

  constructor(
    private readonly file: DataFile,
    private readonly notifier: Notifier,
    private readonly isKrokiTrusted: (url: string) => boolean,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  async load(): Promise<void> {
    const stored = await this.file.load();
    this.storedData = stored && typeof stored === "object" && !Array.isArray(stored) ? { ...(stored as Record<string, unknown>) } : {};
    this.settings = mergeSettings(stored);
    const { enabled, url } = this.settings.kroki;
    if (enabled && !this.isKrokiTrusted(url)) this.notifier.notify(KROKI_UNCONFIRMED(url), 15000);
  }

  async saveSettings(): Promise<void> {
    await this.file.save({ ...this.storedData, ...this.settings });
  }

  async rememberProject(path: string, name: string): Promise<void> {
    // Every command that moves within the project renders it again; the list changes only for another project or name.
    const latest = this.settings.recentProjects[0];
    if (latest && latest.path === path && latest.name === name) return;
    this.settings.recentProjects = addRecent(this.settings.recentProjects, { path, name, openedAt: this.now() });
    await this.saveSettings();
  }

  async forgetProject(path: string): Promise<void> {
    this.settings.recentProjects = removeRecent(this.settings.recentProjects, path);
    await this.saveSettings();
  }

  async clearRecentProjects(): Promise<void> {
    this.settings.recentProjects = [];
    await this.saveSettings();
  }
}
