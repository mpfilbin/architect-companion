import { describe, expect, it } from "vitest";
import { fence } from "../../src/domain/markdown";

describe("Choosing a code fence for some source", () => {
  describe("when the source has no backticks", () => {
    it("is three backticks", () => {
      expect(fence("graph TD")).toBe("```");
    });
  });

  describe("when the source has a run of three backticks", () => {
    it("is one backtick longer than that run", () => {
      expect(fence("a ``` b")).toBe("````");
    });
  });

  describe("when the source is a run of six backticks", () => {
    it("is seven backticks", () => {
      expect(fence("``````")).toBe("```````");
    });
  });

  describe("when the source has hundreds of thousands of short backtick runs", () => {
    it("is still three backticks", () => {
      expect(fence("`a".repeat(300_000))).toBe("```");
    });

    it("is one longer than a longer run that follows them", () => {
      expect(fence(`${"`a".repeat(300_000)}\`\`\`\`\`x`)).toBe("``````");
    });
  });
});
