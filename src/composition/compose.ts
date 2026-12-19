import type { App } from "obsidian";
import type { Vault } from "../kernel/ports/Vault";
import type { Dialogs } from "../kernel/ports/Dialogs";
import type { ContextMenus } from "../kernel/ports/ContextMenus";
import { ObsidianContextMenus } from "../infrastructure/obsidian/ObsidianContextMenus";
import type { MarkdownPreview } from "../kernel/ports/MarkdownPreview";
import { ObsidianMarkdownPreview } from "../infrastructure/obsidian/ObsidianMarkdownPreview";
import type { Icons } from "../kernel/ports/Icons";
import { obsidianIcons } from "../infrastructure/obsidian/ObsidianIcons";
import type { SketchCanvases } from "../kernel/ports/SketchCanvas";
import { TldrawSketchCanvases } from "../infrastructure/tldraw/TldrawSketchCanvases";
import type { SourceEditors } from "../kernel/ports/SourceEditors";
import { ObsidianSourceEditors } from "../infrastructure/obsidian/ObsidianSourceEditors";
import type { FileOpener } from "../kernel/ports/FileOpener";
import { ObsidianFileOpener } from "../infrastructure/obsidian/ObsidianFileOpener";
import type { Notifier } from "../kernel/ports/Notifier";
import { ObsidianDialogs } from "../infrastructure/obsidian/ObsidianDialogs";
import { ObsidianNotifier } from "../infrastructure/obsidian/ObsidianNotifier";
import { obsidianVault } from "../infrastructure/obsidian/vault";
import { KrokiClient } from "../infrastructure/obsidian/kroki";
import { isKrokiHostTrusted } from "../infrastructure/obsidian/kroki-trust";
import type { StencilFiles } from "../sketches/ports/StencilFiles";
import { browserStencilFiles } from "../infrastructure/obsidian/stencil-files";
import { StencilStore } from "../storage/StencilStore";
import { StoreRegistry } from "../storage/StoreRegistry";
import { PluginSettings, type DataFile } from "./PluginSettings";
import { ObsidianWorkspaceNavigator, type WorkspaceNavigator } from "./WorkspaceNavigator";

/** Everything the plugin is built from. */
export interface Composition {
  vault: Vault;
  notifier: Notifier;
  dialogs: Dialogs;
  files: FileOpener;
  menus: ContextMenus;
  markdown: MarkdownPreview;
  sourceEditors: SourceEditors;
  sketchCanvases: SketchCanvases;
  stencilFiles: StencilFiles;
  icons: Icons;
  settings: PluginSettings;
  navigator: WorkspaceNavigator;
  /** Kroki is on only when data.json says so and this device has confirmed that server (C-12). */
  kroki: KrokiClient;
  stencils: StencilStore;
  stores: StoreRegistry;
}

/** The one place that builds the adapters and wires them together. */
export function compose(app: App, dataFile: DataFile): Composition {
  const vault = obsidianVault(app);
  const notifier = new ObsidianNotifier();
  const pluginSettings = new PluginSettings(dataFile, notifier, (url) => isKrokiHostTrusted(app, url));
  // Read when used: loading the settings replaces them.
  const settings = () => pluginSettings.settings;
  return {
    vault,
    notifier,
    dialogs: new ObsidianDialogs(app),
    files: new ObsidianFileOpener(app),
    menus: new ObsidianContextMenus(),
    markdown: new ObsidianMarkdownPreview(app),
    sourceEditors: new ObsidianSourceEditors(app),
    sketchCanvases: new TldrawSketchCanvases(app),
    stencilFiles: browserStencilFiles,
    icons: obsidianIcons,
    settings: pluginSettings,
    navigator: new ObsidianWorkspaceNavigator(app, notifier),
    kroki: new KrokiClient(() => ({ url: settings().kroki.url, enabled: settings().kroki.enabled && isKrokiHostTrusted(app, settings().kroki.url) })),
    stencils: new StencilStore(vault.files, () => settings().stencilFolder),
    stores: new StoreRegistry(vault),
  };
}
