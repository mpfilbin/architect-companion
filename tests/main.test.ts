// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { App, WorkspaceLeaf } from "obsidian";
import ArchitectCompanionPlugin from "../src/main";
import { DEFAULT_SETTINGS } from "../src/settings";
import { ArchitectCompanionSettingTab } from "../src/settings-tab";
import { CompanionView, VIEW_TYPE_COMPANION } from "../src/view/CompanionView";

function makeApp(existing: WorkspaceLeaf[] = []) {
  const app = new App() as any;
  const rightLeaf = new WorkspaceLeaf();
  app.workspace = {
    getLeavesOfType: vi.fn(() => existing),
    getRightLeaf: vi.fn(() => rightLeaf),
    revealLeaf: vi.fn(async () => {}),
  };
  return { app, rightLeaf };
}

async function loadPlugin(stored?: unknown, existing: WorkspaceLeaf[] = []) {
  const env = makeApp(existing);
  const plugin = new ArchitectCompanionPlugin(env.app, {} as never) as any;
  plugin.data = stored ?? null;
  await plugin.onload();
  return { plugin, ...env };
}

describe("ArchitectCompanionPlugin", () => {
  it("falls back to default settings on a fresh install", async () => {
    const { plugin } = await loadPlugin();
    expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
  });

  it("adds the settings tab", async () => {
    const { plugin } = await loadPlugin();
    expect(plugin.settingTabs).toHaveLength(1);
    expect(plugin.settingTabs[0]).toBeInstanceOf(ArchitectCompanionSettingTab);
  });

  it("registers the companion view, a ribbon icon and an open command", async () => {
    const { plugin } = await loadPlugin();
    expect(plugin.views.has(VIEW_TYPE_COMPANION)).toBe(true);
    expect(plugin.views.get(VIEW_TYPE_COMPANION)(new WorkspaceLeaf())).toBeInstanceOf(CompanionView);
    expect(plugin.ribbonIcons).toHaveLength(1);
    expect(plugin.commands.map((c: any) => c.id)).toContain("open-view");
  });

  it("opens the view in the right sidebar when none is open", async () => {
    const { plugin, app, rightLeaf } = await loadPlugin();
    await plugin.activateView();
    expect(rightLeaf.viewState).toEqual({ type: VIEW_TYPE_COMPANION, active: true });
    expect(app.workspace.revealLeaf).toHaveBeenCalledWith(rightLeaf);
  });

  it("reveals the existing view instead of opening another", async () => {
    const existing = new WorkspaceLeaf();
    const { plugin, app } = await loadPlugin(undefined, [existing]);
    await plugin.activateView();
    expect(app.workspace.getRightLeaf).not.toHaveBeenCalled();
    expect(app.workspace.revealLeaf).toHaveBeenCalledWith(existing);
  });

  it("persists settings via saveData", async () => {
    const { plugin } = await loadPlugin();
    await plugin.saveSettings();
    expect(plugin.data).toEqual(DEFAULT_SETTINGS);
  });
});
