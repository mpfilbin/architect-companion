export const TLDRAW_STYLE_ID = "ac-tldraw-css";
/** How many sketches use the style in each document. A tab moved to its own window has a document of its own. */
const holders = new Map<Document, number>();

/** tldraw's CSS is global to a document; keep it there only while at least one sketch in it is mounted (spec §5.4). */
export function acquireTldrawCss(css: string, doc: Document = document): void {
  holders.set(doc, (holders.get(doc) ?? 0) + 1);
  if (doc.getElementById(TLDRAW_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = TLDRAW_STYLE_ID;
  style.textContent = css;
  doc.head.appendChild(style);
}

export function releaseTldrawCss(doc: Document = document): void {
  const left = Math.max(0, (holders.get(doc) ?? 0) - 1);
  if (left > 0) {
    holders.set(doc, left);
    return;
  }
  holders.delete(doc);
  doc.getElementById(TLDRAW_STYLE_ID)?.remove();
}

/** Removes the style regardless of the count: from one document, or from every document that has it. */
export function removeTldrawCss(doc?: Document): void {
  for (const each of doc ? [doc] : [...holders.keys(), document]) {
    holders.delete(each);
    each.getElementById(TLDRAW_STYLE_ID)?.remove();
  }
}
