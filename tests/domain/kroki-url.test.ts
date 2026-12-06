import { describe, expect, it } from "vitest";
import { DEFAULT_KROKI_URL, normalizeKrokiUrl, withoutTrailingSlashes } from "../../src/domain/kroki-url";

describe("normalizeKrokiUrl", () => {
  it("defaults, strips the trailing slash and keeps a path", () => {
    expect(DEFAULT_KROKI_URL).toBe("https://kroki.io");
    expect(normalizeKrokiUrl("  ")).toBe("https://kroki.io");
    expect(normalizeKrokiUrl("https://kroki.example.com/")).toBe("https://kroki.example.com");
    expect(normalizeKrokiUrl("http://localhost:8000/kroki//")).toBe("http://localhost:8000/kroki");
  });

  it("rejects invalid URLs and other protocols with the app's messages", () => {
    expect(() => normalizeKrokiUrl("not a url")).toThrow("Enter a valid Kroki URL, such as https://kroki.io");
    expect(() => normalizeKrokiUrl("file:///etc/passwd")).toThrow("Kroki URL must start with http:// or https://");
    expect(() => normalizeKrokiUrl("javascript:alert(1)")).toThrow("Kroki URL must start with http:// or https://");
  });
});

describe("trailing slashes", () => {
  it("are removed in linear time, however many there are", () => {
    const start = performance.now();
    expect(normalizeKrokiUrl(`https://kroki.example.com/a${"/".repeat(300_000)}`)).toBe("https://kroki.example.com/a");
    expect(withoutTrailingSlashes("/".repeat(300_000))).toBe("");
    expect(withoutTrailingSlashes(`a${"/".repeat(100_000)}b`)).toBe(`a${"/".repeat(100_000)}b`);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
