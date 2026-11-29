export const TLDRAW_STYLE_ID = "ac-tldraw-css";
let holders = 0;

/** tldraw's CSS is global; keep it in the document only while at least one sketch is mounted (spec §5.4). */
export function acquireTldrawCss(css: string, doc: Document = document): void {
  holders += 1;
  if (doc.getElementById(TLDRAW_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = TLDRAW_STYLE_ID;
  style.textContent = css;
  doc.head.appendChild(style);
}

export function releaseTldrawCss(doc: Document = document): void {
  holders = Math.max(0, holders - 1);
  if (holders === 0) doc.getElementById(TLDRAW_STYLE_ID)?.remove();
}

export function removeTldrawCss(doc: Document = document): void {
  holders = 0;
  doc.getElementById(TLDRAW_STYLE_ID)?.remove();
}
