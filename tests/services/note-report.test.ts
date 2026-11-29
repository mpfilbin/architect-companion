import { describe, expect, it } from "vitest";
import { noteToBlocks } from "../../src/domain/note-markdown";
import { placeholderFor, plainNoteBlocks } from "../../src/services/note-report";

describe("plainNoteBlocks", () => {
  it("keeps text blocks, shows diagrams as code, and embeds as placeholders", () => {
    expect(plainNoteBlocks(noteToBlocks("# H\n\n- a\n\n```mermaid\nflowchart LR\n```\n\n![[pic.png]]\n"))).toEqual([
      { kind: "h4", text: "H" },
      { kind: "list", items: ["a"], ordered: false },
      { kind: "code", lang: "mermaid", text: "flowchart LR" },
      { kind: "picture", alt: "pic.png", url: null, placeholder: placeholderFor("pic.png") },
    ]);
    expect(placeholderFor("pic.png")).toBe("Embedded: pic.png (not included)");
  });
});
