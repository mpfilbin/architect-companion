import { reindent, type LineLanguage, type LinePlan } from "./lines";

/**
 * PlantUML and C4: blocks from braces, multi-line macro parentheses and the sequence and activity keywords.
 * Free text (notes, legends, multi-line titles and activities, styles) is copied exactly.
 */

/** A keyword used as a keyword, not as a participant's name ("loop -> B"). */
const NOT_A_NAME = String.raw`(?=$|\s+(?![-.<:=]))`;
const word = (pattern: string) => new RegExp(`^(?:${pattern})${NOT_A_NAME}`, "i");

const FRAGMENT = word("alt|opt|loop|par|critical|group");
// A bare "break" is the activity statement; with a label it opens a sequence fragment.
const BREAK = /^break\s+(?![-.<:=])\S/i;
const BOX = word("box");
const IF = /^if\s*\(/i;
const WHILE = /^while\s*\(/i;
const SWITCH = /^switch\s*\(/i;
const REPEAT = word("repeat");
const REPEAT_WHILE = /^repeat\s*while\b/i;
const FORK = word("fork|split");
const FORK_AGAIN = /^(?:fork|split)\s+again\b/i;

const END_FRAGMENT = /^end(?:\s+(?:alt|opt|loop|par|break|critical|group))?$/i;
const ENDS: [RegExp, string][] = [
  [/^end\s*box\b/i, "box"],
  [/^end\s*if\b/i, "if"],
  [/^end\s*while\b/i, "while"],
  [/^end\s*switch\b/i, "switch"],
  [/^end\s*(?:fork|merge|split)\b/i, "fork"],
];
const MIDDLES: [RegExp, string[]][] = [
  [/^(?:else|also)\b/i, ["fragment", "if"]],
  [/^else\s*if\b/i, ["if"]],
  [FORK_AGAIN, ["fork"]],
  [/^case\s*\(/i, ["switch"]],
];

/** Openers of free text, each with the line that ends it. A ":" or quoted text on the line keeps it to one line. */
const TEXT_BLOCKS: [RegExp, RegExp][] = [
  [/^(?:floating\s+)?[hr]?note\b(?![^:]*:)(?!\s+")/i, /^end\s*[hr]?note\b/i],
  [/^ref\s+over\b(?![^:]*:)/i, /^end\s*ref\b/i],
  [/^(?:(?:left|right|center)\s+)?legend(?:\s+(?:top|bottom|left|right|center))*$/i, /^end\s*legend\b/i],
  [/^title$/i, /^end\s*title\b/i],
  [/^(?:(?:left|right|center)\s+)?header$/i, /^end\s*header\b/i],
  [/^(?:(?:left|right|center)\s+)?footer$/i, /^end\s*footer\b/i],
  [/^<style>$/i, /<\/style>/i],
];
const ACTIVITY_END = /[;|<>/\\\]}]$/;

function plantumlLanguage(): LineLanguage {
  let textEnd: RegExp | null = null;
  let comment = false;

  return {
    inside: () => textEnd !== null || comment,
    read(line, blocks) {
      const text = line.trim();
      if (comment) {
        if (text.includes("'/")) comment = false;
        return {};
      }
      if (textEnd) {
        if (!textEnd.test(text)) return {};
        textEnd = null;
        return {};
      }
      if (text.startsWith("'")) return {};
      if (text.startsWith("/'")) {
        comment = !text.includes("'/", 2);
        return {};
      }
      for (const [start, end] of TEXT_BLOCKS) {
        if (start.test(text) && !end.test(text)) {
          textEnd = end;
          return {};
        }
      }
      if (text.startsWith(":") && !ACTIVITY_END.test(text)) {
        textEnd = ACTIVITY_END;
        return { keepEnd: true };
      }

      const top = blocks[blocks.length - 1];
      for (const [pattern, tag] of ENDS) if (pattern.test(text)) return { closeFirst: top === tag ? 1 : 0 };
      // In an activity diagram a bare "end" is a final node, so it only closes a sequence fragment.
      if (END_FRAGMENT.test(text)) return { closeFirst: top === "fragment" ? 1 : 0 };
      if (REPEAT_WHILE.test(text)) return { closeFirst: top === "repeat" ? 1 : 0 };
      for (const [pattern, tags] of MIDDLES) if (pattern.test(text)) return { outdent: top !== undefined && tags.includes(top) };

      const plan: LinePlan = { open: [] };
      let rest = text;
      while (rest.startsWith("}") || rest.startsWith(")")) {
        plan.closeFirst = (plan.closeFirst ?? 0) + 1;
        rest = rest.slice(1).trimStart();
      }
      if (IF.test(text)) {
        if (!/\bend\s*if$/i.test(text)) plan.open!.push("if");
      } else if (WHILE.test(text)) plan.open!.push("while");
      else if (SWITCH.test(text)) plan.open!.push("switch");
      else if (REPEAT.test(text)) plan.open!.push("repeat");
      else if (FORK.test(text)) plan.open!.push("fork");
      else if (BOX.test(text)) plan.open!.push("box");
      else if (FRAGMENT.test(text) || BREAK.test(text)) plan.open!.push("fragment");
      else if (rest.endsWith("{") || rest.endsWith("(")) plan.open!.push("brace");
      return plan;
    },
  };
}

export function formatPlantuml(source: string): string {
  // Mind maps, YAML, JSON, Salt, Ditaa and the like read their indentation, so they are left alone.
  const starts = [...source.matchAll(/^[ \t]*@start(\w+)/gm)].map((match) => match[1].toLowerCase());
  if (starts.some((start) => start !== "uml")) return source;
  // A description that runs over several lines (`component Foo [` ... `]`) is text whose indentation is meant.
  if (/\[[ \t]*$/m.test(source)) return source;
  return reindent(source, plantumlLanguage());
}
