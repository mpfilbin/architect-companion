// src/domain/slug.ts
/**
 * Ported from the app's fs-utils.ts; file names depend on it, so its output for ASCII text stays identical. Accents are
 * removed first (`Café` is `cafe`, not `caf`). Titles with no Latin letters at all (`支付系统`) still become `untitled`.
 */
/**
 * The file name a renamed diagram or sketch gets: its new title as a slug, with the extension it has. Throws when
 * the title is blank.
 */
export function renamedFileName(title: string, extension: string, noun: string): string {
  const trimmed = title.trim();
  if (!trimmed) throw new Error(`${noun.charAt(0).toUpperCase()}${noun.slice(1)} name is required`);
  return `${slugify(trimmed)}${extension}`;
}

export function slugify(input: string): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    // The cut can land just after a dash.
    .replace(/-+$/, "");
  // A Windows device name (`con`, `nul`, `com1`…) cannot be a file or folder name there, with or without an extension.
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/.test(slug)) return `${slug}-1`;
  return slug || "untitled";
}
