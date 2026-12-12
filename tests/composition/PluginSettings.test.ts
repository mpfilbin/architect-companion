import { describe, expect, it } from "vitest";
import { PluginSettings, type DataFile } from "../../src/composition/PluginSettings";
import { RecordingNotifier } from "../support/doubles/RecordingNotifier";

const URL = "https://kroki.example.com";

/** Settings over an in-memory data.json; `trusted` says whether this device has confirmed the Kroki server. */
function settingsOver(stored: unknown, trusted = false) {
  const file: DataFile & { saved: unknown[] } = { saved: [], load: async () => stored, save: async (data) => void file.saved.push(data) };
  const notifier = new RecordingNotifier();
  const settings = new PluginSettings(file, notifier, () => trusted, () => "2026-12-12T10:00:00.000Z");
  return { settings, file, notifier };
}

describe("The plugin settings", () => {
  describe("loading malformed data", () => {
    it("falls back to valid settings", async () => {
      const { settings } = settingsOver({ recentProjects: [{ path: 1 }] });
      await settings.load();
      expect(settings.settings.recentProjects).toEqual([]);
    });
  });

  describe("loading Kroki switched on for a server this device has not confirmed", () => {
    const load = async () => {
      const env = settingsOver({ kroki: { enabled: true, url: URL } });
      await env.settings.load();
      return env;
    };

    it("says why diagrams are not sent", async () => {
      expect((await load()).notifier.messages[0]).toContain(`for ${URL}, but this device has not confirmed that server`);
    });

    it("keeps the message up for fifteen seconds", async () => {
      expect((await load()).notifier.durations).toEqual([15000]);
    });
  });

  describe("loading Kroki switched on for a confirmed server", () => {
    it("says nothing", async () => {
      const { settings, notifier } = settingsOver({ kroki: { enabled: true, url: URL } }, true);
      await settings.load();
      expect(notifier.messages).toEqual([]);
    });
  });

  describe("saving", () => {
    it("keeps keys this version does not know", async () => {
      const { settings, file } = settingsOver({ fromNewerVersion: 7 });
      await settings.load();
      await settings.saveSettings();
      expect(file.saved[0]).toMatchObject({ fromNewerVersion: 7 });
    });
  });

  describe("remembering a project", () => {
    it("puts it first in the recent list", async () => {
      const { settings } = settingsOver(null);
      await settings.load();
      await settings.rememberProject("P", "Payments");
      expect(settings.settings.recentProjects).toEqual([{ path: "P", name: "Payments", openedAt: "2026-12-12T10:00:00.000Z" }]);
    });

    it("saves nothing when it is already the latest", async () => {
      const { settings, file } = settingsOver(null);
      await settings.load();
      await settings.rememberProject("P", "Payments");
      await settings.rememberProject("P", "Payments");
      expect(file.saved).toHaveLength(1);
    });
  });

  describe("forgetting a project", () => {
    it("removes it from the recent list", async () => {
      const { settings } = settingsOver(null);
      await settings.load();
      await settings.rememberProject("P", "Payments");
      await settings.forgetProject("P");
      expect(settings.settings.recentProjects).toEqual([]);
    });
  });

  describe("clearing the recent projects", () => {
    it("empties the list", async () => {
      const { settings } = settingsOver(null);
      await settings.load();
      await settings.rememberProject("P", "Payments");
      await settings.clearRecentProjects();
      expect(settings.settings.recentProjects).toEqual([]);
    });
  });
});
