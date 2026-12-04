import { formatBraces } from "./braces";
import { trimLineEnds } from "./lines";
import { formatMermaid } from "./mermaid";
import { formatPlantuml } from "./plantuml";
import { formatXml } from "./xml";

function formatJson(source: string): string {
  try {
    return `${JSON.stringify(JSON.parse(source), null, 2)}\n`;
  } catch {
    return source;
  }
}

const FORMATTERS: Record<string, (source: string) => string> = {
  mermaid: formatMermaid,
  plantuml: formatPlantuml,
  c4plantuml: formatPlantuml,
  graphviz: (source) => formatBraces("graphviz", source),
  d2: (source) => formatBraces("d2", source),
  structurizr: (source) => formatBraces("structurizr", source),
  blockdiag: (source) => formatBraces("blockdiag", source),
  erd: trimLineEnds,
  bpmn: formatXml,
  excalidraw: formatJson,
};

/** False for types whose source is a drawing in characters (ditaa), where any change moves the picture. */
export function canFormatDiagram(type: string): boolean {
  return Object.prototype.hasOwnProperty.call(FORMATTERS, type);
}

/** The source laid out consistently (two-space indents, LF line ends). Returns it unchanged when unsure. */
export function formatDiagram(type: string, source: string): string {
  if (!canFormatDiagram(type)) return source;
  const text = source.replace(/\r\n/g, "\n");
  const formatted = FORMATTERS[type](text);
  return formatted === text ? source : formatted;
}
