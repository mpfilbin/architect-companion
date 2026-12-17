import { mermaidSvg } from "./mermaid";
import type { Kroki } from "../kernel/ports/Kroki";
import { svgToPng } from "./rasterize";

/** "png" is opaque for Mermaid; "png-transparent" is only offered for Mermaid. */
export type DiagramFormat = "svg" | "png" | "png-transparent";

const SUFFIX: Record<DiagramFormat, string> = { svg: ".svg", png: ".png", "png-transparent": ".transparent.png" };

export function diagramExportPath(fileName: string, format: DiagramFormat): string {
  return `diagrams/exports/${fileName}${SUFFIX[format]}`;
}

/** Export bytes for one diagram: Mermaid locally, everything else through Kroki (which refuses while off). */
export async function diagramExport(kroki: Kroki, type: string, source: string, format: DiagramFormat): Promise<ArrayBuffer | string> {
  if (type === "mermaid") {
    const svg = await mermaidSvg(source);
    if (format === "svg") return svg;
    return svgToPng(svg, format === "png" ? "#ffffff" : null);
  }
  return format === "svg" ? kroki.svg(type, source) : kroki.png(type, source);
}
