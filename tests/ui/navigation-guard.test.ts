import { describe, expect, it, vi } from "vitest";
import { NavigationGuard } from "../../src/ui/navigation-guard";

describe("Guarding navigation", () => {
  describe("when nothing is unsaved", () => {
    const guarded = () => {
      const guard = new NavigationGuard();
      const ask = vi.fn(async () => false);
      guard.register(() => false);
      return { guard, ask };
    };

    it("proceeds", async () => {
      const { guard, ask } = guarded();
      expect(await guard.confirm(ask)).toBe(true);
    });

    it("does not ask", async () => {
      const { guard, ask } = guarded();
      await guard.confirm(ask);
      expect(ask).not.toHaveBeenCalled();
    });
  });

  describe("when any registered check reports unsaved changes", () => {
    const guarded = () => {
      const guard = new NavigationGuard();
      guard.register(() => false);
      guard.register(() => true);
      return guard;
    };

    it("stays when the user declines to discard", async () => {
      expect(await guarded().confirm(async () => false)).toBe(false);
    });

    it("proceeds when the user agrees to discard", async () => {
      expect(await guarded().confirm(async () => true)).toBe(true);
    });
  });

  describe("when a check is unregistered", () => {
    it("is forgotten", () => {
      const guard = new NavigationGuard();
      const unregister = guard.register(() => true);
      unregister();
      expect(guard.hasUnsavedChanges()).toBe(false);
    });
  });
});
