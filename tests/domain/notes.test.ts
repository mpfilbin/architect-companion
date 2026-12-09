import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import {
  NOTE_TEMPLATES, filterNotes, linkpathOf, noteContent, noteFileName, parseNotesIndex, sortNotes, splitFrontmatter, wikilink,
  type NoteInfo,
} from "../../src/domain/notes";

const note = (path: string, updatedAt: number, source: NoteInfo["source"] = "project"): NoteInfo => ({
  path, title: path.split("/").pop()!.replace(/\.md$/, ""), folder: "", updatedAt, source, inReport: false,
});

describe("notes index", () => {
  it("splits frontmatter from the body", () => {
    expect(splitFrontmatter("---\na: 1\n---\nBody\n")).toEqual({ yaml: "a: 1", body: "Body\n" });
    expect(splitFrontmatter("No frontmatter")).toEqual({ yaml: null, body: "No frontmatter" });
    expect(splitFrontmatter("---\n---\nBody\n")).toEqual({ yaml: "", body: "Body\n" });
    expect(splitFrontmatter("---\r\na: 1\r\n---\r\n")).toEqual({ yaml: "a: 1", body: "" });
  });

  it("parses linked and report lists, ignoring junk and duplicates", () => {
    expect(parseNotesIndex({ linked: ["[[A]]", "[[A|alias]]", 3, "plain", "[[B#Heading]]"], report: "[[C]]" })).toEqual({
      linked: ["[[A]]", "[[B#Heading]]"],
      // A single wikilink written as a scalar is read as a one-entry list.
      report: ["[[C]]"],
    });
    expect(parseNotesIndex(null)).toEqual({ linked: [], report: [] });
  });

  it("extracts link paths and builds wikilinks", () => {
    expect(linkpathOf("[[Team/Sync|Weekly]]")).toBe("Team/Sync");
    expect(linkpathOf(" [[Spike#Findings]] ")).toBe("Spike");
    expect(linkpathOf("Spike")).toBe("");
    expect(wikilink("Team/Sync")).toBe("[[Team/Sync]]");
  });
});

describe("note file names", () => {
  it("keeps readable titles, strips illegal characters, and suffixes clashes", () => {
    expect(noteFileName("  Platform sync: Q4  ", () => false)).toBe("Platform sync Q4.md");
    expect(noteFileName("x".repeat(300), () => false)).toBe(`${"x".repeat(100)}.md`);
    expect(() => noteFileName("CON", () => false)).toThrow("reserved file name on Windows");
    expect(() => noteFileName("nul", () => false)).toThrow("reserved");
    expect(noteFileName("Console", () => false)).toBe("Console.md");
    // One extension: a typed .md is that extension, and a .excalidraw name would be a drawing the list leaves out.
    expect(noteFileName("Notes.md", () => false)).toBe("Notes.md");
    expect(noteFileName("Notes.MD", () => false)).toBe("Notes.md");
    expect(() => noteFileName("Design.excalidraw", () => false)).toThrow("drawing, not a note");
    expect(() => noteFileName("Design.excalidraw.md", () => false)).toThrow("drawing, not a note");
    expect(noteFileName('a/b\\c*d?e"f<g>h|i#j^k[l]m', () => false)).toBe("abcdefghijklm.md");
    const taken = new Set(["Sync.md", "Sync 2.md"]);
    expect(noteFileName("Sync", (name) => taken.has(name))).toBe("Sync 3.md");
  });

  it("rejects empty names and names starting with a dot", () => {
    expect(() => noteFileName("  ", () => false)).toThrow("Note name is required");
    expect(() => noteFileName("/:*", () => false)).toThrow("Note name is required");
    expect(() => noteFileName(".hidden", () => false)).toThrow("Note name can't start with a dot");
  });
});

describe("templates", () => {
  it("offers the five templates in order", () => {
    expect(NOTE_TEMPLATES.map((t) => t.label)).toEqual(["Blank", "Meeting", "Stakeholder interview", "Research / spike", "Design review"]);
  });

  it("writes a title heading, the template's properties and headings", () => {
    expect(noteContent("blank", "Ideas", "2026-11-29", stringify)).toBe("# Ideas\n");
    const meeting = noteContent("meeting", "Platform sync", "2026-11-29", stringify);
    expect(meeting).toBe("---\ndate: 2026-11-29\nattendees: []\n---\n\n# Platform sync\n\n## Agenda\n\n## Notes\n\n## Decisions\n\n## Actions\n");
    expect(noteContent("interview", "Finance", "2026-11-29", stringify)).toContain("stakeholder: \"\"\nrole: \"\"\n");
    expect(noteContent("research", "Spike", "2026-11-29", stringify)).toContain("## Options considered");
    expect(noteContent("review", "Review", "2026-11-29", stringify)).toContain("reviewers: []\nsubject: \"\"\n");
  });

  it("falls back to Blank for an unknown template", () => {
    expect(noteContent("nope", "X", "2026-11-29", stringify)).toBe("# X\n");
  });
});

describe("sorting and search", () => {
  it("sorts newest first, then by title", () => {
    expect(sortNotes([note("notes/b.md", 1), note("notes/a.md", 1), note("notes/c.md", 5)]).map((n) => n.title)).toEqual(["c", "a", "b"]);
  });

  it("filters by title, case-insensitively", () => {
    const notes = [note("notes/Platform sync.md", 1), note("notes/Spike.md", 2)];
    expect(filterNotes(notes, "SYNC").map((n) => n.title)).toEqual(["Platform sync"]);
    expect(filterNotes(notes, "  ")).toEqual(notes);
  });
});
