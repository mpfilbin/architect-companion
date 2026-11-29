import { DIAGRAM_TYPE_EXTENSIONS } from "./diagrams";
import { splitFrontmatter } from "./notes";

export type NoteBlock =
  | { kind: "h4"; text: string }
  | { kind: "p"; text: string; muted?: boolean }
  | { kind: "list"; items: string[]; ordered: boolean }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "diagram"; type: string; source: string }
  | { kind: "embed"; target: string; name: string };

/** Fence languages that are app diagram types (Excalidraw is a file format, not a fence). */
export const DIAGRAM_FENCES: Record<string, string> = {
  ...Object.fromEntries(Object.keys(DIAGRAM_TYPE_EXTENSIONS).filter((type) => type !== "excalidraw").map((type) => [type, type])),
  dot: "graphviz",
};

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)/;
/**
 * Opening marker only. One `\s` then `[^]*` (which also matches a stray `\r` or U+2028) leaves the regex nothing to
 * backtrack over; the capture is trimmed and the closing `#` sequence stripped in code.
 */
const HEADING = /^\s{0,3}#{1,6}(?:\s([^]*))?$/;
const CLOSING_HASHES = /(?:^|\s)#+$/;
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_DIVIDER = /^\s*(?:\|\s*)?:?-+:?\s*(?:\|\s*:?-+:?\s*)*(?:\|\s*)?$/;
const EMBED = /!\[\[([^[\]]+)\]\]|!\[([^[\]]*)\]\(([^)\s]+)\)/g;
const EMBED_LINE = /^\s*(?:(?:!\[\[[^[\]]+\]\]|!\[[^[\]]*\]\([^)\s]+\))\s*)+$/;
/**
 * Inline rewriting (and embed-line detection) is skipped for text longer than this: several inline patterns
 * rescan the rest of the text from each start position, so a hostile long line would take quadratic time
 * (threat model D-1). Longer text is shown as written. A paragraph over the cap is rewritten line by line.
 */
export const INLINE_MAX_CHARS = 10_000;

function safeDecode(value: string): string {
  try {
    return decodeURI(value);
  } catch {
    return value;
  }
}

function embedOf(match: RegExpExecArray): { target: string; name: string } {
  if (match[1] !== undefined) {
    const inner = match[1].split("|")[0].trim();
    return { target: inner.split("#")[0].trim(), name: inner };
  }
  const target = safeDecode(match[3]);
  return { target, name: match[2].trim() || target.split("/").pop() || target };
}

/** Inline Markdown → display text: links show their text, emphasis markers go, embeds become a short note. */
export function inlineText(text: string): string {
  if (text.length > INLINE_MAX_CHARS) return text;
  return text
    .replace(EMBED, (...args) => `[Embedded: ${embedOf(args as unknown as RegExpExecArray).name}]`)
    .replace(/\[\[([^[\]|]+)\|([^[\]]+)\]\]/g, "$2")
    .replace(/\[\[([^[\]#]+)(?:#[^[\]]*)?\]\]/g, (_, path: string) => path.split("/").pop() ?? path)
    .replace(/\[([^[\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/==(.+?)==/g, "$1")
    .replace(/(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s).,!?:;])/g, "$1$3");
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => inlineText(cell.replace(/\\\|/g, "|").trim()));
}

/** Rewrites joined lines as one text when short enough, so a link may span lines; otherwise line by line. */
function inlineLines(lines: string[]): string {
  const joined = lines.join("\n");
  return joined.length > INLINE_MAX_CHARS ? lines.map(inlineText).join("\n") : inlineText(joined);
}

/** A line-based reading of a note, enough for the report. Anything unrecognised is paragraph text. */
export function noteToBlocks(markdown: string): NoteBlock[] {
  const lines = splitFrontmatter(markdown).body.split(/\r?\n/);
  const blocks: NoteBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "p", text: inlineLines(paragraph) });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const marker = fence[1];
      const lang = fence[2].toLowerCase();
      const close = new RegExp(`^\\s{0,3}${marker[0]}{${marker.length},}\\s*$`);
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !close.test(lines[i])) body.push(lines[i++]);
      const text = body.join("\n");
      const isDiagram = Object.prototype.hasOwnProperty.call(DIAGRAM_FENCES, lang);
      blocks.push(isDiagram ? { kind: "diagram", type: DIAGRAM_FENCES[lang], source: text } : { kind: "code", lang, text });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (RULE.test(line)) {
      flush();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const text = (heading[1] ?? "").trim().replace(CLOSING_HASHES, "").trimEnd();
      blocks.push({ kind: "h4", text: inlineText(text) });
      continue;
    }
    if (line.length <= INLINE_MAX_CHARS && EMBED_LINE.test(line)) {
      flush();
      for (const match of line.matchAll(EMBED)) blocks.push({ kind: "embed", ...embedOf(match as unknown as RegExpExecArray) });
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1])) {
      flush();
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
      i -= 1;
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    if (QUOTE.test(line)) {
      flush();
      const quoted: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) quoted.push(QUOTE.exec(lines[i++])![1]);
      i -= 1;
      if (quoted[0]) quoted[0] = quoted[0].replace(/^\[![^\]]+\][+-]?\s*/, "");
      blocks.push({ kind: "p", text: inlineLines(quoted.filter((part, index) => index > 0 || part)), muted: true });
      continue;
    }
    const item = LIST.exec(line);
    if (item) {
      flush();
      const ordered = /\d/.test(item[2]);
      const items: string[] = [];
      while (i < lines.length && LIST.test(lines[i])) {
        const text = LIST.exec(lines[i++])![3];
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(text);
        items.push(task ? `${task[1] === " " ? "☐" : "☑"} ${inlineText(task[2])}` : inlineText(text));
      }
      i -= 1;
      blocks.push({ kind: "list", items, ordered });
      continue;
    }
    paragraph.push(line.trim());
  }
  flush();
  return blocks;
}
