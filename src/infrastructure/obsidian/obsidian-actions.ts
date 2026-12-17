import type { App, TFile } from "obsidian";

/** Opens the file at `file.path` in a new tab; does nothing when it is gone. */
export async function openInNewTab(app: App, file: { path: string }): Promise<void> {
  const target = app.vault.getFileByPath(file.path);
  if (target) await app.workspace.getLeaf("tab").openFile(target);
}

interface FileExplorerLike {
  revealInFolder?(file: TFile): void;
}

/**
 * Reveals a file in the core File explorer. Obsidian has no public API for this,
 * so it uses the core plugin's instance and reports false when unavailable.
 */
export function revealInExplorer(app: App, file: { path: string }): boolean {
  const internal = (app as unknown as {
    internalPlugins?: { getPluginById?(id: string): { instance?: FileExplorerLike } | null };
  }).internalPlugins;
  const explorer = internal?.getPluginById?.("file-explorer")?.instance;
  if (!explorer?.revealInFolder) return false;
  const target = app.vault.getFileByPath(file.path);
  if (target) explorer.revealInFolder(target);
  return true;
}
