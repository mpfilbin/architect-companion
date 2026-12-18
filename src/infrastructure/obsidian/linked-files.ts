import type { App, TFile } from "obsidian";
import { noSuchPath } from "../../kernel/files";
import type { LinkedFiles, NoteFile } from "../../report/ports/LinkedFiles";

function noteFile(file: TFile): NoteFile {
  const dot = file.name.indexOf(".");
  return { path: file.path, name: file.name, extension: dot >= 0 ? file.name.slice(dot + 1) : "", size: file.stat.size };
}

/** The `LinkedFiles` port over Obsidian's metadata cache and vault. */
export function obsidianLinkedFiles(app: App): LinkedFiles {
  const existing = (path: string): TFile => {
    const file = app.vault.getFileByPath(path);
    if (!file) throw noSuchPath(path);
    return file;
  };
  return {
    resolve(target, sourcePath) {
      const file = app.metadataCache.getFirstLinkpathDest(target, sourcePath);
      return file ? noteFile(file) : null;
    },
    readText: async (file) => app.vault.cachedRead(existing(file.path)),
    readBinary: async (file) => app.vault.readBinary(existing(file.path)),
  };
}
