import type { App } from "obsidian";

/** The Excalidraw community plugin also claims .excalidraw; offer to open there when it's installed. */
export function excalidrawPluginInstalled(app: App): boolean {
  const plugins = (app as unknown as { plugins?: { getPlugin?(id: string): unknown } }).plugins;
  return Boolean(plugins?.getPlugin?.("obsidian-excalidraw-plugin"));
}
