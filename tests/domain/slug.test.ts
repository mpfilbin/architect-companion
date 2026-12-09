import { describe, expect, it } from "vitest";
import { renamedFileName, slugify } from "../../src/domain/slug";

describe("Turning a title into a slug", () => {
  describe("when the title has capitals, spaces and punctuation", () => {
    it("lowercases it and joins the words with dashes", () => {
      expect(slugify("Use a Modular Monolith!")).toBe("use-a-modular-monolith");
    });
  });

  describe("when the title has nothing a slug can keep", () => {
    it("falls back to untitled", () => {
      expect(slugify("!!!")).toBe("untitled");
    });
  });

  describe("when the title has accented letters", () => {
    it.each([
      ["Café", "cafe"],
      ["Zahlungsüberwachung", "zahlungsuberwachung"],
      ["Señor Niño", "senor-nino"],
    ])("removes the accents from %s instead of dropping the letter", (title, slug) => {
      expect(slugify(title)).toBe(slug);
    });
  });

  describe("when the length cap falls just after a dash", () => {
    it("does not end in a dash", () => {
      expect(slugify(`${"a".repeat(59)} word`)).toBe("a".repeat(59));
    });
  });

  describe("when the title is a Windows device name, which cannot be a file or folder name there", () => {
    it.each(["CON", "nul", "Aux", "COM1", "lpt9", "prn"])("adds a suffix to %s", (name) => {
      expect(slugify(name)).toBe(`${name.toLowerCase()}-1`);
    });
  });

  describe("when the title only starts with or contains a device name", () => {
    it.each([
      ["Console", "console"],
      ["con tent", "con-tent"],
    ])("leaves %s as it is", (title, slug) => {
      expect(slugify(title)).toBe(slug);
    });
  });

  describe("when the title is longer than the cap", () => {
    it("caps the slug at 60 characters", () => {
      expect(slugify("a".repeat(80))).toHaveLength(60);
    });
  });
});

describe("Naming a file after a renamed item", () => {
  describe("when the title is a real name", () => {
    it("is the title's slug with the extension", () => {
      expect(renamedFileName("  Payment Flow ", ".puml", "diagram")).toBe("payment-flow.puml");
    });
  });

  describe("when the title has no characters a slug can keep", () => {
    it("is untitled with the extension", () => {
      expect(renamedFileName("???", ".tldr", "sketch")).toBe("untitled.tldr");
    });
  });

  describe("when the title is blank", () => {
    it("refuses, naming a diagram as what it is for", () => {
      expect(() => renamedFileName("   ", ".mmd", "diagram")).toThrow("Diagram name is required");
    });

    it("refuses, naming a sketch as what it is for", () => {
      expect(() => renamedFileName("", ".tldr", "sketch")).toThrow("Sketch name is required");
    });
  });
});
