export const DEFAULT_KROKI_URL = "https://kroki.io";

/** The app's normalizeKrokiUrl: empty → default; http(s) only; trailing slashes stripped. */
/** Not `replace(/\/+$/, "")`: that rescans a long run of slashes from every start, which takes seconds on a hostile value. */
export function withoutTrailingSlashes(text: string): string {
  let end = text.length;
  while (end > 0 && text[end - 1] === "/") end -= 1;
  return text.slice(0, end);
}

export function normalizeKrokiUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return DEFAULT_KROKI_URL;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Enter a valid Kroki URL, such as https://kroki.io");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Kroki URL must start with http:// or https://");
  }
  const pathname = withoutTrailingSlashes(url.pathname);
  return `${url.origin}${pathname === "/" ? "" : pathname}`;
}
