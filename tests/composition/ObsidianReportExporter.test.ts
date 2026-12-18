// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn } from "obsidian";
import { ObsidianReportExporter } from "../../src/composition/ObsidianReportExporter";
import type { WorkspaceNavigator } from "../../src/composition/WorkspaceNavigator";
import { KrokiClient } from "../../src/infrastructure/obsidian/kroki";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { ProjectState } from "../../src/ui/state";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(shown: boolean) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const navigator = { project: () => (shown ? project : null) } as unknown as WorkspaceNavigator;
  const plugin = { kroki: new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn()), settings: { tldrawLicenseKey: "" } } as never;
  return new ObsidianReportExporter(env.app, plugin, navigator);
}

describe("The report exporter", () => {
  describe("when the workspace shows a project", () => {
    it("opens the Export report dialog", async () => {
      (await setup(true)).open();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Export report");
    });
  });

  describe("when the workspace shows no project", () => {
    it("opens nothing", async () => {
      (await setup(false)).open();
      expect(modals).toHaveLength(0);
    });
  });
});
