import type { Vault } from "obsidian";
import { parseJsonText } from "../domain/json-text";
import { PROJECT_FILES } from "./paths";

export interface ProjectRef {
  path: string;
  name: string;
}

/** Every vault folder (not the vault root) that contains architect.json, sorted by path. */
export async function findProjects(vault: Vault): Promise<ProjectRef[]> {
  const suffix = `/${PROJECT_FILES.meta}`;
  const metas = vault.getFiles().filter((file) => file.path.endsWith(suffix));
  const refs = await Promise.all(
    metas.map(async (file) => {
      const path = file.path.slice(0, -suffix.length);
      let name = path.split("/").pop() ?? path;
      try {
        const value: unknown = parseJsonText(await vault.cachedRead(file));
        if (value && typeof value === "object" && typeof (value as { name?: unknown }).name === "string") {
          const stored = ((value as { name: string }).name).trim();
          if (stored) name = stored;
        }
      } catch {
        // Unreadable architect.json: fall back to the folder name; opening it reports the error.
      }
      return { path, name };
    }),
  );
  return refs.sort((a, b) => a.path.localeCompare(b.path));
}
