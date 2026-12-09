import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import {
  NOTE_TEMPLATES, filterNotes, linkpathOf, noteContent, noteFileName, parseNotesIndex, sortNotes, splitFrontmatter, wikilink,
  type NoteInfo,
} from "../../src/domain/notes";

const note = (path: string, updatedAt: number, source: NoteInfo["source"] = "project"): NoteInfo => ({
  path, title: path.split("/").pop()!.replace(/\.md$/, ""), folder: "", updatedAt, source, inReport: false,
});
const never = () => false;

describe("Splitting a note's frontmatter from its body", () => {
  it("separates the YAML from the body", () => {
    expect(splitFrontmatter("---\na: 1\n---\nBody\n")).toEqual({ yaml: "a: 1", body: "Body\n" });
  });

  it("has no YAML when there is no frontmatter", () => {
    expect(splitFrontmatter("No frontmatter")).toEqual({ yaml: null, body: "No frontmatter" });
  });

  it("has empty YAML when the frontmatter is empty", () => {
    expect(splitFrontmatter("---\n---\nBody\n")).toEqual({ yaml: "", body: "Body\n" });
  });

  it("reads CRLF line ends", () => {
    expect(splitFrontmatter("---\r\na: 1\r\n---\r\n")).toEqual({ yaml: "a: 1", body: "" });
  });
});

describe("Parsing the notes index", () => {
  describe("when the lists have wikilinks, aliases, junk and headings", () => {
    it("keeps the linked wikilinks without aliases, ignoring junk", () => {
      expect(parseNotesIndex({ linked: ["[[A]]", "[[A|alias]]", 3, "plain", "[[B#Heading]]"], report: "[[C]]" }).linked).toEqual(["[[A]]", "[[B#Heading]]"]);
    });

    it("reads a single wikilink written as a scalar as a one-entry list", () => {
      expect(parseNotesIndex({ linked: [], report: "[[C]]" }).report).toEqual(["[[C]]"]);
    });
  });

  describe("when there is no index", () => {
    it("has empty lists", () => {
      expect(parseNotesIndex(null)).toEqual({ linked: [], report: [] });
    });
  });
});

describe("Reading and building wikilinks", () => {
  it("extracts the path from a link with an alias", () => {
    expect(linkpathOf("[[Team/Sync|Weekly]]")).toBe("Team/Sync");
  });

  it("extracts the path from a link with a heading, ignoring spaces around it", () => {
    expect(linkpathOf(" [[Spike#Findings]] ")).toBe("Spike");
  });

  it("has no path for text that is not a wikilink", () => {
    expect(linkpathOf("Spike")).toBe("");
  });

  it("builds a wikilink from a path", () => {
    expect(wikilink("Team/Sync")).toBe("[[Team/Sync]]");
  });
});

describe("Naming a note's file", () => {
  describe("when the title is readable", () => {
    it("keeps it and adds the extension", () => {
      expect(noteFileName("  Platform sync: Q4  ", never)).toBe("Platform sync Q4.md");
    });
  });

  describe("when the title has illegal characters", () => {
    it("strips them", () => {
      expect(noteFileName('a/b\\c*d?e"f<g>h|i#j^k[l]m', never)).toBe("abcdefghijklm.md");
    });
  });

  describe("when the title is very long", () => {
    it("is cut at 100 characters", () => {
      expect(noteFileName("x".repeat(300), never)).toBe(`${"x".repeat(100)}.md`);
    });
  });

  describe("when the title is a Windows device name", () => {
    it.each(["CON", "nul"])("refuses %s as reserved", (name) => {
      expect(() => noteFileName(name, never)).toThrow("reserved");
    });

    it("explains that it is a reserved file name on Windows", () => {
      expect(() => noteFileName("CON", never)).toThrow("reserved file name on Windows");
    });

    it("accepts a name that only starts like one", () => {
      expect(noteFileName("Console", never)).toBe("Console.md");
    });
  });

  describe("when the title already has an extension", () => {
    it("keeps a typed .md as the one extension", () => {
      expect(noteFileName("Notes.md", never)).toBe("Notes.md");
    });

    it("lowercases a typed .MD", () => {
      expect(noteFileName("Notes.MD", never)).toBe("Notes.md");
    });

    it.each(["Design.excalidraw", "Design.excalidraw.md"])("refuses %s, which would be a drawing the list leaves out", (name) => {
      expect(() => noteFileName(name, never)).toThrow("drawing, not a note");
    });
  });

  describe("when the name is taken", () => {
    it("suffixes the next free number", () => {
      const taken = new Set(["Sync.md", "Sync 2.md"]);
      expect(noteFileName("Sync", (name) => taken.has(name))).toBe("Sync 3.md");
    });
  });

  describe("when the name is empty", () => {
    it("asks for a name for blanks", () => {
      expect(() => noteFileName("  ", never)).toThrow("Note name is required");
    });

    it("asks for a name when only illegal characters are left", () => {
      expect(() => noteFileName("/:*", never)).toThrow("Note name is required");
    });
  });

  describe("when the name starts with a dot", () => {
    it("refuses it", () => {
      expect(() => noteFileName(".hidden", never)).toThrow("Note name can't start with a dot");
    });
  });
});

describe("Writing a note from a template", () => {
  const content = (template: string, title: string) => noteContent(template, title, "2026-11-29", stringify);

  it("offers the five templates in order", () => {
    expect(NOTE_TEMPLATES.map((t) => t.label)).toEqual(["Blank", "Meeting", "Stakeholder interview", "Research / spike", "Design review"]);
  });

  describe("when the template is blank", () => {
    it("is only the title heading", () => {
      expect(content("blank", "Ideas")).toBe("# Ideas\n");
    });
  });

  describe("when the template is a meeting", () => {
    it("has the date and attendees, the title and the meeting headings", () => {
      expect(content("meeting", "Platform sync")).toBe("---\ndate: 2026-11-29\nattendees: []\n---\n\n# Platform sync\n\n## Agenda\n\n## Notes\n\n## Decisions\n\n## Actions\n");
    });
  });

  describe("when the template is an interview", () => {
    it("has the stakeholder and role properties", () => {
      expect(content("interview", "Finance")).toContain("stakeholder: \"\"\nrole: \"\"\n");
    });
  });

  describe("when the template is research", () => {
    it("has an options heading", () => {
      expect(content("research", "Spike")).toContain("## Options considered");
    });
  });

  describe("when the template is a review", () => {
    it("has the reviewers and subject properties", () => {
      expect(content("review", "Review")).toContain("reviewers: []\nsubject: \"\"\n");
    });
  });

  describe("when the template is unknown", () => {
    it("falls back to Blank", () => {
      expect(content("nope", "X")).toBe("# X\n");
    });
  });
});

describe("Sorting notes", () => {
  it("puts the newest first, then orders by title", () => {
    expect(sortNotes([note("notes/b.md", 1), note("notes/a.md", 1), note("notes/c.md", 5)]).map((n) => n.title)).toEqual(["c", "a", "b"]);
  });
});

describe("Searching notes", () => {
  const notes = () => [note("notes/Platform sync.md", 1), note("notes/Spike.md", 2)];

  it("filters by title, ignoring case", () => {
    expect(filterNotes(notes(), "SYNC").map((n) => n.title)).toEqual(["Platform sync"]);
  });

  it("keeps every note for a blank search", () => {
    expect(filterNotes(notes(), "  ")).toEqual(notes());
  });
});
