import type { Kroki } from "../kernel/ports/Kroki";
import { mermaidSvg } from "./mermaid";
import { svgToPng } from "./rasterize";

export type CopyFormat = "png" | "svg";

/** The clipboard calls used; Electron's (Chromium's) navigator.clipboard has both. */
export interface DiagramClipboard {
  write(items: ClipboardItem[]): Promise<void>;
  writeText(text: string): Promise<void>;
}

/**
 * Puts a diagram on the clipboard: as a PNG image, to paste into chat, mail or slides, or as SVG markup (text), to
 * paste into a vector editor or a web page. The PNG is drawn here from the SVG, on white (a transparent image pastes
 * badly into dark apps), so it works for every type, including those Kroki cannot export as PNG (D2, BPMN,
 * Excalidraw). The SVG comes from Mermaid locally, or from Kroki, which refuses while it is off.
 */
export async function copyDiagram(
  kroki: Kroki,
  type: string,
  source: string,
  format: CopyFormat,
  clipboard: DiagramClipboard = navigator.clipboard,
): Promise<void> {
  const svg = type === "mermaid" ? await mermaidSvg(source) : await kroki.svg(type, source);
  if (format === "svg") return clipboard.writeText(svg);
  if (typeof ClipboardItem === "undefined") throw new Error("This device cannot copy images");
  const png = await svgToPng(svg, "#ffffff");
  await clipboard.write([new ClipboardItem({ "image/png": new Blob([png], { type: "image/png" }) })]);
}
