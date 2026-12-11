import { describe, expect, it } from "vitest";
import { StoreRegistry } from "../../src/storage/StoreRegistry";
import { makeApp, seedProject } from "../support/vault";

const registryFor = async (seed = true) => {
  const env = makeApp();
  if (seed) await seedProject(env.vault, "P");
  return new StoreRegistry(env.ports);
};

describe("Sharing a project's store", () => {
  describe("when the same root is acquired twice at once", () => {
    it("gives both the same store", async () => {
      const registry = await registryFor();
      const [a, b] = await Promise.all([registry.acquire("P"), registry.acquire("P/")]);
      expect(a).toBe(b);
    });

    it("keeps one store", async () => {
      const registry = await registryFor();
      await Promise.all([registry.acquire("P"), registry.acquire("P/")]);
      expect(registry.size()).toBe(1);
    });
  });

  describe("when only one of two holders releases it", () => {
    it("keeps the store", async () => {
      const registry = await registryFor();
      const [a] = await Promise.all([registry.acquire("P"), registry.acquire("P")]);
      registry.release(a);
      expect(registry.size()).toBe(1);
    });
  });

  describe("when the last holder releases it", () => {
    it("drops the store", async () => {
      const registry = await registryFor();
      const [a, b] = await Promise.all([registry.acquire("P"), registry.acquire("P")]);
      registry.release(a);
      registry.release(b);
      expect(registry.size()).toBe(0);
    });

    it("opens a new store the next time", async () => {
      const registry = await registryFor();
      const a = await registry.acquire("P");
      registry.release(a);
      expect(await registry.acquire("P")).not.toBe(a);
    });
  });

  describe("when the folder is not a project", () => {
    it("fails to open it, saying so", async () => {
      const registry = await registryFor(false);
      await expect(registry.acquire("Missing")).rejects.toThrow("This folder is not an Architect Companion project");
    });

    it("does not cache the failed open", async () => {
      const registry = await registryFor(false);
      await registry.acquire("Missing").catch(() => undefined);
      expect(registry.size()).toBe(0);
    });
  });

  describe("when a store is released more than once", () => {
    it("ignores the extra release", async () => {
      const registry = await registryFor();
      const store = await registry.acquire("P");
      registry.release(store);
      registry.release(store);
      expect(registry.size()).toBe(0);
    });
  });
});
