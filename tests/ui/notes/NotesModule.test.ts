// tests/ui/notes/NotesModule.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { menus, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import NotesModule from "../../../src/ui/notes/NotesModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const INDEX = '---\nlinked:\n  - "[[Weekly]]"\n  - "[[Gone]]"\nreport:\n  - "[[Kickoff]]"\n---\n';

async function setup(item: string | null = null, tab: string | null = null, index = INDEX) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
  await env.vault.seed("P/notes/meetings/Sync.md", "# Sync\n");
  await env.vault.seed("Team/Weekly.md", "# Weekly\n");
  await env.vault.seed("P/notes/_index.md", index);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), confirmLeave: async () => true };
  const target = render(NotesModule, { host, project, item, tab, onroute });
  await vi.waitFor(() => expect(target.querySelector(".ac-note-row")).not.toBeNull());
  return { ...env, project, target, onroute };
}

describe("NotesModule", () => {
  const projectRows = (target: HTMLElement) => [...target.querySelectorAll<HTMLElement>(".ac-note-row")].filter((r) => !r.closest(".ac-notes-group"));
  const names = (rows: Element[]) => rows.map((r) => r.querySelector("strong")?.textContent);

  it("lists project notes in the file explorer, with folders and badges, and linked notes and missing entries in their own group", async () => {
    const { target } = await setup();
    const groups = [...target.querySelectorAll(".ac-notes-group")];
    expect(groups.map((g) => g.querySelector("h4")?.textContent)).toEqual(["Linked from the vault"]);
    expect(names([...groups[0].querySelectorAll(".ac-note-row")])).toEqual(["Weekly", "Gone"]);
    expect(groups[0].textContent).toContain("Missing");
    expect(target.querySelector(".ac-file-list.ac-explorer.ac-note-list")).not.toBeNull();
    expect(names(projectRows(target))).toEqual(["Sync", "Kickoff"]);
    const meetings = target.querySelector<HTMLElement>(".ac-folder[aria-label='meetings']")!;
    expect(names([...meetings.querySelectorAll(".ac-note-row")])).toEqual(["Sync"]);
    expect(projectRows(target)[1].textContent).toContain("In report");
    expect(projectRows(target)[0].textContent).not.toContain("In report");
    expect(projectRows(target)[0].querySelector("[data-icon]")?.getAttribute("data-icon")).toBe("file-text");
  });

  it("lists a report entry whose note was deleted as Missing, and removes it from the report", async () => {
    const index = '---\nlinked: []\nreport:\n  - "[[Kickoff]]"\n  - "[[Deleted]]"\n---\n';
    const { target, vault, onroute } = await setup("[[Deleted]]", null, index);
    const row = [...target.querySelectorAll(".ac-note-row")].find((r) => r.textContent?.includes("Deleted"))!;
    expect(row.textContent).toContain("Missing");
    await vi.waitFor(() => expect(target.querySelector(".ac-note-remove-missing")).not.toBeNull());
    click(target.querySelector<HTMLButtonElement>(".ac-note-remove-missing")!);
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null, null));
    expect(vault.text("P/notes/_index.md")).not.toContain("Deleted");
    expect(vault.text("P/notes/_index.md")).toContain("[[Kickoff]]");
  });

  it("filters by title", async () => {
    const { target } = await setup();
    const search = target.querySelector<HTMLInputElement>(".ac-notes-search")!;
    search.value = "kick";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(target.querySelectorAll(".ac-note-row")).toHaveLength(1));
  });

  it("routes to a note on click", async () => {
    const { target, onroute } = await setup();
    const row = [...target.querySelectorAll<HTMLButtonElement>(".ac-note-row")].find((r) => r.textContent?.includes("Weekly"))!;
    click(row);
    expect(onroute).toHaveBeenCalledWith("Team/Weekly.md", null);
  });

  it("creates a note from the New note dialog and opens it", async () => {
    const { target, onroute, vault } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-new-note")!);
    settingNamed("Name").texts[0].change("Platform sync");
    settingNamed("Template").dropdowns[0].change("meeting");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/Platform sync.md", null));
    expect(vault.text("P/notes/Platform sync.md")).toContain("## Agenda");
  });

  it("opens the New note dialog when routed with item \"\", and the link picker with tab \"link\"", async () => {
    const fresh = await setup("");
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New note"));
    expect(fresh.onroute).toHaveBeenCalledWith(null, null);
    resetObsidianStandIn();
    const link = await setup(null, "link");
    await vi.waitFor(() => expect(modals.at(-1)).toBeDefined());
    const picker = modals.at(-1) as unknown as { getItems(): { path: string }[]; choose(text: string): void };
    expect(picker.getItems().map((f) => f.path)).toEqual([]);
    expect(link.onroute).toHaveBeenCalledWith(null, null);
  });
});

describe("NotesModule folders, renaming and deleting", () => {
  const SYNC_INDEX = '---\nlinked: []\nreport:\n  - "[[P/notes/meetings/Sync]]"\n  - "[[Kickoff]]"\n---\n';
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
  const row = (target: HTMLElement, title: string) => projectRows(target).find((r) => r.textContent?.includes(title))!;
  const projectRows = (target: HTMLElement) => [...target.querySelectorAll<HTMLElement>(".ac-note-row")].filter((r) => !r.closest(".ac-notes-group"));
  const names = (rows: Element[]) => rows.map((r) => r.querySelector("strong")?.textContent);
  function choose(el: Element, entry: string): void {
    resetObsidianStandIn();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    flushSync();
    menus.at(-1)!.choose(entry);
    flushSync();
  }
  function drag(el: Element, type: string): void {
    el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
    flushSync();
  }

  it("makes a folder, then a note inside it from the folder's + button", async () => {
    const { target, vault, onroute } = await setup();
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New folder']")!);
    settingNamed("Name").texts[0].change("research");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(folder(target, "research")).not.toBeNull());
    expect(vault.getFolderByPath("P/notes/research")).not.toBeNull();
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New note in research']")!);
    expect(settingNamed("Folder").dropdowns[0].getValue()).toBe("research");
    settingNamed("Name").texts[0].change("Interview");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/research/Interview.md", null));
    expect(vault.text("P/notes/research/Interview.md")).toBeDefined();
  });

  it("renames a note from its right-click menu, and it stays in the report", async () => {
    const { target, vault, onroute } = await setup(null, null, SYNC_INDEX);
    choose(row(target, "Kickoff"), "Rename…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Rename note");
    expect(settingNamed("Name").texts[0].getValue()).toBe("Kickoff");
    settingNamed("Name").texts[0].change("Kickoff plan");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(vault.text("P/notes/Kickoff plan.md")).toBe("# Kickoff\n"));
    expect(vault.getFileByPath("P/notes/Kickoff.md")).toBeNull();
    await vi.waitFor(() => expect(row(target, "Kickoff plan")).toBeDefined());
    expect(row(target, "Kickoff plan").textContent).toContain("In report");
    expect(vault.text("P/notes/_index.md")).toContain("[[P/notes/Kickoff plan]]");
    expect(onroute).not.toHaveBeenCalled();
  });

  it("marks a name a note cannot have, and says why when it is taken", async () => {
    const { target, vault, project } = await setup();
    await vault.seed("P/notes/Taken.md", "x");
    await project.reload();
    await vi.waitFor(() => expect(row(target, "Taken")).toBeDefined());
    choose(row(target, "Kickoff"), "Rename…");
    const input = settingNamed("Name").texts[0];
    const red = () => (input.inputEl as HTMLInputElement).classList.contains("ac-invalid");
    for (const bad of [".hidden", "   ", "?*"]) {
      input.change(bad);
      expect(red(), bad).toBe(true);
    }
    input.change("Taken");
    expect(red()).toBe(false);
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(notices).toContain("A note named Taken.md already exists in that folder"));
    expect(modals.at(-1)!.isOpen).toBe(true);
    expect(vault.text("P/notes/Kickoff.md")).toBe("# Kickoff\n");
  });

  it("renames and moves the open note from its preview, without the right-click menu", async () => {
    const { target, vault, onroute } = await setup("P/notes/Kickoff.md");
    await vi.waitFor(() => expect(target.querySelector(".ac-note-preview")).not.toBeNull());
    click(target.querySelector<HTMLButtonElement>(".ac-note-rename")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Rename note");
    expect(settingNamed("Name").texts[0].getValue()).toBe("Kickoff");
    modals.at(-1)!.close();
    resetObsidianStandIn();
    click(target.querySelector<HTMLButtonElement>(".ac-note-move")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Move note");
    settingNamed("Move to").dropdowns[0].setValue("meetings");
    await settingNamed("Move").buttons[0].click();
    await vi.waitFor(() => expect(vault.text("P/notes/meetings/Kickoff.md")).toBe("# Kickoff\n"));
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/meetings/Kickoff.md", null));
  });

  it("follows the open note to its new path when it is renamed", async () => {
    const { target, onroute } = await setup("P/notes/Kickoff.md");
    await vi.waitFor(() => expect(target.querySelector(".ac-note-preview")).not.toBeNull());
    choose(row(target, "Kickoff"), "Rename…");
    settingNamed("Name").texts[0].change("Kickoff plan");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/Kickoff plan.md", null));
  });

  it("deletes a note after asking, and drops it from the report", async () => {
    const { target, vault } = await setup(null, null, SYNC_INDEX);
    choose(row(target, "Kickoff"), "Delete note…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this note?");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(vault.getFileByPath("P/notes/Kickoff.md")).toBeNull());
    await vi.waitFor(() => expect(projectRows(target).map((r) => r.textContent)).not.toContain("Kickoff"));
    expect(vault.text("P/notes/_index.md")).not.toContain("Kickoff");
    expect(vault.text("P/notes/_index.md")).toContain("[[P/notes/meetings/Sync]]");
  });

  it("closes the open note when it is deleted", async () => {
    const { target, onroute, vault } = await setup("P/notes/Kickoff.md");
    await vi.waitFor(() => expect(target.querySelector(".ac-note-preview")).not.toBeNull());
    choose(row(target, "Kickoff"), "Delete note…");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null, null));
    expect(vault.getFileByPath("P/notes/Kickoff.md")).toBeNull();
  });

  it("renames a folder, and the notes in it keep their place in the report and their open preview", async () => {
    const { target, vault, onroute } = await setup("P/notes/meetings/Sync.md", null, SYNC_INDEX);
    await vi.waitFor(() => expect(target.querySelector(".ac-note-preview")).not.toBeNull());
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='Rename meetings']")!);
    settingNamed("Name").texts[0].change("calls");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/calls/Sync.md", null));
    expect(vault.text("P/notes/calls/Sync.md")).toBe("# Sync\n");
    expect(vault.text("P/notes/_index.md")).toContain("[[P/notes/calls/Sync]]");
    expect(vault.text("P/notes/_index.md")).not.toContain("meetings");
  });

  it("deletes a folder with its notes after saying how many, and drops them from the report", async () => {
    const { target, vault, onroute } = await setup(null, null, SYNC_INDEX);
    choose(folder(target, "meetings")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Its 1 note, and any folders inside it, will be deleted too.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(folder(target, "meetings")).toBeNull());
    expect(vault.getFolderByPath("P/notes/meetings")).toBeNull();
    expect(vault.text("P/notes/Kickoff.md")).toBe("# Kickoff\n");
    expect(vault.text("P/notes/_index.md")).not.toContain("Sync");
    expect(vault.text("P/notes/_index.md")).toContain("[[Kickoff]]");
    expect(onroute).not.toHaveBeenCalled();
  });

  it("closes the open note when its folder is deleted", async () => {
    const { target, onroute } = await setup("P/notes/meetings/Sync.md");
    await vi.waitFor(() => expect(target.querySelector(".ac-note-preview")).not.toBeNull());
    choose(folder(target, "meetings")!.querySelector(".ac-folder-header")!, "Delete folder…");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null, null));
  });

  it("moves a note into a folder by dragging it, keeping it in the report", async () => {
    const { target, vault, onroute } = await setup(null, null, SYNC_INDEX);
    drag(row(target, "Kickoff"), "dragstart");
    drag(folder(target, "meetings")!, "drop");
    await vi.waitFor(() => expect(vault.text("P/notes/meetings/Kickoff.md")).toBe("# Kickoff\n"));
    expect(vault.getFileByPath("P/notes/Kickoff.md")).toBeNull();
    expect(vault.text("P/notes/_index.md")).toContain("[[P/notes/meetings/Kickoff]]");
    expect(onroute).not.toHaveBeenCalled();
  });

  it("offers only the report for the linked notes, not rename or delete", async () => {
    const { target } = await setup();
    const linked = target.querySelector<HTMLElement>(".ac-notes-group .ac-note-row")!;
    linked.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(menus).toHaveLength(1);
    expect(menus[0].items.map((item) => item.title)).toEqual(["Include in report"]);
  });

  it("puts a note in the report or takes it out from its menu, and marks the ones that are in", async () => {
    const { target, vault } = await setup();
    const marked = (title: string) => row(target, title).querySelector(".ac-item-icon")!.classList.contains("is-included");
    expect(marked("Kickoff")).toBe(true);
    expect(row(target, "Kickoff").querySelector(".ac-included-mark [data-icon='check']")).not.toBeNull();
    expect(marked("Sync")).toBe(false);
    expect(row(target, "Sync").querySelector(".ac-included-mark")).toBeNull();
    expect(target.querySelector(".ac-file-badge.ac-badge-blue")).toBeNull();
    choose(row(target, "Sync"), "Include in report");
    await vi.waitFor(() => expect(vault.text("P/notes/_index.md")).toContain("[[P/notes/meetings/Sync]]"));
    await vi.waitFor(() => expect(marked("Sync")).toBe(true));
    choose(row(target, "Kickoff"), "Remove from report");
    await vi.waitFor(() => expect(vault.text("P/notes/_index.md")).not.toContain("[[Kickoff]]"));
    await vi.waitFor(() => expect(marked("Kickoff")).toBe(false));
  });

  it("puts a linked note in the report from its menu, and marks it", async () => {
    const { target, vault } = await setup();
    const linked = () => target.querySelector<HTMLElement>(".ac-notes-group .ac-note-row")!;
    expect(linked().querySelector(".ac-included-mark")).toBeNull();
    choose(linked(), "Include in report");
    await vi.waitFor(() => expect(vault.text("P/notes/_index.md")).toMatch(/report:[\s\S]*Weekly/));
    await vi.waitFor(() => expect(linked().querySelector(".ac-included-mark")).not.toBeNull());
    choose(linked(), "Remove from report");
    await vi.waitFor(() => expect(linked().querySelector(".ac-included-mark")).toBeNull());
  });

  it("searches across folders, showing only the folders with a match, opened", async () => {
    const { target } = await setup();
    click(folder(target, "meetings")!.querySelector<HTMLButtonElement>(".ac-folder-toggle")!);
    expect(folder(target, "meetings")!.querySelector(".ac-note-row")).toBeNull();
    const search = target.querySelector<HTMLInputElement>(".ac-notes-search")!;
    search.value = "sync";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(names(projectRows(target))).toEqual(["Sync"]));
    expect(folder(target, "meetings")).not.toBeNull();
    search.value = "kick";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(names(projectRows(target))).toEqual(["Kickoff"]));
    expect(folder(target, "meetings")).toBeNull();
    search.value = "zzz";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(target.textContent).toContain("No notes match."));
  });

  it("has a Link existing note button in the header", async () => {
    const { target } = await setup();
    expect(target.querySelector(".ac-file-list-header .ac-link-note")?.getAttribute("aria-label")).toBe("Link existing note");
  });
});

describe("NotesModule folders that hold other files, and one called exports", () => {
  const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
  function choose(el: Element, entry: string): void {
    resetObsidianStandIn();
    el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 5, clientY: 6 }));
    flushSync();
    menus.at(-1)!.choose(entry);
    flushSync();
  }

  async function withExtras() {
    const env = await setup();
    await env.vault.seed("P/notes/Research/diagram.png", "x");
    await env.vault.seed("P/notes/Research/sketch.excalidraw.md", "x");
    await env.vault.seed("P/notes/Research/Deep/more.pdf", "x");
    await env.vault.seed("P/notes/exports/Plan.md", "# Plan\n");
    await env.project.reload();
    await vi.waitFor(() => expect(folder(env.target, "Research")).not.toBeNull());
    return env;
  }

  it("says how many other files go with a folder, instead of calling it empty", async () => {
    const { target, vault } = await withExtras();
    choose(folder(target, "Research")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Its 3 other files, and any folders inside it, will be deleted too.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(folder(target, "Research")).toBeNull());
    expect(vault.text("P/notes/Research/diagram.png")).toBeUndefined();
  });

  it("counts notes and other files together", async () => {
    const { target, vault, project } = await setup();
    await vault.seed("P/notes/meetings/note.pdf", "x");
    await vault.seed("P/notes/meetings/more.png", "x");
    await vault.seed("P/notes/meetings/Deep/Other.md", "# Other\n");
    await project.reload();
    await vi.waitFor(() => expect([...target.querySelectorAll(".ac-note-row")].some((r) => r.textContent?.includes("Other"))).toBe(true));
    choose(folder(target, "meetings")!.querySelector(".ac-folder-header")!, "Delete folder…");
    expect(modals.at(-1)!.contentEl.textContent).toContain("Its 2 notes and 2 other files, and any folders inside it, will be deleted too.");
  });

  it("lists a folder called exports and lets it be renamed, filled and deleted like any other", async () => {
    const { target, vault, onroute } = await withExtras();
    expect(folder(target, "exports")).not.toBeNull();
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New note in exports']")!);
    expect(settingNamed("Folder").dropdowns[0].getValue()).toBe("exports");
    settingNamed("Name").texts[0].change("Second");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/exports/Second.md", null));
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='Rename exports']")!);
    settingNamed("Name").texts[0].change("shared");
    await settingNamed("Rename").buttons[0].click();
    await vi.waitFor(() => expect(folder(target, "shared")).not.toBeNull());
    expect(vault.text("P/notes/shared/Plan.md")).toBe("# Plan\n");
  });

  it("lets a new Notes folder be called exports", async () => {
    const { target, vault } = await setup();
    resetObsidianStandIn();
    click(target.querySelector("[aria-label='New folder']")!);
    const input = settingNamed("Name").texts[0];
    input.change("exports");
    expect((input.inputEl as HTMLInputElement).classList.contains("ac-invalid")).toBe(false);
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(vault.getFolderByPath("P/notes/exports")).not.toBeNull());
  });
});
