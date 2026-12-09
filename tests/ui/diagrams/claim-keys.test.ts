// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { App, type Scope } from "obsidian";
import { obsidianKeys } from "../../../src/ui/diagrams/claim-keys";

describe("obsidianKeys", () => {
  it("pushes a scope under the app's that handles the keys first, and pops it when they are given back", () => {
    const app = new App();
    const find = vi.fn();
    const release = obsidianKeys(app as never)([{ modifiers: ["Mod"], key: "f", run: find }]);
    const keymap = (app as unknown as { keymap: { scopes: Scope[] } }).keymap;
    expect(keymap.scopes).toHaveLength(1);
    const scope = keymap.scopes[0] as Scope & { parent?: Scope; press(key: string, event: KeyboardEvent, modifiers?: string[]): unknown };
    expect(scope.parent).toBe((app as unknown as { scope: Scope }).scope);
    // False: Obsidian then prevents the default and runs no hotkey of its own for it.
    expect(scope.press("f", new KeyboardEvent("keydown", { key: "f" }), ["Mod"])).toBe(false);
    expect(find).toHaveBeenCalledTimes(1);
    expect(scope.press("g", new KeyboardEvent("keydown", { key: "g" }), ["Mod"])).toBeUndefined();
    release();
    expect(keymap.scopes).toHaveLength(0);
  });
});
