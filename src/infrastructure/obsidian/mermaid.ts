import { MarkdownRenderer, loadMermaid, type App, type Component } from "obsidian";
import { mermaidMarkdown } from "../../kernel/markdown";
import type { MermaidRenderer } from "../../report/ports/MermaidRenderer";

export { mermaidMarkdown };

/** Local Mermaid preview via Obsidian's renderer (same look and theme as notes; no HTML sink of our own). */
export async function renderMermaidPreview(app: App, source: string, el: HTMLElement, owner: Component): Promise<void> {
  el.empty();
  await MarkdownRenderer.render(app, mermaidMarkdown(source), el, "", owner);
}

/** Parses the source with Obsidian's bundled Mermaid; throws its error when the source is invalid. */
export async function checkMermaid(source: string): Promise<void> {
  const mermaid = (await loadMermaid()) as { parse(text: string): Promise<unknown> };
  await mermaid.parse(source);
}

let renderCount = 0;

/** SVG markup from Obsidian's bundled Mermaid, for export and the PDF report. */
export async function mermaidSvg(source: string): Promise<string> {
  const mermaid = (await loadMermaid()) as { render(id: string, text: string): Promise<{ svg: string }> };
  renderCount += 1;
  const { svg } = await mermaid.render(`ac-mermaid-${renderCount}`, source);
  return svg;
}

/** The `MermaidRenderer` port over Obsidian's Mermaid. */
export const obsidianMermaid: MermaidRenderer = { svg: mermaidSvg };
