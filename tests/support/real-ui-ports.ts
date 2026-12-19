import { ObsidianContextMenus } from "../../src/infrastructure/obsidian/ObsidianContextMenus";
import { ObsidianDiagramTools } from "../../src/infrastructure/obsidian/ObsidianDiagramTools";
import { ObsidianDialogs } from "../../src/infrastructure/obsidian/ObsidianDialogs";
import { ObsidianFileOpener } from "../../src/infrastructure/obsidian/ObsidianFileOpener";
import { ObsidianMarkdownPreview } from "../../src/infrastructure/obsidian/ObsidianMarkdownPreview";
import { ObsidianSourceEditors } from "../../src/infrastructure/obsidian/ObsidianSourceEditors";
import { TldrawSketchCanvases } from "../../src/infrastructure/tldraw/TldrawSketchCanvases";
import { uiPortsContext, type UiPorts } from "../../src/ui/ports";
import { StubStencilFiles } from "./doubles/StubStencilFiles";
import type { ArchitectCompanionPluginLike } from "../../src/plugin-contract";
import type { makeApp } from "./vault";

/**
 * A mount context whose dialogs are the real Obsidian ones over the fake app, for the tests that drive a dialog
 * through the screen that opens it. A test of a screen alone uses `StubDialogs` instead.
 */
export function realUiPorts(env: ReturnType<typeof makeApp>, plugin?: Partial<Pick<ArchitectCompanionPluginLike, "kroki" | "settings" | "saveSettings" | "openSettings" | "stencils">>, projects?: UiPorts["projects"], extras: Partial<UiPorts> = {}): Map<unknown, unknown> {
  return uiPortsContext({
    notifier: env.notifier,
    dialogs: new ObsidianDialogs(env.app),
    files: new ObsidianFileOpener(env.app),
    menus: new ObsidianContextMenus(),
    markdown: new ObsidianMarkdownPreview(env.app),
    sourceEditors: new ObsidianSourceEditors(env.app),
    sketchCanvases: new TldrawSketchCanvases(env.app),
    ...(projects ? { projects } : {}),
    ...(plugin?.kroki ? { diagramTools: new ObsidianDiagramTools(plugin.kroki) } : {}),
    externalSaver: null,
    stencilFiles: new StubStencilFiles(),
    ...extras,
    ...(plugin ? { renderer: plugin as never, settings: plugin as never, settingsPage: { open: () => plugin.openSettings?.() }, ...(plugin.stencils ? { stencils: plugin.stencils } : {}) } : {}),
  });
}
