import { describe, expect, it } from "vitest";
import { KROKI_TRUST_KEY, isKrokiHostTrusted, trustKrokiHost, type LocalStore } from "../../../src/infrastructure/obsidian/kroki-trust";

function store(): LocalStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return { data, loadLocalStorage: (key) => data.get(key) ?? null, saveLocalStorage: (key, value) => void data.set(key, value) };
}

describe("Trusting the Kroki host this device confirmed", () => {
  describe("when the user has confirmed none", () => {
    it("trusts nothing", () => {
      expect(isKrokiHostTrusted(store(), "https://kroki.io")).toBe(false);
    });
  });

  describe("when the user has confirmed a host", () => {
    const confirmed = () => {
      const app = store();
      trustKrokiHost(app, "https://kroki.io");
      return app;
    };

    it("trusts that host", () => {
      expect(isKrokiHostTrusted(confirmed(), "https://kroki.io")).toBe(true);
    });

    it("does not trust another host", () => {
      expect(isKrokiHostTrusted(confirmed(), "https://kroki.example.com")).toBe(false);
    });
  });

  describe("when the user confirms a second host", () => {
    const confirmedTwice = () => {
      const app = store();
      trustKrokiHost(app, "https://kroki.io");
      trustKrokiHost(app, "https://kroki.example.com");
      return app;
    };

    it("trusts only the last one", () => {
      expect(isKrokiHostTrusted(confirmedTwice(), "https://kroki.io")).toBe(false);
    });

    it("keeps one key in local storage", () => {
      expect([...confirmedTwice().data.keys()]).toEqual([KROKI_TRUST_KEY]);
    });
  });

  describe("when the stored value is of another type", () => {
    it("trusts nothing", () => {
      const app = store();
      app.data.set(KROKI_TRUST_KEY, { url: "https://kroki.io" });
      expect(isKrokiHostTrusted(app, "https://kroki.io")).toBe(false);
    });
  });
});
