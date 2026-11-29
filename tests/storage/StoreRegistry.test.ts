import { describe, expect, it } from "vitest";
import { StoreRegistry } from "../../src/storage/StoreRegistry";
import { makeApp, seedProject } from "../support/vault";

describe("StoreRegistry", () => {
  it("shares one store per root and drops it after the last release", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const registry = new StoreRegistry(env.app);
    const [a, b] = await Promise.all([registry.acquire("P"), registry.acquire("P/")]);
    expect(a).toBe(b);
    expect(registry.size()).toBe(1);
    registry.release(a);
    expect(registry.size()).toBe(1);
    registry.release(b);
    expect(registry.size()).toBe(0);
    const c = await registry.acquire("P");
    expect(c).not.toBe(a);
  });

  it("does not cache a failed open", async () => {
    const env = makeApp();
    const registry = new StoreRegistry(env.app);
    await expect(registry.acquire("Missing")).rejects.toThrow("This folder is not an Architect Companion project");
    expect(registry.size()).toBe(0);
  });

  it("ignores releases of unknown stores", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const registry = new StoreRegistry(env.app);
    const store = await registry.acquire("P");
    registry.release(store);
    registry.release(store);
    expect(registry.size()).toBe(0);
  });
});
