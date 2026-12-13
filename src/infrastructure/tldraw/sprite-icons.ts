/**
 * tldraw's icons are one SVG sprite addressed as `<sprite url>#<icon id>`, and tldraw applies each as
 * `-webkit-mask: url(<that>) ...` without quotes. Bundled as a data URL, the sprite keeps spaces and quotes,
 * which make that unquoted url() invalid, so every icon rendered as a solid square. Split the sprite into
 * one standalone, base64-encoded SVG per icon: base64 is safe unquoted and needs no fragment.
 */
export function splitSpriteIcons(icons: Record<string, string>): Record<string, string> {
  const sprites = new Map<string, Document | null>();
  const out: Record<string, string> = {};
  for (const [name, url] of Object.entries(icons)) {
    const hash = url.lastIndexOf("#");
    const base = hash === -1 ? url : url.slice(0, hash);
    if (hash === -1 || !base.startsWith("data:")) {
      out[name] = url;
      continue;
    }
    if (!sprites.has(base)) sprites.set(base, parseSvg(decodeDataUrl(base)));
    const icon = extractIcon(sprites.get(base) ?? null, url.slice(hash + 1));
    out[name] = icon ?? url;
  }
  return out;
}

function decodeDataUrl(url: string): string | null {
  const comma = url.indexOf(",");
  if (comma === -1) return null;
  const meta = url.slice(5, comma);
  const payload = url.slice(comma + 1);
  try {
    if (meta.endsWith(";base64")) return new TextDecoder().decode(Uint8Array.from(atob(payload), (c) => c.charCodeAt(0)));
    return decodeURIComponent(payload);
  } catch {
    return null;
  }
}

function parseSvg(text: string | null): Document | null {
  if (text === null) return null;
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  return doc.documentElement?.localName === "svg" && !doc.querySelector("parsererror") ? doc : null;
}

function extractIcon(sprite: Document | null, id: string): string | null {
  if (!sprite) return null;
  const root = sprite.documentElement.cloneNode(true) as Element;
  if (!Array.from(root.children).some((child) => child.getAttribute("id") === id)) return null;
  for (const child of Array.from(root.children)) {
    // Drop the sprite's :target style and every other icon; keep shared defs.
    if (child.localName === "style" || (child.hasAttribute("id") && child.getAttribute("id") !== id)) child.remove();
  }
  const width = root.getAttribute("width");
  const height = root.getAttribute("height");
  if (!root.hasAttribute("viewBox") && width && height) root.setAttribute("viewBox", `0 0 ${width} ${height}`);
  const text = new XMLSerializer().serializeToString(root);
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}
