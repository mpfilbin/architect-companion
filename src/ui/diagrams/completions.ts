import type { Completion, CompletionContext, CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import { StringStream, type StreamParser } from "@codemirror/language";
import type { Text } from "@codemirror/state";
import { diagramKeywords, diagramSyntax } from "./syntax";

interface Token {
  from: number;
  to: number;
  style: string | null;
  text: string;
}

const NAME = /^[A-Za-z_][\w-]*$/;

/** Every token in the text, as the highlighter sees it; diagram sources are small, so the whole text is read. */
function tokens(doc: Text, parser: StreamParser<unknown>): Token[] {
  const found: Token[] = [];
  const state = parser.startState ? parser.startState(2) : null;
  for (let n = 1; n <= doc.lines; n++) {
    const line = doc.line(n);
    const stream = new StringStream(line.text, 2, 2);
    if (line.text === "") parser.blankLine?.(state, 2);
    while (!stream.eol()) {
      const style = parser.token(stream, state);
      if (stream.pos === stream.start) stream.next();
      found.push({ from: line.from + stream.start, to: line.from + stream.pos, style: style ?? null, text: stream.current() });
      stream.start = stream.pos;
    }
  }
  return found;
}

/**
 * Completion for a diagram type: its keywords, and the names the source already uses (participants, aliases, node
 * ids), so a name is typed the same way each time. Names are read with the highlighter's rules, so words in comments
 * and quoted labels are not offered, and nothing is offered while typing in a comment or a string. Null for types
 * without highlighting rules of their own (ditaa), and for XML and JSON, whose words are not names to reuse.
 */
export function diagramCompletions(type: string): CompletionSource | null {
  const keywords = diagramKeywords(type);
  const parser = diagramSyntax(type);
  if (!parser || keywords.length === 0) return null;
  const keywordSet = new Set(keywords);
  const keywordOptions: Completion[] = keywords.map((label) => ({ label, type: "keyword" }));

  return (context: CompletionContext): CompletionResult | null => {
    const word = context.matchBefore(/[A-Za-z_][\w-]*/);
    if (!word && !context.explicit) return null;
    const from = word?.from ?? context.pos;
    // A single character is too little to go on, unless completion was asked for.
    if (!context.explicit && context.pos - from < 2) return null;
    const all = tokens(context.state.doc, parser);
    const here = all.find((token) => token.from < context.pos && context.pos <= token.to);
    if (here && (here.style === "comment" || here.style === "string")) return null;
    const names = new Set<string>();
    for (const token of all) {
      // The word being typed is not a name the source uses yet.
      if (token.style !== null || token.from === from) continue;
      if (NAME.test(token.text) && token.text.length > 1 && !keywordSet.has(token.text)) names.add(token.text);
    }
    const nameOptions: Completion[] = [...names].map((label) => ({ label, type: "variable", boost: 1 }));
    return { from, options: [...nameOptions, ...keywordOptions], validFor: /^[\w-]*$/ };
  };
}
