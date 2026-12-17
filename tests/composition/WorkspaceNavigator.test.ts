// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn, settingNamed } from "obsidian";
import { ObsidianWorkspaceNavigator } from "../../src/composition/WorkspaceNavigator";
import { NavigationGuard } from "../../src/ui/navigation-guard";
import { WorkspaceView } from "../../src/infrastructure/obsidian/WorkspaceView";
import { ObsidianDialogs } from "../../src/infrastructure/obsidian/ObsidianDialogs";
import { makeApp } from "../support/vault";

vi.mock("../../src/infrastructure/tldraw/mountSketch", () => ({ mountSketch: vi.fn(), unmountAllSketches: vi.fn() }));

function navigatorWithUnsavedEdits() {
  const env = makeApp();
  const leaf = { setViewState: vi.fn(async () => {}) };
  const guard = new NavigationGuard();
  guard.register(() => true);
  env.workspace.activeView = Object.assign(Object.create(WorkspaceView.prototype), { leaf, guard, app: env.app, plugin: { dialogs: new ObsidianDialogs(env.app) }, project: { store: { root: "P" } } });
  return { navigator: new ObsidianWorkspaceNavigator(env.app, env.notifier), leaf };
}

describe("The workspace navigator", () => {
  beforeEach(() => resetObsidianStandIn());

  describe("opening a route while an editor has unsaved changes the user keeps", () => {
    const keepEditing = async () => {
      const { navigator } = navigatorWithUnsavedEdits();
      const opened = navigator.openRoute({ module: "risks", item: "", tab: null });
      await vi.waitFor(() => expect(() => settingNamed("Discard")).not.toThrow());
      await settingNamed("Discard").buttons[0].click(); // Cancel
      return opened;
    };

    it("reports that it did not navigate", async () => {
      expect(await keepEditing()).toBe(false);
    });
  });
});
