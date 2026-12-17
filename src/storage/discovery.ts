import type { ProjectRef } from "../domain/project-ref";
import { parseJsonText } from "../domain/json-text";
import { normalizePath } from "../kernel/normalize-path";
import type { FileSystem } from "../kernel/ports/FileSystem";
import { PROJECT_FILES } from "./paths";


/** Whether the folder at `path` holds a project file. */
export function isProject(files: FileSystem, path: string): boolean {
  return files.file(normalizePath(`${path}/${PROJECT_FILES.meta}`)) !== null;
}

/** Every vault folder (not the vault root) that contains architect.json, sorted by path. */
export async function findProjects(files: FileSystem): Promise<ProjectRef[]> {
  const suffix = `/${PROJECT_FILES.meta}`;
  const metas = files.files().filter((file) => file.path.endsWith(suffix));
  const refs = await Promise.all(
    metas.map(async (file) => {
      const path = file.path.slice(0, -suffix.length);
      let name = path.split("/").pop() ?? path;
      try {
        const value: unknown = parseJsonText(await files.readText(file.path));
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
