import { describe, expect, it } from "vitest";
import { base64Utf8 } from "../../src/domain/encoding";

describe("base64Utf8", () => {
  it("encodes UTF-8 text, including large input", () => {
    expect(base64Utf8("hé")).toBe(Buffer.from("hé", "utf8").toString("base64"));
    const big = "x".repeat(100_000) + "✓";
    expect(base64Utf8(big)).toBe(Buffer.from(big, "utf8").toString("base64"));
  });
});
