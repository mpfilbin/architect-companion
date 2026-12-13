// tests/ui/notes/NotesModule.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { menus, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import NotesModule from "../../../src/ui/notes/NotesModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { realUiPorts } from "../../support/real-ui-ports";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const INDEX = '---\nlinked:\n  - "[[Weekly]]"\n  - "[[Gone]]"\nreport:\n  - "[[Kickoff]]"\n---\n';
const SYNC_INDEX = '---\nlinked: []\nreport:\n  - "[[P/notes/meetings/Sync]]"\n  - "[[Kickoff]]"\n---\n';
const INDEX_FILE = "P/notes/_index.md";

async function setup(item: string | null = null, tab: string | null = null, index = INDEX) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
  await env.vault.seed("P/notes/meetings/Sync.md", "# Sync\n");
  await env.vault.seed("Team/Weekly.md", "# Weekly\n");
  await env.vault.seed(INDEX_FILE, index);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), confirmLeave: async () => true };
  const target = render(NotesModule, { host, project, item, tab, onroute }, realUiPorts(env));
  await vi.waitFor(() => expect(target.querySelector(".ac-note-row")).not.toBeNull());
  return { ...env, project, target, onroute };
}

const projectRows = (target: HTMLElement) => [...target.querySelectorAll<HTMLElement>(".ac-note-row")].filter((r) => !r.closest(".ac-notes-group"));
const names = (rows: Element[]) => rows.map((r) => r.querySelector("strong")?.textContent);
const row = (target: HTMLElement, title: string) => projectRows(target).find((r) => r.textContent?.includes(title))!;
const folder = (target: HTMLElement, name: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${name}']`);
const previewShown = (target: HTMLElement) => vi.waitFor(() => expect(target.querySelector(".ac-note-preview")).not.toBeNull());

/** Right-clicks `el` and picks `entry` from the menu that opens. */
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
function typeSearch(target: HTMLElement, value: string): void {
  const search = target.querySelector<HTMLInputElement>(".ac-notes-search")!;
  search.value = value;
  search.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("The notes module", () => {
  describe("the list", () => {
    it("is a file explorer", async () => {
      expect((await setup()).target.querySelector(".ac-file-list.ac-explorer.ac-note-list")).not.toBeNull();
    });

    it("lists project notes, folders' notes first", async () => {
      expect(names(projectRows((await setup()).target))).toEqual(["Sync", "Kickoff"]);
    });

    it("nests a note in its folder", async () => {
      const { target } = await setup();
      expect(names([...folder(target, "meetings")!.querySelectorAll(".ac-note-row")])).toEqual(["Sync"]);
    });

    it("gives a note a file icon", async () => {
      expect(projectRows((await setup()).target)[0].querySelector("[data-icon]")?.getAttribute("data-icon")).toBe("file-text");
    });

    it("badges a note that is in the report", async () => {
      expect(projectRows((await setup()).target)[1].textContent).toContain("In report");
    });

    it("does not badge one that is not", async () => {
      expect(projectRows((await setup()).target)[0].textContent).not.toContain("In report");
    });

    describe("the linked group", () => {
      const group = async () => (await setup()).target.querySelector(".ac-notes-group")!;

      it("is headed Linked from the vault", async () => {
        expect((await group()).querySelector("h4")?.textContent).toBe("Linked from the vault");
      });

      it("holds the linked notes, and missing entries", async () => {
        expect(names([...(await group()).querySelectorAll(".ac-note-row")])).toEqual(["Weekly", "Gone"]);
      });

      it("says which are missing", async () => {
        expect((await group()).textContent).toContain("Missing");
      });
    });

    it("has a Link existing note button in the header", async () => {
      expect((await setup()).target.querySelector(".ac-file-list-header .ac-link-note")?.getAttribute("aria-label")).toBe("Link existing note");
    });
  });

  describe("when a report entry's note was deleted", () => {
    const index = '---\nlinked: []\nreport:\n  - "[[Kickoff]]"\n  - "[[Deleted]]"\n---\n';
    const opened = () => setup("[[Deleted]]", null, index);

    it("lists it as Missing", async () => {
      const { target } = await opened();
      expect([...target.querySelectorAll(".ac-note-row")].find((r) => r.textContent?.includes("Deleted"))!.textContent).toContain("Missing");
    });

    describe("and it is removed from the report", () => {
      const removed = async () => {
        const world = await opened();
        await vi.waitFor(() => expect(world.target.querySelector(".ac-note-remove-missing")).not.toBeNull());
        click(world.target.querySelector<HTMLButtonElement>(".ac-note-remove-missing")!);
        await vi.waitFor(() => expect(world.onroute).toHaveBeenCalledWith(null, null));
        return world;
      };

      it("drops it from the index", async () => {
        expect((await removed()).vault.text(INDEX_FILE)).not.toContain("Deleted");
      });

      it("keeps the others", async () => {
        expect((await removed()).vault.text(INDEX_FILE)).toContain("[[Kickoff]]");
      });
    });
  });

  describe("searching", () => {
    it("filters by title", async () => {
      const { target } = await setup();
      typeSearch(target, "kick");
      await vi.waitFor(() => expect(target.querySelectorAll(".ac-note-row")).toHaveLength(1));
    });

    describe("across folders", () => {
      const searched = async (text: string) => {
        const world = await setup();
        click(folder(world.target, "meetings")!.querySelector<HTMLButtonElement>(".ac-folder-toggle")!);
        typeSearch(world.target, text);
        return world;
      };

      it("had the folder closed", async () => {
        const { target } = await setup();
        click(folder(target, "meetings")!.querySelector<HTMLButtonElement>(".ac-folder-toggle")!);
        expect(folder(target, "meetings")!.querySelector(".ac-note-row")).toBeNull();
      });

      it("finds a note in a closed folder", async () => {
        const { target } = await searched("sync");
        await vi.waitFor(() => expect(names(projectRows(target))).toEqual(["Sync"]));
      });

      it("shows the folder that has a match, opened", async () => {
        const { target } = await searched("sync");
        await vi.waitFor(() => expect(folder(target, "meetings")!.querySelector(".ac-note-row")).not.toBeNull());
      });

      it("hides a folder with no match", async () => {
        const { target } = await searched("kick");
        await vi.waitFor(() => expect(folder(target, "meetings")).toBeNull());
      });

      it("says when nothing matches", async () => {
        const { target } = await searched("zzz");
        await vi.waitFor(() => expect(target.textContent).toContain("No notes match."));
      });
    });
  });

  describe("when a note is clicked", () => {
    it("routes to it", async () => {
      const { target, onroute } = await setup();
      click([...target.querySelectorAll<HTMLButtonElement>(".ac-note-row")].find((r) => r.textContent?.includes("Weekly"))!);
      expect(onroute).toHaveBeenCalledWith("Team/Weekly.md", null);
    });
  });

  describe("when a note is created from the New note dialog", () => {
    const created = async () => {
      const world = await setup();
      click(world.target.querySelector<HTMLButtonElement>(".ac-new-note")!);
      settingNamed("Name").texts[0].change("Platform sync");
      settingNamed("Template").dropdowns[0].change("meeting");
      await settingNamed("Create").buttons[0].click();
      await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
      return world;
    };

    it("opens it", async () => {
      expect((await created()).onroute).toHaveBeenCalledWith("P/notes/Platform sync.md", null);
    });

    it("writes it from the template", async () => {
      expect((await created()).vault.text("P/notes/Platform sync.md")).toContain("## Agenda");
    });
  });

  describe("when it is routed with an empty item", () => {
    it("opens the New note dialog", async () => {
      await setup("");
      await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New note"));
    });

    it("returns to the list", async () => {
      const { onroute } = await setup("");
      expect(onroute).toHaveBeenCalledWith(null, null);
    });
  });

  describe("when it is routed with the link tab", () => {
    it("opens the link picker, with nothing to pick", async () => {
      await setup(null, "link");
      await vi.waitFor(() => expect(modals.at(-1)).toBeDefined());
      const picker = modals.at(-1) as unknown as { getItems(): { path: string }[] };
      expect(picker.getItems().map((f) => f.path)).toEqual([]);
    });

    it("returns to the list", async () => {
      const { onroute } = await setup(null, "link");
      expect(onroute).toHaveBeenCalledWith(null, null);
    });
  });

  describe("folders", () => {
    describe("when a folder and then a note inside it are made", () => {
      const made = async () => {
        const world = await setup();
        resetObsidianStandIn();
        click(world.target.querySelector("[aria-label='New folder']")!);
        settingNamed("Name").texts[0].change("research");
        await settingNamed("Create").buttons[0].click();
        await vi.waitFor(() => expect(folder(world.target, "research")).not.toBeNull());
        resetObsidianStandIn();
        click(world.target.querySelector("[aria-label='New note in research']")!);
        return world;
      };

      it("makes the folder", async () => {
        expect((await made()).vault.getFolderByPath("P/notes/research")).not.toBeNull();
      });

      it("starts the note in the folder", async () => {
        await made();
        expect(settingNamed("Folder").dropdowns[0].getValue()).toBe("research");
      });

      it("creates and opens the note there", async () => {
        const { vault, onroute } = await made();
        settingNamed("Name").texts[0].change("Interview");
        await settingNamed("Create").buttons[0].click();
        await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/research/Interview.md", null));
        expect(vault.text("P/notes/research/Interview.md")).toBeDefined();
      });
    });

    describe("when a folder is renamed", () => {
      const renamed = async () => {
        const world = await setup("P/notes/meetings/Sync.md", null, SYNC_INDEX);
        await previewShown(world.target);
        resetObsidianStandIn();
        click(world.target.querySelector("[aria-label='Rename meetings']")!);
        settingNamed("Name").texts[0].change("calls");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(world.onroute).toHaveBeenCalled());
        return world;
      };

      it("keeps its open preview, at the new path", async () => {
        expect((await renamed()).onroute).toHaveBeenCalledWith("P/notes/calls/Sync.md", null);
      });

      it("moves the notes", async () => {
        expect((await renamed()).vault.text("P/notes/calls/Sync.md")).toBe("# Sync\n");
      });

      it("keeps their place in the report", async () => {
        expect((await renamed()).vault.text(INDEX_FILE)).toContain("[[P/notes/calls/Sync]]");
      });

      it("leaves no trace of the old name in the report", async () => {
        expect((await renamed()).vault.text(INDEX_FILE)).not.toContain("meetings");
      });
    });

    describe("when a folder is deleted", () => {
      const asked = async (item: string | null = null, index = INDEX) => {
        const world = await setup(item, null, index);
        if (item) await previewShown(world.target);
        choose(folder(world.target, "meetings")!.querySelector(".ac-folder-header")!, "Delete folder…");
        return world;
      };

      it("says how many notes go with it", async () => {
        await asked();
        expect(modals.at(-1)!.contentEl.textContent).toContain("Its 1 note, and any folders inside it, will be deleted too.");
      });

      describe("and confirmed", () => {
        const deleted = async () => {
          const world = await asked(null, SYNC_INDEX);
          await settingNamed("Delete").buttons[1].click();
          await vi.waitFor(() => expect(folder(world.target, "meetings")).toBeNull());
          return world;
        };

        it("removes the folder", async () => {
          expect((await deleted()).vault.getFolderByPath("P/notes/meetings")).toBeNull();
        });

        it("keeps other notes", async () => {
          expect((await deleted()).vault.text("P/notes/Kickoff.md")).toBe("# Kickoff\n");
        });

        it("drops its notes from the report", async () => {
          expect((await deleted()).vault.text(INDEX_FILE)).not.toContain("Sync");
        });

        it("keeps the others in the report", async () => {
          expect((await deleted()).vault.text(INDEX_FILE)).toContain("[[Kickoff]]");
        });

        it("does not route away", async () => {
          expect((await deleted()).onroute).not.toHaveBeenCalled();
        });
      });

      it("closes the open note when it was inside", async () => {
        const { onroute } = await asked("P/notes/meetings/Sync.md");
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null, null));
      });
    });
  });

  describe("when a note is renamed from its menu", () => {
    const asked = async () => {
      const world = await setup(null, null, SYNC_INDEX);
      choose(row(world.target, "Kickoff"), "Rename…");
      return world;
    };

    it("asks in a Rename note dialog", async () => {
      await asked();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Rename note");
    });

    it("starts from the current name", async () => {
      await asked();
      expect(settingNamed("Name").texts[0].getValue()).toBe("Kickoff");
    });

    describe("and confirmed", () => {
      const renamed = async () => {
        const world = await asked();
        settingNamed("Name").texts[0].change("Kickoff plan");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(world.vault.text("P/notes/Kickoff plan.md")).toBe("# Kickoff\n"));
        return world;
      };

      it("writes it under the new name", async () => {
        expect((await renamed()).vault.text("P/notes/Kickoff plan.md")).toBe("# Kickoff\n");
      });

      it("leaves nothing under the old name", async () => {
        expect((await renamed()).vault.getFileByPath("P/notes/Kickoff.md")).toBeNull();
      });

      it("keeps it in the report", async () => {
        const { target } = await renamed();
        await vi.waitFor(() => expect(row(target, "Kickoff plan")).toBeDefined());
        expect(row(target, "Kickoff plan").textContent).toContain("In report");
      });

      it("updates the report entry", async () => {
        expect((await renamed()).vault.text(INDEX_FILE)).toContain("[[P/notes/Kickoff plan]]");
      });

      it("does not route away", async () => {
        expect((await renamed()).onroute).not.toHaveBeenCalled();
      });
    });

    describe("with a name a note cannot have", () => {
      it.each([[".hidden"], ["   "], ["?*"]])("marks %j red", async (bad) => {
        await asked();
        const input = settingNamed("Name").texts[0];
        input.change(bad);
        expect((input.inputEl as HTMLInputElement).classList.contains("ac-invalid")).toBe(true);
      });
    });

    describe("with a name that is taken", () => {
      const taken = async () => {
        const world = await setup();
        await world.vault.seed("P/notes/Taken.md", "x");
        await world.project.reload();
        await vi.waitFor(() => expect(row(world.target, "Taken")).toBeDefined());
        choose(row(world.target, "Kickoff"), "Rename…");
        const input = settingNamed("Name").texts[0];
        input.change("Taken");
        await settingNamed("Rename").buttons[0].click();
        await vi.waitFor(() => expect(notices).toContain("A note named Taken.md already exists in that folder"));
        return { ...world, input };
      };

      it("is not marked red", async () => {
        expect(((await taken()).input.inputEl as HTMLInputElement).classList.contains("ac-invalid")).toBe(false);
      });

      it("says why", async () => {
        await taken();
        expect(notices).toContain("A note named Taken.md already exists in that folder");
      });

      it("keeps the dialog open", async () => {
        await taken();
        expect(modals.at(-1)!.isOpen).toBe(true);
      });

      it("leaves the note alone", async () => {
        expect((await taken()).vault.text("P/notes/Kickoff.md")).toBe("# Kickoff\n");
      });
    });
  });

  describe("when the open note is renamed or moved", () => {
    it("opens the rename dialog from its preview", async () => {
      const { target } = await setup("P/notes/Kickoff.md");
      await previewShown(target);
      click(target.querySelector<HTMLButtonElement>(".ac-note-rename")!);
      expect(modals.at(-1)!.titleEl.textContent).toBe("Rename note");
    });

    it("starts from its name", async () => {
      const { target } = await setup("P/notes/Kickoff.md");
      await previewShown(target);
      click(target.querySelector<HTMLButtonElement>(".ac-note-rename")!);
      expect(settingNamed("Name").texts[0].getValue()).toBe("Kickoff");
    });

    describe("and it is moved from its preview", () => {
      const moved = async () => {
        const world = await setup("P/notes/Kickoff.md");
        await previewShown(world.target);
        click(world.target.querySelector<HTMLButtonElement>(".ac-note-move")!);
        settingNamed("Move to").dropdowns[0].setValue("meetings");
        await settingNamed("Move").buttons[0].click();
        await vi.waitFor(() => expect(world.vault.text("P/notes/meetings/Kickoff.md")).toBe("# Kickoff\n"));
        return world;
      };

      it("asks in a Move note dialog", async () => {
        const { target } = await setup("P/notes/Kickoff.md");
        await previewShown(target);
        click(target.querySelector<HTMLButtonElement>(".ac-note-move")!);
        expect(modals.at(-1)!.titleEl.textContent).toBe("Move note");
      });

      it("moves it", async () => {
        expect((await moved()).vault.text("P/notes/meetings/Kickoff.md")).toBe("# Kickoff\n");
      });

      it("follows it to its new path", async () => {
        const { onroute } = await moved();
        await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/meetings/Kickoff.md", null));
      });
    });

    it("follows it to its new path when renamed from the list", async () => {
      const { target, onroute } = await setup("P/notes/Kickoff.md");
      await previewShown(target);
      choose(row(target, "Kickoff"), "Rename…");
      settingNamed("Name").texts[0].change("Kickoff plan");
      await settingNamed("Rename").buttons[0].click();
      await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/Kickoff plan.md", null));
    });
  });

  describe("when a note is deleted from its menu", () => {
    const asked = async () => {
      const world = await setup(null, null, SYNC_INDEX);
      choose(row(world.target, "Kickoff"), "Delete note…");
      return world;
    };

    it("asks first", async () => {
      await asked();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this note?");
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked();
        await settingNamed("Delete").buttons[1].click();
        await vi.waitFor(() => expect(world.vault.getFileByPath("P/notes/Kickoff.md")).toBeNull());
        return world;
      };

      it("removes the file", async () => {
        expect((await deleted()).vault.getFileByPath("P/notes/Kickoff.md")).toBeNull();
      });

      it("drops it from the list", async () => {
        const { target } = await deleted();
        await vi.waitFor(() => expect(projectRows(target).map((r) => r.textContent)).not.toContain("Kickoff"));
      });

      it("drops it from the report", async () => {
        expect((await deleted()).vault.text(INDEX_FILE)).not.toContain("Kickoff");
      });

      it("keeps the other report entries", async () => {
        expect((await deleted()).vault.text(INDEX_FILE)).toContain("[[P/notes/meetings/Sync]]");
      });
    });

    it("closes the open note when it is the one deleted", async () => {
      const { target, onroute, vault } = await setup("P/notes/Kickoff.md");
      await previewShown(target);
      choose(row(target, "Kickoff"), "Delete note…");
      await settingNamed("Delete").buttons[1].click();
      await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null, null));
      expect(vault.getFileByPath("P/notes/Kickoff.md")).toBeNull();
    });
  });

  describe("when a note is dragged into a folder", () => {
    const dragged = async () => {
      const world = await setup(null, null, SYNC_INDEX);
      drag(row(world.target, "Kickoff"), "dragstart");
      drag(folder(world.target, "meetings")!, "drop");
      await vi.waitFor(() => expect(world.vault.text("P/notes/meetings/Kickoff.md")).toBe("# Kickoff\n"));
      return world;
    };

    it("moves it", async () => {
      expect((await dragged()).vault.text("P/notes/meetings/Kickoff.md")).toBe("# Kickoff\n");
    });

    it("leaves nothing behind", async () => {
      expect((await dragged()).vault.getFileByPath("P/notes/Kickoff.md")).toBeNull();
    });

    it("keeps it in the report", async () => {
      expect((await dragged()).vault.text(INDEX_FILE)).toContain("[[P/notes/meetings/Kickoff]]");
    });

    it("does not route away", async () => {
      expect((await dragged()).onroute).not.toHaveBeenCalled();
    });
  });

  describe("the report", () => {
    const marked = (target: HTMLElement, title: string) => row(target, title).querySelector(".ac-item-icon")!.classList.contains("is-included");

    describe("for a linked note", () => {
      const linked = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-notes-group .ac-note-row")!;

      it("offers only the report, not rename or delete", async () => {
        const { target } = await setup();
        linked(target).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
        expect(menus[0].items.map((item) => item.title)).toEqual(["Include in report"]);
      });

      it("opens exactly one menu", async () => {
        const { target } = await setup();
        linked(target).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
        expect(menus).toHaveLength(1);
      });

      it("starts unmarked", async () => {
        expect(linked((await setup()).target).querySelector(".ac-included-mark")).toBeNull();
      });

      describe("when it is included", () => {
        const included = async () => {
          const world = await setup();
          choose(linked(world.target), "Include in report");
          await vi.waitFor(() => expect(linked(world.target).querySelector(".ac-included-mark")).not.toBeNull());
          return world;
        };

        it("adds it to the report", async () => {
          expect((await included()).vault.text(INDEX_FILE)).toMatch(/report:[\s\S]*Weekly/);
        });

        it("marks it", async () => {
          expect((await included()).target.querySelector(".ac-notes-group .ac-included-mark")).not.toBeNull();
        });

        it("unmarks it when removed", async () => {
          const { target } = await included();
          choose(linked(target), "Remove from report");
          await vi.waitFor(() => expect(linked(target).querySelector(".ac-included-mark")).toBeNull());
        });
      });
    });

    describe("for project notes", () => {
      it("marks a note that is in it", async () => {
        expect(marked((await setup()).target, "Kickoff")).toBe(true);
      });

      it("gives it a check mark", async () => {
        expect(row((await setup()).target, "Kickoff").querySelector(".ac-included-mark [data-icon='check']")).not.toBeNull();
      });

      it("does not mark one that is not", async () => {
        expect(marked((await setup()).target, "Sync")).toBe(false);
      });

      it("gives it no check mark", async () => {
        expect(row((await setup()).target, "Sync").querySelector(".ac-included-mark")).toBeNull();
      });

      it("shows no blue badge", async () => {
        expect((await setup()).target.querySelector(".ac-file-badge.ac-badge-blue")).toBeNull();
      });

      describe("when a note is included from its menu", () => {
        const included = async () => {
          const world = await setup();
          choose(row(world.target, "Sync"), "Include in report");
          await vi.waitFor(() => expect(marked(world.target, "Sync")).toBe(true));
          return world;
        };

        it("adds it to the report", async () => {
          expect((await included()).vault.text(INDEX_FILE)).toContain("[[P/notes/meetings/Sync]]");
        });

        it("marks it", async () => {
          expect(marked((await included()).target, "Sync")).toBe(true);
        });
      });

      describe("when a note is removed from its menu", () => {
        const removed = async () => {
          const world = await setup();
          choose(row(world.target, "Kickoff"), "Remove from report");
          await vi.waitFor(() => expect(marked(world.target, "Kickoff")).toBe(false));
          return world;
        };

        it("drops it from the report", async () => {
          expect((await removed()).vault.text(INDEX_FILE)).not.toContain("[[Kickoff]]");
        });

        it("unmarks it", async () => {
          expect(marked((await removed()).target, "Kickoff")).toBe(false);
        });
      });
    });
  });
});

describe("The notes module's folders that hold other files, and one called exports", () => {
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

  describe("when a folder with only other files is deleted", () => {
    const asked = async () => {
      const world = await withExtras();
      choose(folder(world.target, "Research")!.querySelector(".ac-folder-header")!, "Delete folder…");
      return world;
    };

    it("says how many other files go with it, instead of calling it empty", async () => {
      await asked();
      expect(modals.at(-1)!.contentEl.textContent).toContain("Its 3 other files, and any folders inside it, will be deleted too.");
    });

    it("deletes them", async () => {
      const { target, vault } = await asked();
      await settingNamed("Delete").buttons[1].click();
      await vi.waitFor(() => expect(folder(target, "Research")).toBeNull());
      expect(vault.text("P/notes/Research/diagram.png")).toBeUndefined();
    });
  });

  describe("when a folder holds notes and other files", () => {
    it("counts them together", async () => {
      const { target, vault, project } = await setup();
      await vault.seed("P/notes/meetings/note.pdf", "x");
      await vault.seed("P/notes/meetings/more.png", "x");
      await vault.seed("P/notes/meetings/Deep/Other.md", "# Other\n");
      await project.reload();
      await vi.waitFor(() => expect([...target.querySelectorAll(".ac-note-row")].some((r) => r.textContent?.includes("Other"))).toBe(true));
      choose(folder(target, "meetings")!.querySelector(".ac-folder-header")!, "Delete folder…");
      expect(modals.at(-1)!.contentEl.textContent).toContain("Its 2 notes and 2 other files, and any folders inside it, will be deleted too.");
    });
  });

  describe("a folder called exports", () => {
    it("is listed", async () => {
      expect(folder((await withExtras()).target, "exports")).not.toBeNull();
    });

    it("can be filled", async () => {
      const { target, onroute } = await withExtras();
      resetObsidianStandIn();
      click(target.querySelector("[aria-label='New note in exports']")!);
      expect(settingNamed("Folder").dropdowns[0].getValue()).toBe("exports");
      settingNamed("Name").texts[0].change("Second");
      await settingNamed("Create").buttons[0].click();
      await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/exports/Second.md", null));
    });

    it("can be renamed", async () => {
      const { target, vault } = await withExtras();
      resetObsidianStandIn();
      click(target.querySelector("[aria-label='Rename exports']")!);
      settingNamed("Name").texts[0].change("shared");
      await settingNamed("Rename").buttons[0].click();
      await vi.waitFor(() => expect(folder(target, "shared")).not.toBeNull());
      expect(vault.text("P/notes/shared/Plan.md")).toBe("# Plan\n");
    });
  });

  describe("a new Notes folder called exports", () => {
    const named = async () => {
      const world = await setup();
      resetObsidianStandIn();
      click(world.target.querySelector("[aria-label='New folder']")!);
      const input = settingNamed("Name").texts[0];
      input.change("exports");
      return { ...world, input };
    };

    it("is not marked red", async () => {
      expect(((await named()).input.inputEl as HTMLInputElement).classList.contains("ac-invalid")).toBe(false);
    });

    it("is created", async () => {
      const { vault } = await named();
      await settingNamed("Create").buttons[0].click();
      await vi.waitFor(() => expect(vault.getFolderByPath("P/notes/exports")).not.toBeNull());
    });
  });
});
