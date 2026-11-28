import type { App, TFile } from "obsidian";

export async function openInNewTab(app: App, file: TFile): Promise<void> {
  await app.workspace.getLeaf("tab").openFile(file);
}

interface FileExplorerLike {
  revealInFolder?(file: TFile): void;
}

/**
 * Reveals a file in the core File explorer. Obsidian has no public API for this,
 * so it uses the core plugin's instance and reports false when unavailable.
 */
export function revealInExplorer(app: App, file: TFile): boolean {
  const internal = (app as unknown as {
    internalPlugins?: { getPluginById?(id: string): { instance?: FileExplorerLike } | null };
  }).internalPlugins;
  const explorer = internal?.getPluginById?.("file-explorer")?.instance;
  if (!explorer?.revealInFolder) return false;
  explorer.revealInFolder(file);
  return true;
}
