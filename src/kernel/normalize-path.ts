/**
 * A vault path in Obsidian's canonical form, as Obsidian's own `normalizePath` gives it: runs of `/` or `\` become one
 * `/`, leading and trailing slashes go, non-breaking spaces become spaces, the text is NFC, and an empty path is `/`.
 * Pure, so path rules can run without the platform.
 */
export function normalizePath(path: string): string {
  const cleaned = path
    .replace(/[\\/]+/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/[  ]/g, " ");
  return cleaned === "" ? "/" : cleaned.normalize("NFC");
}
