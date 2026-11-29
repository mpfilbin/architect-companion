import type { App } from "obsidian";
import { excalidrawApi } from "../../services/excalidraw";

/** The Excalidraw community plugin also claims .excalidraw; offer to open there when it's installed. */
export function excalidrawPluginInstalled(app: App): boolean {
  return excalidrawApi(app) !== null;
}
