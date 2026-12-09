/**
 * What the Layers panel calls a shape. tldraw shapes have no names, so a shape is called by its text when it has
 * some (a label, a note, a frame's name), else by the picture's name for an image, else by its kind.
 */

/** tldraw's shape types, as a person would name them. A type this list lacks is spelled out from its id. */
const KINDS: Record<string, string> = {
  arrow: "Arrow",
  bookmark: "Bookmark",
  draw: "Drawing",
  embed: "Embed",
  frame: "Frame",
  group: "Group",
  highlight: "Highlight",
  image: "Image",
  line: "Line",
  note: "Sticky note",
  text: "Text",
  video: "Video",
};

const MAX_TITLE = 40;

/** "x-box" → "X box", "arrow-right" → "Arrow right". */
function spelledOut(id: string): string {
  const words = id.replace(/[-_]+/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Shape";
}

/** A geo shape is named by its geometry (Rectangle, Ellipse, Diamond…); any other by its type. */
export function shapeKind(type: string, props: unknown): string {
  if (type === "geo") {
    const geo = typeof props === "object" && props !== null ? (props as { geo?: unknown }).geo : undefined;
    return typeof geo === "string" ? spelledOut(geo) : "Shape";
  }
  return KINDS[type] ?? spelledOut(type);
}

/** The first line of the text, with runs of spaces made one, cut to 40 characters; "" when there is none. */
export function shapeText(text: unknown): string {
  if (typeof text !== "string") return "";
  const line = text.split(/\r?\n/).map((part) => part.replace(/\s+/g, " ").trim()).find(Boolean) ?? "";
  return line.length > MAX_TITLE ? `${line.slice(0, MAX_TITLE - 1)}…` : line;
}

export interface ShapeLabel {
  /** What the list shows first: the text, an image's name, or the kind. */
  title: string;
  /** The kind, shown after the title when the title is not already the kind. */
  kind: string;
}

export function shapeLabel(type: string, props: unknown, text: unknown, imageName?: unknown): ShapeLabel {
  const kind = shapeKind(type, props);
  const title = shapeText(text) || (type === "image" ? shapeText(imageName) : "") || kind;
  return { title, kind };
}
