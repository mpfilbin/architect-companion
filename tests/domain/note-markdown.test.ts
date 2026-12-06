import { describe, expect, it } from "vitest";
import { INLINE_MAX_CHARS, inlineText, noteToBlocks } from "../../src/domain/note-markdown";

/**
 * Wall-clock budget for the 1 MB linear-time checks. This takes about 125 ms on a laptop, but CI runners are several
 * times slower and share the CPU between test files, and a 500 ms budget failed there. A parse that is quadratic in
 * the input takes far longer than this on 1 MB, so the budget still catches one.
 */
const MEGABYTE_BUDGET_MS = 2000;

describe("noteToBlocks", () => {
  it("does not read a comment marker inside an inline code span as a comment", () => {
    const text = (markdown: string) => noteToBlocks(markdown).map((block) => ("text" in block ? block.text : "")).join("\n");
    expect(text('Use `printf("%%d")` here')).toContain("%%d");
    expect(text('Use `printf("%%d")` here')).toContain("here");
    expect(text("Keep ``a <!-- b`` and hide %% this %% text")).toContain("<!-- b");
    expect(text("Keep ``a <!-- b`` and hide %% this %% text")).not.toContain("this");
    // An unclosed backtick is plain text, so a comment after it is still a comment.
    expect(text("An unclosed ` tick then %% hidden %% shown")).not.toContain("hidden");
    expect(text("An unclosed ` tick then %% hidden %% shown")).toContain("shown");
  });

  it("scans lines full of backtick runs in bounded time", () => {
    const line = `${"`a``b```c````".repeat(150)}%% x`;
    const note = `${line.slice(0, INLINE_MAX_CHARS - 1)}\n`.repeat(Math.ceil((512 * 1024) / INLINE_MAX_CHARS));
    const start = performance.now();
    noteToBlocks(note);
    expect(performance.now() - start).toBeLessThan(MEGABYTE_BUDGET_MS);
  });

  it("strips frontmatter and maps headings to h4 and paragraphs", () => {
    expect(noteToBlocks("---\ndate: 2026-11-29\n---\n# Title\n\nFirst line\nsecond line\n\n### Sub ###\n")).toEqual([
      { kind: "h4", text: "Title" },
      { kind: "p", text: "First line\nsecond line" },
      { kind: "h4", text: "Sub" },
    ]);
  });

  it("maps bullet, numbered and task lists", () => {
    expect(noteToBlocks("- a\n- **b**\n  - nested\n\n1. one\n2) two\n\n- [ ] todo\n- [x] done\n")).toEqual([
      { kind: "list", items: ["a", "b", "nested"], ordered: false },
      { kind: "list", items: ["one", "two"], ordered: true },
      { kind: "list", items: ["☐ todo", "☑ done"], ordered: false },
    ]);
  });

  it("maps tables", () => {
    expect(noteToBlocks("| A | B |\n| --- | :-: |\n| 1 | [[x\\|y]] |\n| 2 | `c` |\n")).toEqual([
      { kind: "table", head: ["A", "B"], rows: [["1", "y"], ["2", "c"]] },
    ]);
  });

  it("maps quotes and callouts to muted paragraphs", () => {
    expect(noteToBlocks("> [!warning] Careful\n> Mind the gap\n\n> plain quote\n")).toEqual([
      { kind: "p", text: "Careful\nMind the gap", muted: true },
      { kind: "p", text: "plain quote", muted: true },
    ]);
  });

  it("maps code fences, diagram fences, and unterminated fences", () => {
    expect(noteToBlocks("```ts\nconst a = 1;\n```\n\n~~~mermaid\nflowchart LR\n~~~\n\n```dot\ndigraph{}\n```\n\n```\nopen")).toEqual([
      { kind: "code", lang: "ts", text: "const a = 1;" },
      { kind: "diagram", type: "mermaid", source: "flowchart LR" },
      { kind: "diagram", type: "graphviz", source: "digraph{}" },
      { kind: "code", lang: "", text: "open" },
    ]);
  });

  it("keeps a longer fence open past a shorter one", () => {
    expect(noteToBlocks("````md\n```\ninner\n```\n````\n")).toEqual([{ kind: "code", lang: "md", text: "```\ninner\n```" }]);
  });

  it("turns standalone embeds into embed blocks, including Markdown images and remote ones", () => {
    expect(noteToBlocks("![[context.puml]]\n![[photo.png|300]] ![[Note#Heading]]\n![Alt](images/a%20b.png)\n![x](https://example.com/x.png)\n")).toEqual([
      { kind: "embed", target: "context.puml", name: "context.puml" },
      { kind: "embed", target: "photo.png", name: "photo.png" },
      { kind: "embed", target: "Note", name: "Note#Heading" },
      { kind: "embed", target: "images/a b.png", name: "Alt" },
      { kind: "embed", target: "https://example.com/x.png", name: "x" },
    ]);
  });

  it("keeps raw HTML and script as text, and skips horizontal rules", () => {
    expect(noteToBlocks("<div onclick=\"x()\">hi</div>\n\n***\n\n<script>alert(1)</script>\n")).toEqual([
      { kind: "p", text: "<div onclick=\"x()\">hi</div>" },
      { kind: "p", text: "<script>alert(1)</script>" },
    ]);
  });

  it("survives empty input and very long lines", () => {
    expect(noteToBlocks("")).toEqual([]);
    const long = "word ".repeat(5000).trim();
    expect(noteToBlocks(long)).toEqual([{ kind: "p", text: long }]);
  });
});

describe("noteToBlocks hardening", () => {
  it("keeps a # that is part of the heading text and strips a closing sequence", () => {
    expect(noteToBlocks("# Using C#\n# Title ##\n#\n## # \n")).toEqual([
      { kind: "h4", text: "Using C#" },
      { kind: "h4", text: "Title" },
      { kind: "h4", text: "" },
      { kind: "h4", text: "" },
    ]);
  });

  it("reads headings with long space or hash runs in linear time", () => {
    const spaces = `# a${" ".repeat(20000)}b`;
    const hashes = `# a ${"#".repeat(20000)}b`;
    const start = performance.now();
    expect(noteToBlocks(spaces)).toEqual([{ kind: "h4", text: `a${" ".repeat(20000)}b` }]);
    expect(noteToBlocks(hashes)).toEqual([{ kind: "h4", text: `a ${"#".repeat(20000)}b` }]);
    expect(performance.now() - start).toBeLessThan(100);
  });

  it("reads headings with long space runs and a stray line terminator in linear time", () => {
    const spaces = " ".repeat(40000);
    const start = performance.now();
    expect(noteToBlocks(`# ${spaces}x\r`)).toEqual([{ kind: "h4", text: "x" }]);
    expect(noteToBlocks(`# ${spaces}x\u2028`)).toEqual([{ kind: "h4", text: "x" }]);
    expect(noteToBlocks(`# ${spaces}x\u2029 ##`)).toEqual([{ kind: "h4", text: "x" }]);
    expect(noteToBlocks("# a\rb\r")).toEqual([{ kind: "h4", text: "a\rb" }]);
    expect(performance.now() - start).toBeLessThan(100);
  });

  it.each(["_a ", "![a](", "[a](", "[[a", "**a ", "`a ", "~~a ", "==a "])(
    "reads a 1 MB single line of %j in linear time, leaving it as plain text",
    (pattern) => {
      const line = pattern.repeat(Math.ceil((1024 * 1024) / pattern.length)).trim();
      for (const note of [line, `# ${line}`, `- ${line}`, `> ${line}`, `a | b\n--|--\n${line} | x`]) {
        const start = performance.now();
        const blocks = noteToBlocks(note);
        expect(performance.now() - start).toBeLessThan(MEGABYTE_BUDGET_MS);
        expect(JSON.stringify(blocks)).toContain(JSON.stringify(line).slice(1, -1));
      }
    },
  );

  // One pattern per test, with a longer timeout than the default: CI runners are slow and share the CPU.
  it.each(["_a ", " _a", "(_a ", "![a](", "*a "])(
    "reads half a megabyte of %j lines, each just under the cap, in bounded time",
    (pattern) => {
      const text = pattern.repeat(Math.floor((INLINE_MAX_CHARS - 1) / pattern.length));
      const note = `${text}\n\n`.repeat(Math.ceil((512 * 1024) / text.length));
      const start = performance.now();
      noteToBlocks(note);
      expect(performance.now() - start).toBeLessThan(MEGABYTE_BUDGET_MS);
    },
    30_000,
  );

  it("reads a 1 MB paragraph of short hostile lines in linear time, still rewriting each line", () => {
    const note = "[a](\n**a** [b](c)\n".repeat(60000);
    const start = performance.now();
    const [block] = noteToBlocks(note);
    expect(performance.now() - start).toBeLessThan(MEGABYTE_BUDGET_MS);
    expect(block).toMatchObject({ kind: "p" });
    expect((block as { text: string }).text.split("\n").slice(0, 2)).toEqual(["[a](", "a b"]);
  });

  it("does not read an over-long line of embeds as embed blocks", () => {
    const line = "![[a.png]]".repeat(2000);
    expect(noteToBlocks(line)).toEqual([{ kind: "p", text: line }]);
    expect(noteToBlocks("![[a.png]] ![[b.png]]")).toHaveLength(2);
  });

  it("treats fence languages that are Object prototype keys as code", () => {
    expect(noteToBlocks("```constructor\nx\n```\n\n```__proto__\ny\n```\n")).toEqual([
      { kind: "code", lang: "constructor", text: "x" },
      { kind: "code", lang: "__proto__", text: "y" },
    ]);
  });
});

describe("inlineText", () => {
  it("reduces inline Markdown to display text", () => {
    expect(inlineText("**bold** _it_ *em* ~~gone~~ ==hi== `code`")).toBe("bold it em gone hi code");
    expect(inlineText("See [[Team/Sync|the sync]], [[Spike#Findings]] and [docs](https://x.y)")).toBe("See the sync, Spike and docs");
    expect(inlineText("inline ![[pic.png]] here")).toBe("inline [Embedded: pic.png] here");
    expect(inlineText("snake_case_name stays")).toBe("snake_case_name stays");
  });
});

describe("hidden content and edge cases", () => {
  it("drops Obsidian and HTML comments, which reading view hides", () => {
    expect(noteToBlocks("Shown %% hidden %% text\n\n%%\nprivate: vendor X\n%%\n\nAfter <!-- note --> this\n\n<!--\nall\nhidden\n-->\nVisible")).toEqual([
      { kind: "p", text: "Shown  text" },
      { kind: "p", text: "After  this" },
      { kind: "p", text: "Visible" },
    ]);
    expect(noteToBlocks("Before\n%% never closed\nsecret")).toEqual([{ kind: "p", text: "Before" }]);
  });

  it("drops trailing block IDs, and keeps comments inside code fences", () => {
    expect(noteToBlocks("A paragraph ^abc-123\n\n- item ^x1\n\n^lone\n\n```\n%% kept %% ^kept\n```")).toEqual([
      { kind: "p", text: "A paragraph" },
      { kind: "list", items: ["item"], ordered: false },
      { kind: "code", lang: "", text: "%% kept %% ^kept" },
    ]);
  });

  it("does not read a line with inline triple backticks as a fence", () => {
    expect(noteToBlocks("```npm ci``` is required\n\n# Next\n\n- item")).toEqual([
      { kind: "p", text: "``npm ci`` is required" },
      { kind: "h4", text: "Next" },
      { kind: "list", items: ["item"], ordered: false },
    ]);
  });

  it("does not read text followed by a plain --- as a table", () => {
    expect(noteToBlocks("See [[Spec|the spec]] | more\n---\n")).toEqual([{ kind: "p", text: "See the spec | more" }]);
  });

  it("keeps link syntax inside code spans literal", () => {
    expect(inlineText("Use `[label](https://x)` and `[[Note]]` syntax, not [label](https://x)")).toBe(
      "Use [label](https://x) and [[Note]] syntax, not label",
    );
  });
});
