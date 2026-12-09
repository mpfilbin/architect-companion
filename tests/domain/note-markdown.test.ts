import { describe, expect, it } from "vitest";
import { INLINE_MAX_CHARS, inlineText, noteToBlocks } from "../../src/domain/note-markdown";

/**
 * Wall-clock budget for the 1 MB linear-time checks. This takes about 125 ms on a laptop, but CI runners are several
 * times slower and share the CPU between test files, and a 500 ms budget failed there. A parse that is quadratic in
 * the input takes far longer than this on 1 MB, so the budget still catches one.
 */
const MEGABYTE_BUDGET_MS = 2000;

/** The text of every block that has some, one block per line. */
const textOf = (markdown: string) => noteToBlocks(markdown).map((block) => ("text" in block ? block.text : "")).join("\n");
const took = (run: () => unknown) => {
  const start = performance.now();
  run();
  return performance.now() - start;
};

describe("Reading comment markers beside inline code", () => {
  describe("when a comment marker is inside an inline code span", () => {
    it("keeps the marker as text", () => {
      expect(textOf('Use `printf("%%d")` here')).toContain("%%d");
    });

    it("keeps the text after the span", () => {
      expect(textOf('Use `printf("%%d")` here')).toContain("here");
    });
  });

  describe("when a code span with an HTML comment marker is followed by a real comment", () => {
    it("keeps the marker in the span", () => {
      expect(textOf("Keep ``a <!-- b`` and hide %% this %% text")).toContain("<!-- b");
    });

    it("hides the real comment", () => {
      expect(textOf("Keep ``a <!-- b`` and hide %% this %% text")).not.toContain("this");
    });
  });

  describe("when a backtick is never closed", () => {
    it("is plain text, so a comment after it is still hidden", () => {
      expect(textOf("An unclosed ` tick then %% hidden %% shown")).not.toContain("hidden");
    });

    it("shows the text after the comment", () => {
      expect(textOf("An unclosed ` tick then %% hidden %% shown")).toContain("shown");
    });
  });

  describe("when lines are full of backtick runs", () => {
    it("scans them in bounded time", () => {
      const line = `${"`a``b```c````".repeat(150)}%% x`;
      const note = `${line.slice(0, INLINE_MAX_CHARS - 1)}\n`.repeat(Math.ceil((512 * 1024) / INLINE_MAX_CHARS));
      expect(took(() => noteToBlocks(note))).toBeLessThan(MEGABYTE_BUDGET_MS);
    });
  });
});

describe("Turning a note into blocks", () => {
  describe("when it has frontmatter, headings and paragraphs", () => {
    it("strips the frontmatter and maps headings to h4 and text to paragraphs", () => {
      expect(noteToBlocks("---\ndate: 2026-11-29\n---\n# Title\n\nFirst line\nsecond line\n\n### Sub ###\n")).toEqual([
        { kind: "h4", text: "Title" },
        { kind: "p", text: "First line\nsecond line" },
        { kind: "h4", text: "Sub" },
      ]);
    });
  });

  describe("when it has lists", () => {
    it("maps bullet lists, flattening nested items", () => {
      expect(noteToBlocks("- a\n- **b**\n  - nested\n")).toEqual([{ kind: "list", items: ["a", "b", "nested"], ordered: false }]);
    });

    it("maps numbered lists, whichever punctuation they use", () => {
      expect(noteToBlocks("1. one\n2) two\n")).toEqual([{ kind: "list", items: ["one", "two"], ordered: true }]);
    });

    it("maps task lists to checkbox characters", () => {
      expect(noteToBlocks("- [ ] todo\n- [x] done\n")).toEqual([{ kind: "list", items: ["☐ todo", "☑ done"], ordered: false }]);
    });
  });

  describe("when it has a table", () => {
    it("maps the header and rows, reducing inline Markdown and escaped pipes", () => {
      expect(noteToBlocks("| A | B |\n| --- | :-: |\n| 1 | [[x\\|y]] |\n| 2 | `c` |\n")).toEqual([
        { kind: "table", head: ["A", "B"], rows: [["1", "y"], ["2", "c"]] },
      ]);
    });
  });

  describe("when it has quotes and callouts", () => {
    it("maps them to muted paragraphs", () => {
      expect(noteToBlocks("> [!warning] Careful\n> Mind the gap\n\n> plain quote\n")).toEqual([
        { kind: "p", text: "Careful\nMind the gap", muted: true },
        { kind: "p", text: "plain quote", muted: true },
      ]);
    });
  });

  describe("when it has code fences", () => {
    it("maps a code fence to a code block with its language", () => {
      expect(noteToBlocks("```ts\nconst a = 1;\n```\n")).toEqual([{ kind: "code", lang: "ts", text: "const a = 1;" }]);
    });

    it("maps a Mermaid fence to a diagram block", () => {
      expect(noteToBlocks("~~~mermaid\nflowchart LR\n~~~\n")).toEqual([{ kind: "diagram", type: "mermaid", source: "flowchart LR" }]);
    });

    it("maps a dot fence to a Graphviz diagram block", () => {
      expect(noteToBlocks("```dot\ndigraph{}\n```\n")).toEqual([{ kind: "diagram", type: "graphviz", source: "digraph{}" }]);
    });

    it("runs an unterminated fence to the end", () => {
      expect(noteToBlocks("```\nopen")).toEqual([{ kind: "code", lang: "", text: "open" }]);
    });

    it("keeps a longer fence open past a shorter one", () => {
      expect(noteToBlocks("````md\n```\ninner\n```\n````\n")).toEqual([{ kind: "code", lang: "md", text: "```\ninner\n```" }]);
    });

    it("treats fence languages that are Object prototype keys as code", () => {
      expect(noteToBlocks("```constructor\nx\n```\n\n```__proto__\ny\n```\n")).toEqual([
        { kind: "code", lang: "constructor", text: "x" },
        { kind: "code", lang: "__proto__", text: "y" },
      ]);
    });
  });

  describe("when it has standalone embeds", () => {
    it("turns a diagram embed into an embed block", () => {
      expect(noteToBlocks("![[context.puml]]\n")).toEqual([{ kind: "embed", target: "context.puml", name: "context.puml" }]);
    });

    it("drops the size from an image embed", () => {
      expect(noteToBlocks("![[photo.png|300]]\n")).toEqual([{ kind: "embed", target: "photo.png", name: "photo.png" }]);
    });

    it("targets the note and names the heading for a note embed", () => {
      expect(noteToBlocks("![[Note#Heading]]\n")).toEqual([{ kind: "embed", target: "Note", name: "Note#Heading" }]);
    });

    it("decodes the path of a Markdown image and uses its alt text as the name", () => {
      expect(noteToBlocks("![Alt](images/a%20b.png)\n")).toEqual([{ kind: "embed", target: "images/a b.png", name: "Alt" }]);
    });

    it("keeps a remote image as an embed", () => {
      expect(noteToBlocks("![x](https://example.com/x.png)\n")).toEqual([{ kind: "embed", target: "https://example.com/x.png", name: "x" }]);
    });

    it("reads two embeds on a line as two blocks", () => {
      expect(noteToBlocks("![[a.png]] ![[b.png]]")).toHaveLength(2);
    });

    it("does not read an over-long line of embeds as embed blocks", () => {
      const line = "![[a.png]]".repeat(2000);
      expect(noteToBlocks(line)).toEqual([{ kind: "p", text: line }]);
    });
  });

  describe("when it has raw HTML and horizontal rules", () => {
    it("keeps the HTML and script as text and skips the rule", () => {
      expect(noteToBlocks("<div onclick=\"x()\">hi</div>\n\n***\n\n<script>alert(1)</script>\n")).toEqual([
        { kind: "p", text: "<div onclick=\"x()\">hi</div>" },
        { kind: "p", text: "<script>alert(1)</script>" },
      ]);
    });
  });

  describe("when the input is empty", () => {
    it("has no blocks", () => {
      expect(noteToBlocks("")).toEqual([]);
    });
  });

  describe("when a line is very long", () => {
    it("keeps it whole", () => {
      const long = "word ".repeat(5000).trim();
      expect(noteToBlocks(long)).toEqual([{ kind: "p", text: long }]);
    });
  });
});

describe("Reading headings", () => {
  describe("when a # is part of the heading text", () => {
    it("keeps it", () => {
      expect(noteToBlocks("# Using C#\n")).toEqual([{ kind: "h4", text: "Using C#" }]);
    });
  });

  describe("when a heading has a closing sequence", () => {
    it("strips it", () => {
      expect(noteToBlocks("# Title ##\n")).toEqual([{ kind: "h4", text: "Title" }]);
    });
  });

  describe("when a heading is empty", () => {
    it.each(["#\n", "## # \n"])("is an empty h4 for %j", (note) => {
      expect(noteToBlocks(note)).toEqual([{ kind: "h4", text: "" }]);
    });
  });

  describe("when a heading has a long run of spaces", () => {
    it("reads it in linear time", () => {
      expect(took(() => noteToBlocks(`# a${" ".repeat(20000)}b`))).toBeLessThan(100);
    });

    it("keeps the spaces", () => {
      expect(noteToBlocks(`# a${" ".repeat(20000)}b`)).toEqual([{ kind: "h4", text: `a${" ".repeat(20000)}b` }]);
    });
  });

  describe("when a heading has a long run of hashes", () => {
    it("reads it in linear time", () => {
      expect(took(() => noteToBlocks(`# a ${"#".repeat(20000)}b`))).toBeLessThan(100);
    });

    it("keeps the hashes", () => {
      expect(noteToBlocks(`# a ${"#".repeat(20000)}b`)).toEqual([{ kind: "h4", text: `a ${"#".repeat(20000)}b` }]);
    });
  });

  describe("when a heading has long space runs and a stray line terminator", () => {
    const spaces = " ".repeat(40000);

    it.each([["a carriage return", "\r", "# {s}x\r"], ["a line separator", " ", "# {s}x "], ["a paragraph separator and a closing sequence", " ", "# {s}x  ##"]])("reads it in linear time with %s", (_name, _terminator, template) => {
      expect(took(() => noteToBlocks(template.replace("{s}", spaces)))).toBeLessThan(100);
    });

    it.each([["a carriage return", "# {s}x\r"], ["a line separator", "# {s}x "], ["a paragraph separator and a closing sequence", "# {s}x  ##"]])("trims the spaces with %s", (_name, template) => {
      expect(noteToBlocks(template.replace("{s}", spaces))).toEqual([{ kind: "h4", text: "x" }]);
    });

    it("keeps a stray carriage return inside the text", () => {
      expect(noteToBlocks("# a\rb\r")).toEqual([{ kind: "h4", text: "a\rb" }]);
    });
  });
});

describe("Reading hostile lines", () => {
  describe.each(["_a ", "![a](", "[a](", "[[a", "**a ", "`a ", "~~a ", "==a "])("when a 1 MB single line is repeats of %j", (pattern) => {
    const line = pattern.repeat(Math.ceil((1024 * 1024) / pattern.length)).trim();
    const notes = [line, `# ${line}`, `- ${line}`, `> ${line}`, `a | b\n--|--\n${line} | x`];

    it.each(notes.map((note, i) => [["a paragraph", "a heading", "a list item", "a quote", "a table cell"][i], note] as const))("reads it in linear time in %s", (_where, note) => {
      expect(took(() => noteToBlocks(note))).toBeLessThan(MEGABYTE_BUDGET_MS);
    });

    it.each(notes.map((note, i) => [["a paragraph", "a heading", "a list item", "a quote", "a table cell"][i], note] as const))("leaves it as plain text in %s", (_where, note) => {
      expect(JSON.stringify(noteToBlocks(note))).toContain(JSON.stringify(line).slice(1, -1));
    });
  });

  // One pattern per test, with a longer timeout than the default: CI runners are slow and share the CPU.
  describe.each(["_a ", " _a", "(_a ", "![a](", "*a "])("when half a megabyte is %j lines each just under the cap", (pattern) => {
    it("reads it in bounded time", () => {
      const text = pattern.repeat(Math.floor((INLINE_MAX_CHARS - 1) / pattern.length));
      const note = `${text}\n\n`.repeat(Math.ceil((512 * 1024) / text.length));
      expect(took(() => noteToBlocks(note))).toBeLessThan(MEGABYTE_BUDGET_MS);
    }, 30_000);
  });

  describe("when a 1 MB paragraph is made of short hostile lines", () => {
    const note = "[a](\n**a** [b](c)\n".repeat(60000);

    it("reads it in linear time", () => {
      expect(took(() => noteToBlocks(note))).toBeLessThan(MEGABYTE_BUDGET_MS);
    });

    it("is one paragraph", () => {
      expect(noteToBlocks(note)[0]).toMatchObject({ kind: "p" });
    });

    it("still rewrites each line", () => {
      expect((noteToBlocks(note)[0] as { text: string }).text.split("\n").slice(0, 2)).toEqual(["[a](", "a b"]);
    });
  });
});

describe("Reducing inline Markdown to display text", () => {
  it("reduces emphasis, strikethrough, highlights and code to their text", () => {
    expect(inlineText("**bold** _it_ *em* ~~gone~~ ==hi== `code`")).toBe("bold it em gone hi code");
  });

  it("reduces wikilinks and links to their labels", () => {
    expect(inlineText("See [[Team/Sync|the sync]], [[Spike#Findings]] and [docs](https://x.y)")).toBe("See the sync, Spike and docs");
  });

  it("marks an inline embed", () => {
    expect(inlineText("inline ![[pic.png]] here")).toBe("inline [Embedded: pic.png] here");
  });

  it("leaves underscores inside a word", () => {
    expect(inlineText("snake_case_name stays")).toBe("snake_case_name stays");
  });

  it("keeps link syntax inside code spans literal", () => {
    expect(inlineText("Use `[label](https://x)` and `[[Note]]` syntax, not [label](https://x)")).toBe("Use [label](https://x) and [[Note]] syntax, not label");
  });
});

describe("Hiding content that reading view hides", () => {
  describe("when a note has Obsidian and HTML comments", () => {
    const blocks = () => noteToBlocks("Shown %% hidden %% text\n\n%%\nprivate: vendor X\n%%\n\nAfter <!-- note --> this\n\n<!--\nall\nhidden\n-->\nVisible");

    it("drops an inline Obsidian comment", () => {
      expect(blocks()[0]).toEqual({ kind: "p", text: "Shown  text" });
    });

    it("drops an inline HTML comment", () => {
      expect(blocks()[1]).toEqual({ kind: "p", text: "After  this" });
    });

    it("drops block comments, showing only what follows", () => {
      expect(blocks()).toEqual([
        { kind: "p", text: "Shown  text" },
        { kind: "p", text: "After  this" },
        { kind: "p", text: "Visible" },
      ]);
    });
  });

  describe("when an Obsidian comment is never closed", () => {
    it("hides everything after it", () => {
      expect(noteToBlocks("Before\n%% never closed\nsecret")).toEqual([{ kind: "p", text: "Before" }]);
    });
  });

  describe("when blocks end with block IDs", () => {
    it("drops the ID from a paragraph", () => {
      expect(noteToBlocks("A paragraph ^abc-123\n")).toEqual([{ kind: "p", text: "A paragraph" }]);
    });

    it("drops the ID from a list item", () => {
      expect(noteToBlocks("- item ^x1\n")).toEqual([{ kind: "list", items: ["item"], ordered: false }]);
    });

    it("drops a line that is only an ID", () => {
      expect(noteToBlocks("^lone\n")).toEqual([]);
    });
  });

  describe("when a code fence holds a comment and an ID", () => {
    it("keeps both", () => {
      expect(noteToBlocks("```\n%% kept %% ^kept\n```")).toEqual([{ kind: "code", lang: "", text: "%% kept %% ^kept" }]);
    });
  });
});

describe("Telling fences and tables from text that only looks like them", () => {
  describe("when a line has inline triple backticks", () => {
    it("does not read it as a fence", () => {
      expect(noteToBlocks("```npm ci``` is required\n\n# Next\n\n- item")).toEqual([
        { kind: "p", text: "``npm ci`` is required" },
        { kind: "h4", text: "Next" },
        { kind: "list", items: ["item"], ordered: false },
      ]);
    });
  });

  describe("when text is followed by a plain ---", () => {
    it("does not read it as a table", () => {
      expect(noteToBlocks("See [[Spec|the spec]] | more\n---\n")).toEqual([{ kind: "p", text: "See the spec | more" }]);
    });
  });
});
