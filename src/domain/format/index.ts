import { formatBraces } from "./braces";
import { trimLineEnds } from "./lines";
import { formatMermaid } from "./mermaid";
import { formatPlantuml } from "./plantuml";
import { formatXml } from "./xml";

/** The JSON text without the whitespace between tokens (a string's own spaces stay), to compare two layouts of it. */
function withoutLayout(text: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      out += char;
      if (char === "\\") out += text[++i] ?? "";
      else if (char === '"') inString = false;
    } else if (char === '"') {
      inString = true;
      out += char;
    } else if (char !== " " && char !== "\n" && char !== "\r" && char !== "\t") {
      out += char;
    }
  }
  return out;
}

/**
 * Re-indents JSON. Parsing and writing it again can change more than layout (an integer past 2^53 loses digits, keys
 * that look like integers move ahead of the others), so the result is used only when it has the same tokens.
 */
function formatJson(source: string): string {
  try {
    const formatted = `${JSON.stringify(JSON.parse(source), null, 2)}\n`;
    return withoutLayout(formatted) === withoutLayout(source) ? formatted : source;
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
