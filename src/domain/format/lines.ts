/**
 * The line re-indenter shared by the text diagram languages. It only changes whitespace at the start and end of a
 * line: a line that begins inside a multi-line string, comment or text block is copied exactly.
 */

export const INDENT = "  ";

export interface LinePlan {
  /** Block tags this line closes before it is indented ("}" or "end" at its start). */
  closeFirst?: number;
  /** Indent this line one level out without closing anything ("else"). */
  outdent?: boolean;
  /** Blocks closed after this line is indented. */
  close?: number;
  /** Blocks this line opens, outermost first. */
  open?: string[];
  /** Keep trailing whitespace: the line ends inside text where it counts. */
  keepEnd?: boolean;
}

export interface LineLanguage {
  /** True when the next line is part of a multi-line construct and must be copied exactly. */
  inside(): boolean;
  /** Reads one line, updating the language's own state, and says how it nests. `blocks` is the open tags. */
  read(line: string, blocks: readonly string[]): LinePlan;
  /** Extra levels for every line from here on (Mermaid indents everything under its header). */
  base?(): number;
}

interface Block {
  tag: string;
  line: number;
}

export function reindent(source: string, language: LineLanguage): string {
  const stack: Block[] = [];
  // Several blocks opened on one line ("({") indent their content by one level, not two.
  const depth = () => new Set(stack.map((block) => block.line)).size;
  return source
    .split("\n")
    .map((raw, index) => {
      const verbatim = language.inside();
      const base = language.base?.() ?? 0;
      const plan = language.read(raw, stack.map((block) => block.tag));
      for (let n = plan.closeFirst ?? 0; n > 0; n -= 1) stack.pop();
      const level = Math.max(0, base + depth() - (plan.outdent ? 1 : 0));
      for (let n = plan.close ?? 0; n > 0; n -= 1) stack.pop();
      for (const tag of plan.open ?? []) stack.push({ tag, line: index });
      if (verbatim) return raw;
      const text = plan.keepEnd ? raw.trimStart() : raw.trim();
      return text === "" ? "" : INDENT.repeat(level) + text;
    })
    .join("\n");
}

/** Trailing whitespace only, for languages where leading whitespace may mean something. */
export function trimLineEnds(source: string): string {
  return source
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n");
}
