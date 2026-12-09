import { describe, expect, it } from "vitest";
import { DEFAULT_KROKI_URL, normalizeKrokiUrl, withoutTrailingSlashes } from "../../src/domain/kroki-url";

describe("Normalizing a Kroki URL", () => {
  it("has a default of https://kroki.io", () => {
    expect(DEFAULT_KROKI_URL).toBe("https://kroki.io");
  });

  describe("when the URL is blank", () => {
    it("returns the default", () => {
      expect(normalizeKrokiUrl("  ")).toBe("https://kroki.io");
    });
  });

  describe("when the URL ends in a slash", () => {
    it("strips it", () => {
      expect(normalizeKrokiUrl("https://kroki.example.com/")).toBe("https://kroki.example.com");
    });
  });

  describe("when the URL has a path and several trailing slashes", () => {
    it("keeps the path and strips the slashes", () => {
      expect(normalizeKrokiUrl("http://localhost:8000/kroki//")).toBe("http://localhost:8000/kroki");
    });
  });

  describe("when the text is not a URL", () => {
    it("rejects it asking for a valid Kroki URL", () => {
      expect(() => normalizeKrokiUrl("not a url")).toThrow("Enter a valid Kroki URL, such as https://kroki.io");
    });
  });

  describe("when the URL has another protocol", () => {
    it.each(["file:///etc/passwd", "javascript:alert(1)"])("rejects %s, asking for http:// or https://", (url) => {
      expect(() => normalizeKrokiUrl(url)).toThrow("Kroki URL must start with http:// or https://");
    });
  });
});

describe("Removing trailing slashes", () => {
  describe("when there are hundreds of thousands of them", () => {
    it("removes them from a URL in linear time", () => {
      const url = `https://kroki.example.com/a${"/".repeat(300_000)}`;
      const start = performance.now();
      normalizeKrokiUrl(url);
      expect(performance.now() - start).toBeLessThan(2000);
    });

    it("removes them all from a string of only slashes", () => {
      expect(withoutTrailingSlashes("/".repeat(300_000))).toBe("");
    });

    it("leaves slashes that are not at the end", () => {
      expect(withoutTrailingSlashes(`a${"/".repeat(100_000)}b`)).toBe(`a${"/".repeat(100_000)}b`);
    });
  });
});
