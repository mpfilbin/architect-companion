import { describe, expect, it } from "vitest";
import { base64Bytes, base64Utf8, overBytes } from "../../src/domain/encoding";

describe("Encoding text as base64", () => {
  describe("when the text is short", () => {
    it("encodes it as UTF-8", () => {
      expect(base64Utf8("hé")).toBe(Buffer.from("hé", "utf8").toString("base64"));
    });
  });

  describe("when the text is large", () => {
    it("encodes it as UTF-8", () => {
      const big = "x".repeat(100_000) + "✓";
      expect(base64Utf8(big)).toBe(Buffer.from(big, "utf8").toString("base64"));
    });
  });
});

describe("Encoding binary data as base64", () => {
  describe("when the data is a few bytes", () => {
    it("encodes them", () => {
      expect(base64Bytes(new Uint8Array([137, 80, 78, 71]).buffer)).toBe("iVBORw==");
    });
  });

  describe("when the data is large", () => {
    it("encodes all of it", () => {
      const bytes = new Uint8Array(70000).fill(65);
      expect(base64Bytes(bytes.buffer)).toBe(Buffer.from(bytes).toString("base64"));
    });
  });
});

describe("Checking text against a size limit in bytes", () => {
  describe("when the text is ASCII", () => {
    it("is within a limit equal to its length", () => {
      expect(overBytes("a".repeat(10), 10)).toBe(false);
    });

    it("is over a limit one below its length", () => {
      expect(overBytes("a".repeat(11), 10)).toBe(true);
    });
  });

  describe("when the text has multi-byte characters", () => {
    it("counts bytes, not characters, so 5 characters of 2 bytes fit in 10", () => {
      expect(overBytes("é".repeat(5), 10)).toBe(false);
    });

    it("is over when 6 characters of 2 bytes make 12 bytes", () => {
      expect(overBytes("é".repeat(6), 10)).toBe(true);
    });

    it("is over when 4 characters of 3 bytes make 12 bytes", () => {
      expect(overBytes("€".repeat(4), 10)).toBe(true);
    });
  });

  describe("when the text is empty and the limit is zero", () => {
    it("is within the limit", () => {
      expect(overBytes("", 0)).toBe(false);
    });
  });
});
