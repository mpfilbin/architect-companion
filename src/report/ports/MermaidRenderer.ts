/** Draws Mermaid on the device. */
export interface MermaidRenderer {
  /** SVG text for `source`. Rejects when the source is invalid. */
  svg(source: string): Promise<string>;
}
