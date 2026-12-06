import { describe, expect, it } from "vitest";
import { fence } from "../../src/domain/markdown";

describe("fence", () => {
  it("is one backtick longer than the longest run, at least three", () => {
    expect(fence("graph TD")).toBe("```");
    expect(fence("a ``` b")).toBe("````");
    expect(fence("``````")).toBe("```````");
  });

  it("copes with a source that has hundreds of thousands of backtick runs", () => {
    expect(fence("`a".repeat(300_000))).toBe("```");
    expect(fence(`${"`a".repeat(300_000)}\`\`\`\`\`x`)).toBe("``````");
  });
});
