import { reindent, trimLineEnds, type LineLanguage, type LinePlan } from "./lines";

/**
 * Mermaid: everything under the header is indented once, then by the diagram kind's own blocks. Kinds where
 * indentation is the structure (mind maps, timelines, kanban boards) and unknown kinds keep their own.
 */

type Style = "flowchart" | "sequence" | "braces" | "er" | "state" | "flat";

const KINDS: [RegExp, Style][] = [
  [/^(?:flowchart(?:-elk)?|graph)\b/, "flowchart"],
  [/^sequenceDiagram\b/, "sequence"],
  [/^erDiagram\b/, "er"],
  [/^stateDiagram(?:-v2)?\b/, "state"],
  [/^(?:classDiagram(?:-v2)?|requirementDiagram|C4(?:Context|Container|Component|Dynamic|Deployment))\b/, "braces"],
  [/^(?:gantt|pie|journey|gitGraph|quadrantChart)\b/, "flat"],
];

const SEQUENCE_OPEN = /^(?:loop|alt|opt|par|par_over|critical|break|rect|box)(?=$|\s+(?![-:<=]))/;
const SEQUENCE_MIDDLE = /^(?:else|and|option)(?=$|\s+(?![-:<=]))/;
const END = /^end\s*;?$/;

/** The header line's style, or null when the source must keep its own indentation. */
function mermaidStyle(source: string): Style | null {
  let skip: string | null = null;
  const lines = source.split("\n");
  for (let n = 0; n < lines.length; n += 1) {
    const text = lines[n].trim();
    if (skip !== null) {
      if (text.endsWith(skip)) skip = null;
    } else if (n === 0 && text === "---") skip = "---";
    else if (text.startsWith("%%{") && !text.endsWith("}%%")) skip = "}%%";
    else if (text !== "" && !text.startsWith("%%")) return KINDS.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  }
  return null;
}

function mermaidLanguage(style: Style): LineLanguage {
  let headed = false;
  let first = true;
  /** The test that ends a block copied exactly: front matter, directives, notes and descriptions. */
  let textEnd: RegExp | null = null;
  // Flowchart labels may run over lines, inside quotes or a shape's brackets.
  let quoted = false;
  let brackets = 0;

  function scanLabels(text: string): void {
    for (const ch of text) {
      if (ch === '"') quoted = !quoted;
      else if (quoted) continue;
      else if (ch === "[" || ch === "(" || ch === "{") brackets += 1;
      else if ((ch === "]" || ch === ")" || ch === "}") && brackets > 0) brackets -= 1;
    }
  }

  return {
    inside: () => textEnd !== null || quoted || brackets > 0,
    base: () => (headed ? 1 : 0),
    read(line, blocks) {
      const text = line.trim();
      const atStart = first;
      first = false;
      if (textEnd) {
        if (textEnd.test(text)) textEnd = null;
        return {};
      }
      if (quoted || brackets > 0) {
        scanLabels(text);
        return { keepEnd: quoted };
      }
      if (atStart && text === "---") {
        textEnd = /^---$/;
        return {};
      }
      if (text.startsWith("%%{") && !text.endsWith("}%%")) {
        textEnd = /\}%%$/;
        return {};
      }
      if (text === "" || text.startsWith("%%")) return {};
      if (!headed) {
        headed = true;
        return {};
      }
      if (/^accDescr\s*\{[^}]*$/.test(text)) {
        textEnd = /\}$/;
        return {};
      }

      const top = blocks[blocks.length - 1];
      const plan: LinePlan = {};
      if (style === "flowchart") {
        if (END.test(text)) return { closeFirst: 1 };
        if (/^subgraph\b/.test(text)) plan.open = ["block"];
        scanLabels(text);
        plan.keepEnd = quoted;
        return plan;
      }
      if (style === "sequence") {
        if (END.test(text)) return { closeFirst: 1 };
        if (SEQUENCE_MIDDLE.test(text)) return { outdent: top !== undefined };
        return SEQUENCE_OPEN.test(text) ? { open: ["block"] } : {};
      }
      if (style === "flat") return {};
      if (style === "state" && /^note\s+(?:left|right)\s+of\b[^:]*$/.test(text)) {
        textEnd = /^end\s+note$/;
        return {};
      }
      if (text.startsWith("}")) plan.closeFirst = 1;
      // ER cardinalities are written with braces ("||--o{"); an attribute block has neither a link nor a label.
      if (text.endsWith("{") && (style !== "er" || !/--|\.\.|:/.test(text))) plan.open = ["block"];
      return plan;
    },
  };
}

export function formatMermaid(source: string): string {
  const style = mermaidStyle(source);
  return style === null ? trimLineEnds(source) : reindent(source, mermaidLanguage(style));
}
