import { parseYaml, stringifyYaml, type App } from "obsidian";
import { noSuchPath } from "../../kernel/files";
import type { Vault } from "../../kernel/ports/Vault";
import { VaultFileSystem } from "./VaultFileSystem";

/** The `Vault` ports over Obsidian's vault, metadata cache and file manager. */
export function obsidianVault(app: App): Vault {
  return {
    files: new VaultFileSystem(app),
    links: {
      resolve: (linkpath, from) => app.metadataCache.getFirstLinkpathDest(linkpath, from)?.path ?? null,
      linktext: (path, from) => {
        const file = app.vault.getFileByPath(path);
        if (!file) throw noSuchPath(path);
        return app.metadataCache.fileToLinktext(file, from, true);
      },
    },
    frontMatter: {
      update: async (path, change) => {
        const file = app.vault.getFileByPath(path);
        if (!file) throw noSuchPath(path);
        await app.fileManager.processFrontMatter(file, change);
      },
    },
    yaml: { parse: (text) => parseYaml(text), stringify: (value) => stringifyYaml(value) },
  };
}
