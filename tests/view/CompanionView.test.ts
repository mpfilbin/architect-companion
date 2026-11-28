// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { WorkspaceLeaf } from "obsidian";
import { CompanionView, VIEW_TYPE_COMPANION } from "../../src/view/CompanionView";

describe("CompanionView", () => {
  it("identifies itself", () => {
    const view = new CompanionView(new WorkspaceLeaf() as never);
    expect(view.getViewType()).toBe(VIEW_TYPE_COMPANION);
    expect(view.getDisplayText()).toBe("Architect Companion");
  });

  it("mounts the Svelte app on open and removes it on close", async () => {
    const view = new CompanionView(new WorkspaceLeaf() as never);
    await view.onOpen();
    expect(view.contentEl.classList.contains("architect-companion-view")).toBe(true);
    expect(view.contentEl.querySelector("h2")?.textContent).toBe("Architect Companion");

    await view.onClose();
    expect(view.contentEl.querySelector("h2")).toBeNull();
  });
});
