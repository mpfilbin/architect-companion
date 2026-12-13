// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { App, type Scope } from "obsidian";
import { obsidianKeys } from "../../../src/infrastructure/obsidian/claim-keys";

type PressableScope = Scope & { parent?: Scope; press(key: string, event: KeyboardEvent, modifiers?: string[]): unknown };

function claimed() {
  const app = new App();
  const find = vi.fn();
  const release = obsidianKeys(app as never)([{ modifiers: ["Mod"], key: "f", run: find }]);
  const keymap = (app as unknown as { keymap: { scopes: Scope[] } }).keymap;
  return { app, find, release, keymap, scope: keymap.scopes[0] as PressableScope };
}
const press = (scope: PressableScope, key: string) => scope.press(key, new KeyboardEvent("keydown", { key }), ["Mod"]);

describe("Claiming keys from Obsidian", () => {
  describe("when keys are claimed", () => {
    it("pushes one scope", () => {
      expect(claimed().keymap.scopes).toHaveLength(1);
    });

    it("puts it under the app's scope", () => {
      const { app, scope } = claimed();
      expect(scope.parent).toBe((app as unknown as { scope: Scope }).scope);
    });

    it("handles a claimed key first, returning false so Obsidian prevents the default and runs no hotkey of its own", () => {
      expect(press(claimed().scope, "f")).toBe(false);
    });

    it("runs the handler for a claimed key", () => {
      const { scope, find } = claimed();
      press(scope, "f");
      expect(find).toHaveBeenCalledTimes(1);
    });

    it("leaves a key it did not claim to Obsidian", () => {
      expect(press(claimed().scope, "g")).toBeUndefined();
    });
  });

  describe("when the keys are given back", () => {
    it("pops the scope", () => {
      const { release, keymap } = claimed();
      release();
      expect(keymap.scopes).toHaveLength(0);
    });
  });
});
