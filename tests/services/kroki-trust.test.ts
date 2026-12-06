import { describe, expect, it } from "vitest";
import { KROKI_TRUST_KEY, isKrokiHostTrusted, trustKrokiHost, type LocalStore } from "../../src/services/kroki-trust";

function store(): LocalStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return { data, loadLocalStorage: (key) => data.get(key) ?? null, saveLocalStorage: (key, value) => void data.set(key, value) };
}

describe("the Kroki host this device confirmed", () => {
  it("is nothing until the user confirms one", () => {
    expect(isKrokiHostTrusted(store(), "https://kroki.io")).toBe(false);
  });

  it("is the one host last confirmed, kept in local storage under one key", () => {
    const app = store();
    trustKrokiHost(app, "https://kroki.io");
    expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(true);
    expect(isKrokiHostTrusted(app, "https://kroki.example.com")).toBe(false);
    trustKrokiHost(app, "https://kroki.example.com");
    expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(false);
    expect([...app.data.keys()]).toEqual([KROKI_TRUST_KEY]);
  });

  it("is not fooled by a stored value of another type", () => {
    const app = store();
    app.data.set(KROKI_TRUST_KEY, { url: "https://kroki.io" });
    expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(false);
  });
});
