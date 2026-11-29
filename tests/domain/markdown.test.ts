import { describe, expect, it } from "vitest";
import { fence } from "../../src/domain/markdown";

describe("fence", () => {
  it("is one backtick longer than the longest run, at least three", () => {
    expect(fence("graph TD")).toBe("```");
    expect(fence("a ``` b")).toBe("````");
    expect(fence("``````")).toBe("```````");
  });
});
