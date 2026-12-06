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

/** A backtick fence's info string may not contain a backtick (CommonMark), so "```npm ci``` is…" is not a fence. */
const FENCE = /^\s{0,3}(`{3,}(?=[^`]*$)|~{3,})\s*([\w+-]*)/;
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
export const INLINE_MAX_CHARS = 2_000;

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

/**
 * Inline Markdown → display text: links show their text, emphasis markers go, embeds become a short note.
 * Code spans are set aside first and restored verbatim, so `[label](url)` inside backticks stays literal.
 */
export function inlineText(text: string): string {
  if (text.length > INLINE_MAX_CHARS) return text;
  const spans: string[] = [];
  return text
    .replace(/\u0000/g, "")
    .replace(/`([^`]+)`/g, (_, code: string) => `\u0000${spans.push(code) - 1}\u0000`)
    .replace(EMBED, (...args) => `[Embedded: ${embedOf(args as unknown as RegExpExecArray).name}]`)
    .replace(/\[\[([^[\]|]+)\|([^[\]]+)\]\]/g, "$2")
    .replace(/\[\[([^[\]#]+)(?:#[^[\]]*)?\]\]/g, (_, path: string) => path.split("/").pop() ?? path)
    .replace(/\[([^[\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/==(.+?)==/g, "$1")
    .replace(/(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s).,!?:;])/g, "$1$3")
    .replace(/\u0000(\d+)\u0000/g, (_, index: string) => spans[Number(index)] ?? "");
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

function fenceCloser(marker: string): RegExp {
  return new RegExp(`^\\s{0,3}${marker[0]}{${marker.length},}\\s*$`);
}

/** A trailing block ID. Only a `^` can start a match, so long space runs stay linear. */
const BLOCK_ID = /(?:^|\s)\^[A-Za-z0-9-]+\s*$/;

/**
 * Removes what Obsidian hides in reading view, so it never reaches a report: `%% … %%` comments and HTML
 * `<!-- … -->` comments (both may span lines; an unclosed one runs to the end of the note) and trailing block IDs
 * (`^abc123`). Code fences are left untouched. A line that held only hidden content is dropped.
 */
function stripHidden(lines: string[]): string[] {
  const out: string[] = [];
  let comment: "%%" | "-->" | null = null;
  let fenceClose: RegExp | null = null;
  for (const line of lines) {
    if (fenceClose) {
      out.push(line);
      if (fenceClose.test(line)) fenceClose = null;
      continue;
    }
    const fence = comment ? null : FENCE.exec(line);
    if (fence) {
      fenceClose = fenceCloser(fence[1]);
      out.push(line);
      continue;
    }
    let rest = line;
    let kept = "";
    while (rest) {
      if (comment) {
        const end = rest.indexOf(comment);
        if (end < 0) break;
        rest = rest.slice(end + comment.length);
        comment = null;
        continue;
      }
      const percent = rest.indexOf("%%");
      const html = rest.indexOf("<!--");
      const start = percent < 0 ? html : html < 0 ? percent : Math.min(percent, html);
      if (start < 0) {
        kept += rest;
        break;
      }
      // A comment marker inside an inline code span (`printf("%%d")`) is code: Obsidian does not hide it either.
      const through = rest.length <= INLINE_MAX_CHARS ? codeSpanAround(rest, start) : -1;
      if (through > 0) {
        kept += rest.slice(0, through);
        rest = rest.slice(through);
        continue;
      }
      kept += rest.slice(0, start);
      if (start === percent) {
        comment = "%%";
        rest = rest.slice(start + 2);
      } else {
        comment = "-->";
        rest = rest.slice(start + 4);
      }
    }
    const visible = kept.replace(BLOCK_ID, "");
    if (visible.trim() || !line.trim()) out.push(visible);
  }
  return out;
}

/**
 * The index just after the inline code span of `text` that contains position `at` (not counting its opening
 * backticks), or -1 when none does. A span runs from a run of backticks to the next run of the same length. A run
 * with no partner is plain text, remembered by length so that each length is searched for once: the scan stays linear.
 */
function codeSpanAround(text: string, at: number): number {
  const unmatched = new Set<number>();
  let from = 0;
  while (from < at) {
    const open = text.indexOf("`", from);
    if (open < 0 || open >= at) return -1;
    let length = 1;
    while (text[open + length] === "`") length += 1;
    from = open + length;
    if (unmatched.has(length)) continue;
    const runs = /`+/g;
    runs.lastIndex = from;
    let close = -1;
    for (let found = runs.exec(text); found; found = runs.exec(text)) {
      if (found[0].length === length) {
        close = found.index + length;
        break;
      }
    }
    if (close < 0) {
      unmatched.add(length);
      continue;
    }
    if (close > at) return close;
    from = close;
  }
  return -1;
}

/** A line-based reading of a note, enough for the report. Anything unrecognised is paragraph text. */
export function noteToBlocks(markdown: string): NoteBlock[] {
  const lines = stripHidden(splitFrontmatter(markdown).body.split(/\r?\n/));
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
      const close = fenceCloser(marker);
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
    // The divider must contain a pipe, so text followed by a plain `---` (a setext underline) is not a table.
    if (line.includes("|") && i + 1 < lines.length && lines[i + 1].includes("|") && TABLE_DIVIDER.test(lines[i + 1])) {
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
