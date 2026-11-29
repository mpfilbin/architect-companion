import { mermaidSvg } from "./mermaid";
import type { KrokiClient } from "./kroki";
import { svgToPng } from "./rasterize";

export type DiagramFormat = "svg" | "png";

/** Export bytes for one diagram: Mermaid locally, everything else through Kroki (which refuses while off). */
export async function diagramExport(kroki: KrokiClient, type: string, source: string, format: DiagramFormat): Promise<ArrayBuffer | string> {
  if (type === "mermaid") {
    const svg = await mermaidSvg(source);
    return format === "svg" ? svg : svgToPng(svg);
  }
  return format === "svg" ? kroki.svg(type, source) : kroki.png(type, source);
}
