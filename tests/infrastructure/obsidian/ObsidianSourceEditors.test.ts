// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { ObsidianSourceEditors } from "../../../src/infrastructure/obsidian/ObsidianSourceEditors";
import { makeApp } from "../../support/vault";

function create() {
  const env = makeApp();
  const pushScope = vi.fn();
  const popScope = vi.fn();
  (env.app as unknown as { keymap: object; scope: object }).keymap = { pushScope, popScope };
  (env.app as unknown as { scope: object }).scope = {};
  const parent = document.body.appendChild(document.createElement("div"));
  const onchange = vi.fn();
  const editor = new ObsidianSourceEditors(env.app).create(parent, { text: "graph TD", type: "mermaid", onchange });
  onTestFinished(() => {
    editor.destroy();
    parent.remove();
  });
  return { parent, editor, pushScope, popScope };
}

describe("The Obsidian source editors", () => {
  it("mounts an editor holding the text", () => {
    expect(create().parent.querySelector(".cm-content")?.textContent).toContain("graph TD");
  });

  it("claims keys from Obsidian's hotkeys while the editor has focus", () => {
    const { parent, pushScope } = create();
    parent.querySelector<HTMLElement>(".cm-content")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(pushScope).toHaveBeenCalled();
  });

  it("gives them back when the editor is destroyed", () => {
    const { parent, editor, popScope } = create();
    parent.querySelector<HTMLElement>(".cm-content")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    editor.destroy();
    expect(popScope).toHaveBeenCalled();
  });
});
