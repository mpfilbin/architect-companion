// src/domain/slug.ts
/** Ported from the app's fs-utils.ts; file names depend on it, so keep it identical. */
export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "untitled";
}
