import { splitFrontmatter } from "../../../src/domain/notes";
import { noSuchPath } from "../../../src/kernel/files";
import type { FileSystem } from "../../../src/kernel/ports/FileSystem";
import type { Vault } from "../../../src/kernel/ports/Vault";
import { yaml } from "./yaml";

/** The vault ports over an in-memory file system: links resolve by full path, with or without `.md`, then by file name. */
export function vaultOver(files: FileSystem): Vault {
  const resolve = (linkpath: string): string | null => {
    const wanted = linkpath.toLowerCase().replace(/\.md$/, "");
    const all = files.files();
    const exact = all.find((file) => file.path.toLowerCase().replace(/\.md$/, "") === wanted);
    if (exact) return exact.path;
    return all.find((file) => file.path.toLowerCase().replace(/\.md$/, "").endsWith(`/${wanted}`))?.path ?? null;
  };
  return {
    files,
    yaml,
    links: {
      resolve: (linkpath) => resolve(linkpath),
      linktext: (path) => path.replace(/\.md$/, "").split("/").pop() ?? path,
    },
    frontMatter: {
      update: async (path, change) => {
        if (!files.file(path)) throw noSuchPath(path);
        await files.update(path, (text) => {
          const { yaml: raw, body } = splitFrontmatter(text);
          const data = (raw ? (yaml.parse(raw) as Record<string, unknown>) : {}) ?? {};
          change(data);
          return `---\n${yaml.stringify(data)}---\n${body}`;
        });
      },
    },
  };
}
