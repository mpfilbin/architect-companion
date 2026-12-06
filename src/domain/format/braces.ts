import { reindent, type LineLanguage, type LinePlan } from "./lines";

/** Re-indentation by bracket depth, for Graphviz, D2, Structurizr and blockdiag. */

export interface BraceRules {
  /** Opening brackets that indent, as a string ("{["). */
  brackets: string;
  /** Comment markers that start a comment at the start of a line or after a space. */
  lineComments: string[];
  blockComments: [string, string][];
  quotes: string[];
  /** Strings may run over several lines (Graphviz). */
  multilineStrings?: boolean;
  /** Graphviz HTML-like labels: label=<…>. */
  htmlLabels?: boolean;
  /** D2 block strings: key: |md … | */
  blockStrings?: boolean;
  /** A trailing backslash joins the next line to this one (Structurizr). */
  continuations?: boolean;
}

const CLOSER: Record<string, string> = { "{": "}", "[": "]", "(": ")" };
const D2_BLOCK = /^(\|+)([`~!@#$%^&*+=?-]*)/;
const QUOTE_MAY_FOLLOW = /[\s:([{.;,=<>]/;

type Carry = { kind: "string"; quote: string } | { kind: "until"; end: string; trim: boolean } | { kind: "html"; depth: number } | { kind: "continued" } | null;

/** The index just past the closing quote, or -1 when the string does not end on this line. */
function stringEnd(line: string, from: number, quote: string): number {
  for (let i = from; i < line.length; i += 1) {
    if (line[i] === "\\") i += 1;
    else if (line[i] === quote) return i + 1;
  }
  return -1;
}

export function braceLanguage(rules: BraceRules): LineLanguage {
  let carry: Carry = null;
  const closers = new Set([...rules.brackets].map((open) => CLOSER[open]));

  return {
    inside: () => carry !== null,
    read(line) {
      const opened: string[] = [];
      let closeFirst = 0;
      let close = 0;
      let leading = carry === null;
      let i = 0;
      /** The last non-space character read outside a string or comment. */
      let last = "";
      if (carry?.kind === "continued") carry = null;

      while (i < line.length) {
        if (carry?.kind === "string") {
          const end = stringEnd(line, i, carry.quote);
          if (end === -1) break;
          i = end;
          carry = null;
          continue;
        }
        if (carry?.kind === "until") {
          const at = line.indexOf(carry.end, i);
          if (at === -1) break;
          i = at + carry.end.length;
          carry = null;
          continue;
        }
        if (carry?.kind === "html") {
          if (line[i] === "<") carry.depth += 1;
          else if (line[i] === ">") carry.depth -= 1;
          if (carry.depth === 0) carry = null;
          i += 1;
          continue;
        }
        const ch = line[i];
        const before = i === 0 ? " " : line[i - 1];
        const block = rules.blockComments.find(([start]) => line.startsWith(start, i));
        if (block) {
          carry = { kind: "until", end: block[1], trim: false };
          i += block[0].length;
          leading = false;
          continue;
        }
        if (/\s/.test(before) && rules.lineComments.some((marker) => line.startsWith(marker, i))) break;
        if (/\s/.test(ch)) {
          i += 1;
          continue;
        }
        const follows = last;
        last = ch;
        if (closers.has(ch)) {
          if (opened.length) opened.pop();
          else if (leading) closeFirst += 1;
          else close += 1;
          i += 1;
          continue;
        }
        leading = false;
        if (rules.brackets.includes(ch)) {
          opened.push(ch);
          i += 1;
          continue;
        }
        // An apostrophe inside a word ("Bob's") is not a string.
        if (rules.quotes.includes(ch) && (ch === '"' || QUOTE_MAY_FOLLOW.test(before))) {
          const end = stringEnd(line, i + 1, ch);
          if (end !== -1) i = end;
          else if (rules.multilineStrings) {
            carry = { kind: "string", quote: ch };
            break;
          } else i += 1;
          continue;
        }
        if (rules.htmlLabels && ch === "<" && follows === "=") {
          carry = { kind: "html", depth: 1 };
          i += 1;
          continue;
        }
        if (rules.blockStrings && ch === "|" && follows === ":") {
          const found = D2_BLOCK.exec(line.slice(i))!;
          carry = { kind: "until", end: [...found[2]].reverse().join("") + found[1], trim: true };
          i += found[0].length;
          continue;
        }
        i += 1;
      }

      if (rules.continuations && carry === null && line.trimEnd().endsWith("\\")) carry = { kind: "continued" };
      const plan: LinePlan = { closeFirst, close, open: opened };
      if (carry !== null && carry.kind !== "continued") plan.keepEnd = true;
      return plan;
    },
  };
}

const RULES: Record<string, BraceRules> = {
  graphviz: { brackets: "{[", lineComments: ["//", "#"], blockComments: [["/*", "*/"]], quotes: ['"'], multilineStrings: true, htmlLabels: true },
  d2: { brackets: "{[", lineComments: ["#"], blockComments: [['"""', '"""']], quotes: ['"', "'"], blockStrings: true },
  // `"""` opens a text block (a description): its lines are text, copied exactly like a comment's.
  structurizr: { brackets: "{", lineComments: ["//", "#"], blockComments: [["/*", "*/"], ['"""', '"""']], quotes: ['"'], continuations: true },
  blockdiag: { brackets: "{[", lineComments: ["//", "#"], blockComments: [["/*", "*/"]], quotes: ['"', "'"] },
};

export function formatBraces(type: keyof typeof RULES, source: string): string {
  return reindent(source, braceLanguage(RULES[type]));
}
