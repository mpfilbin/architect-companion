import { describe, expect, it, vi } from "vitest";
import { NavigationGuard } from "../../src/ui/navigation-guard";

describe("NavigationGuard", () => {
  it("proceeds without asking when nothing is unsaved", async () => {
    const guard = new NavigationGuard();
    const ask = vi.fn(async () => false);
    guard.register(() => false);
    expect(await guard.confirm(ask)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks when any registered check reports unsaved changes", async () => {
    const guard = new NavigationGuard();
    guard.register(() => false);
    guard.register(() => true);
    expect(await guard.confirm(async () => false)).toBe(false);
    expect(await guard.confirm(async () => true)).toBe(true);
  });

  it("forgets a check once unregistered", async () => {
    const guard = new NavigationGuard();
    const unregister = guard.register(() => true);
    unregister();
    expect(guard.hasUnsavedChanges()).toBe(false);
  });
});
