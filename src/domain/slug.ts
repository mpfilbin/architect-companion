// src/domain/slug.ts
/** Ported from the app's fs-utils.ts; file names depend on it, so keep it identical. */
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
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "untitled";
}
