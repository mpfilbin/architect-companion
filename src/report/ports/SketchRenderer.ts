/** Draws a sketch's snapshot without showing it. Each method gives null when the sketch can't be drawn. */
export interface SketchRenderer {
  /** SVG text, for the Markdown report. */
  svg(snapshot: unknown): Promise<string | null>;
  /**
   * A light, opaque PNG, for the PDF: print-time layout can reflow the text in tldraw's foreignObject labels, so the
   * PDF takes a picture instead of the SVG.
   */
  png(snapshot: unknown): Promise<ArrayBuffer | null>;
}
