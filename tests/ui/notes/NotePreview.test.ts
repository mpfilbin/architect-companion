// tests/ui/notes/NotePreview.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { markdownRenders, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import NotePreview from "../../../src/ui/notes/NotePreview.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(path: string, extra: Record<string, unknown> = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/notes/Kickoff.md", "# Kickoff\nHello\n");
  await env.vault.seed("Team/Weekly.md", "# Weekly\n");
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  await project.store.linkNote("Team/Weekly.md");
  const { notes } = await project.store.listNotes();
  const note = notes.find((n) => n.path === path)!;
  const onclosed = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), confirmLeave: async () => true };
  const target = render(NotePreview, { host, project, note, onclosed, ...extra });
  await vi.waitFor(() => expect(markdownRenders.length).toBeGreaterThan(0));
  return { ...env, project, target, onclosed };
}

describe("NotePreview", () => {
  it("renders the note with Obsidian's renderer and the note as source path", async () => {
    const { target } = await setup("P/notes/Kickoff.md");
    expect(markdownRenders.at(-1)).toEqual({ markdown: "# Kickoff\nHello\n", sourcePath: "P/notes/Kickoff.md" });
    expect(target.querySelector(".ac-note-body pre")?.textContent).toContain("Hello");
    expect(target.querySelector(".ac-note-delete")).not.toBeNull();
    expect(target.querySelector(".ac-note-unlink")).toBeNull();
  });

  it("re-renders when the note changes on disk", async () => {
    const { vault } = await setup("P/notes/Kickoff.md");
    await vault.modify(vault.getFileByPath("P/notes/Kickoff.md")!, "# Kickoff\nChanged\n");
    await vi.waitFor(() => expect(markdownRenders.at(-1)?.markdown).toContain("Changed"));
  });

  it("shows only the latest render when changes arrive while a render is in flight", async () => {
    const { target, vault } = await setup("P/notes/Kickoff.md");
    const file = vault.getFileByPath("P/notes/Kickoff.md")!;
    void vault.modify(file, "# Kickoff\nFirst\n");
    void vault.modify(file, "# Kickoff\nSecond\n");
    await vi.waitFor(() => expect(markdownRenders.at(-1)?.markdown).toContain("Second"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    const copies = target.querySelectorAll(".ac-note-body pre");
    expect(copies).toHaveLength(1);
    expect(copies[0].textContent).toContain("Second");
  });

  it("renders nothing after it is unmounted", async () => {
    const { vault } = await setup("P/notes/Kickoff.md");
    const before = markdownRenders.length;
    void vault.modify(vault.getFileByPath("P/notes/Kickoff.md")!, "# Kickoff\nLate\n");
    unmountAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(markdownRenders).toHaveLength(before);
  });

  it("toggles Include in report", async () => {
    const { target, vault } = await setup("P/notes/Kickoff.md");
    const toggle = target.querySelector<HTMLInputElement>(".ac-note-in-report input")!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(vault.text("P/notes/_index.md")).toContain("[[P/notes/Kickoff]]"));
  });

  it("resets Include in report when saving fails", async () => {
    const { target, project } = await setup("P/notes/Kickoff.md");
    vi.spyOn(project.store, "setInReport").mockRejectedValueOnce(new Error("notes/_index.md could not be read"));
    const toggle = target.querySelector<HTMLInputElement>(".ac-note-in-report input")!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(project.store.setInReport).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(toggle.checked).toBe(false);
  });

  it("offers Rename and Move for a project note when it can be given them, and calls them", async () => {
    const onrename = vi.fn();
    const onmove = vi.fn();
    const { target } = await setup("P/notes/Kickoff.md", { onrename, onmove });
    click(target.querySelector<HTMLButtonElement>(".ac-note-rename")!);
    click(target.querySelector<HTMLButtonElement>(".ac-note-move")!);
    expect(onrename).toHaveBeenCalledTimes(1);
    expect(onmove).toHaveBeenCalledTimes(1);
    const plain = await setup("P/notes/Kickoff.md");
    expect(plain.target.querySelector(".ac-note-rename")).toBeNull();
    expect(plain.target.querySelector(".ac-note-move")).toBeNull();
  });

  it("has neither Rename nor Move for a linked note, which belongs elsewhere in the vault", async () => {
    const { target } = await setup("Team/Weekly.md", { onrename: vi.fn(), onmove: vi.fn() });
    expect(target.querySelector(".ac-note-rename")).toBeNull();
    expect(target.querySelector(".ac-note-move")).toBeNull();
  });

  it("offers Unlink for a linked note, not Delete", async () => {
    const { target, vault, onclosed } = await setup("Team/Weekly.md");
    expect(target.querySelector(".ac-note-delete")).toBeNull();
    click(target.querySelector<HTMLButtonElement>(".ac-note-unlink")!);
    await vi.waitFor(() => expect(onclosed).toHaveBeenCalled());
    expect(vault.text("P/notes/_index.md")).not.toContain("Weekly");
    expect(vault.getFileByPath("Team/Weekly.md")).not.toBeNull();
  });

  it("opens the note in a new tab", async () => {
    const { target, workspace } = await setup("P/notes/Kickoff.md");
    click(target.querySelector<HTMLButtonElement>(".ac-note-open")!);
    await vi.waitFor(() => expect(workspace.leaves.at(-1)?.viewState).toEqual({ file: "P/notes/Kickoff.md" }));
  });
});
