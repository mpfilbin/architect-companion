import { describe, expect, it } from "vitest";
import { base64Bytes, base64Utf8, overBytes } from "../../src/domain/encoding";

describe("base64Utf8", () => {
  it("encodes UTF-8 text, including large input", () => {
    expect(base64Utf8("hé")).toBe(Buffer.from("hé", "utf8").toString("base64"));
    const big = "x".repeat(100_000) + "✓";
    expect(base64Utf8(big)).toBe(Buffer.from(big, "utf8").toString("base64"));
  });
});

describe("base64Bytes", () => {
  it("encodes binary data", () => {
    expect(base64Bytes(new Uint8Array([137, 80, 78, 71]).buffer)).toBe("iVBORw==");
    expect(base64Bytes(new Uint8Array(70000).fill(65).buffer)).toBe(Buffer.from(new Uint8Array(70000).fill(65)).toString("base64"));
  });
});

describe("overBytes", () => {
  it("measures UTF-8 bytes, not characters", () => {
    expect(overBytes("a".repeat(10), 10)).toBe(false);
    expect(overBytes("a".repeat(11), 10)).toBe(true);
    expect(overBytes("é".repeat(5), 10)).toBe(false); // 5 characters, 10 bytes
    expect(overBytes("é".repeat(6), 10)).toBe(true); // 6 characters, 12 bytes
    expect(overBytes("€".repeat(4), 10)).toBe(true); // 4 characters, 12 bytes
    expect(overBytes("", 0)).toBe(false);
  });
});
