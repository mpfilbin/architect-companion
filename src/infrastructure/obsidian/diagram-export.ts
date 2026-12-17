import { mermaidSvg } from "./mermaid";
import type { DiagramFormat } from "../../kernel/ports/DiagramTools";
import type { Kroki } from "../../kernel/ports/Kroki";
import { svgToPng } from "../../services/rasterize";

/** Export bytes for one diagram: Mermaid locally, everything else through Kroki (which refuses while off). */
export async function diagramExport(kroki: Kroki, type: string, source: string, format: DiagramFormat): Promise<ArrayBuffer | string> {
  if (type === "mermaid") {
    const svg = await mermaidSvg(source);
    if (format === "svg") return svg;
    return svgToPng(svg, format === "png" ? "#ffffff" : null);
  }
  return format === "svg" ? kroki.svg(type, source) : kroki.png(type, source);
}
