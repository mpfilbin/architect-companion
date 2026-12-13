// tests/ui/notes/NotePreview.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import NotePreview from "../../../src/ui/notes/NotePreview.svelte";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingFileOpener } from "../../support/doubles/RecordingFileOpener";
import { RecordingMarkdownPreview } from "../../support/doubles/RecordingMarkdownPreview";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const KICKOFF = "P/notes/Kickoff.md";
const WEEKLY = "Team/Weekly.md";

async function setup(path: string, extra: Record<string, unknown> = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(KICKOFF, "# Kickoff\nHello\n");
  await env.vault.seed(WEEKLY, "# Weekly\n");
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  await project.store.linkNote(WEEKLY);
  const { notes } = await project.store.listNotes();
  const note = notes.find((n) => n.path === path)!;
  const onclosed = vi.fn();
  const markdown = new RecordingMarkdownPreview();
  const files = new RecordingFileOpener();
  const dialogs = new StubDialogs();
  const notifier = new RecordingNotifier();
  const context = uiPortsContext({ notifier, dialogs, files, markdown });
  const target = render(NotePreview, { project, note, onclosed, ...extra }, context);
  await vi.waitFor(() => expect(markdown.renders.length).toBeGreaterThan(0));
  return { ...env, project, target, onclosed, markdown, files, dialogs, notifier };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("The note preview", () => {
  describe("when it shows a project note", () => {
    it("renders it with Obsidian's renderer, using the note as the source path", async () => {
      expect((await setup(KICKOFF)).markdown.renders.at(-1)).toEqual({ markdown: "# Kickoff\nHello\n", sourcePath: KICKOFF });
    });

    it("shows the rendered text", async () => {
      expect((await setup(KICKOFF)).target.querySelector(".ac-note-body pre")?.textContent).toContain("Hello");
    });

    it("offers Delete", async () => {
      expect((await setup(KICKOFF)).target.querySelector(".ac-note-delete")).not.toBeNull();
    });

    it("offers no Unlink", async () => {
      expect((await setup(KICKOFF)).target.querySelector(".ac-note-unlink")).toBeNull();
    });

    it("has no Include in report checkbox, as the report is chosen from the list's menu", async () => {
      const { target } = await setup(KICKOFF);
      expect(target.querySelector(".ac-note-in-report, input[type='checkbox']")).toBeNull();
    });

    it("opens the note in a new tab", async () => {
      const { target, files } = await setup(KICKOFF);
      click(target.querySelector<HTMLButtonElement>(".ac-note-open")!);
      await vi.waitFor(() => expect(files.opened).toEqual([KICKOFF]));
    });

    it("opens the note to the right", async () => {
      const { target, files } = await setup(KICKOFF);
      click(target.querySelector<HTMLButtonElement>(".ac-note-open-right")!);
      await vi.waitFor(() => expect(files.openedToTheRight).toEqual([KICKOFF]));
    });

    it("reveals the note in the file explorer", async () => {
      const { target, files } = await setup(KICKOFF);
      click(target.querySelector<HTMLButtonElement>(".ac-note-reveal")!);
      expect(files.revealed).toEqual([KICKOFF]);
    });

    it("says so when the file explorer is not available", async () => {
      const { target, files, notifier } = await setup(KICKOFF);
      files.explorerAvailable = false;
      click(target.querySelector<HTMLButtonElement>(".ac-note-reveal")!);
      expect(notifier.messages).toEqual(["The file explorer is not available"]);
    });

    it.each([["a click", false], ["a Ctrl click", true]])("follows an internal link on %s", async (_how, ctrl) => {
      const { target, markdown } = await setup(KICKOFF);
      const link = target.querySelector(".ac-note-body")!.appendChild(document.createElement("a"));
      link.className = "internal-link";
      link.setAttribute("data-href", "Weekly");
      link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: ctrl }));
      expect(markdown.links).toEqual([{ href: "Weekly", sourcePath: KICKOFF, inNewTab: ctrl }]);
    });

    it("leaves other clicks alone", async () => {
      const { target, markdown } = await setup(KICKOFF);
      target.querySelector(".ac-note-body")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      expect(markdown.links).toEqual([]);
    });

    describe("and Delete is clicked", () => {
      it("asks by name first", async () => {
        const { target, dialogs } = await setup(KICKOFF);
        click(target.querySelector<HTMLButtonElement>(".ac-note-delete")!);
        await vi.waitFor(() => expect(dialogs.confirmations).toHaveLength(1));
        expect(dialogs.confirmations[0]).toEqual({ title: "Delete this note?", message: "Kickoff will be removed from the project folder.", confirmText: "Delete" });
      });

      it("deletes the note and closes when confirmed", async () => {
        const { target, vault, onclosed } = await setup(KICKOFF);
        click(target.querySelector<HTMLButtonElement>(".ac-note-delete")!);
        await vi.waitFor(() => expect(onclosed).toHaveBeenCalled());
        expect(vault.getFileByPath(KICKOFF)).toBeNull();
      });

      it("keeps the note when declined", async () => {
        const { target, dialogs, vault, onclosed } = await setup(KICKOFF);
        dialogs.confirmAnswer = false;
        click(target.querySelector<HTMLButtonElement>(".ac-note-delete")!);
        await vi.waitFor(() => expect(dialogs.confirmations).toHaveLength(1));
        await tick();
        expect([vault.getFileByPath(KICKOFF) !== null, onclosed.mock.calls.length]).toEqual([true, 0]);
      });
    });
  });

  describe("when the note changes on disk", () => {
    it("renders it again", async () => {
      const { vault, markdown } = await setup(KICKOFF);
      await vault.modify(vault.getFileByPath(KICKOFF)!, "# Kickoff\nChanged\n");
      markdown.modified(KICKOFF);
      await vi.waitFor(() => expect(markdown.renders.at(-1)?.markdown).toContain("Changed"));
    });

    describe("while a render is in flight", () => {
      const changed = async () => {
        const loaded = await setup(KICKOFF);
        const file = loaded.vault.getFileByPath(KICKOFF)!;
        void loaded.vault.modify(file, "# Kickoff\nFirst\n");
        loaded.markdown.modified(KICKOFF);
        void loaded.vault.modify(file, "# Kickoff\nSecond\n");
        loaded.markdown.modified(KICKOFF);
        await vi.waitFor(() => expect(loaded.markdown.renders.at(-1)?.markdown).toContain("Second"));
        await tick();
        return loaded.target.querySelectorAll(".ac-note-body pre");
      };

      it("shows one copy", async () => {
        expect(await changed()).toHaveLength(1);
      });

      it("shows only the latest", async () => {
        expect((await changed())[0].textContent).toContain("Second");
      });
    });
  });

  describe("when it is unmounted", () => {
    it("renders nothing more", async () => {
      const { vault, markdown } = await setup(KICKOFF);
      const before = markdown.renders.length;
      void vault.modify(vault.getFileByPath(KICKOFF)!, "# Kickoff\nLate\n");
      markdown.modified(KICKOFF);
      unmountAll();
      await tick();
      expect(markdown.renders).toHaveLength(before);
    });

    it("stops watching the file", async () => {
      const { markdown } = await setup(KICKOFF);
      unmountAll();
      expect(markdown.watching(KICKOFF)).toBe(0);
    });

    it("releases what it rendered", async () => {
      const { markdown } = await setup(KICKOFF);
      unmountAll();
      expect(markdown.released).toBe(1);
    });
  });

  describe("when the note cannot be rendered", () => {
    it("says why instead of the note", async () => {
      const env = makeApp();
      await seedProject(env.vault, "P");
      await env.vault.seed(KICKOFF, "# Kickoff\n");
      const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
      await project.reload();
      const { notes } = await project.store.listNotes();
      const markdown = new RecordingMarkdownPreview();
      markdown.failWith = new Error("Renderer broke");
      const target = render(NotePreview, { project, note: notes[0], onclosed: vi.fn() }, uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs(), files: new RecordingFileOpener(), markdown }));
      await vi.waitFor(() => expect(target.querySelector(".ac-warning")?.textContent).toContain("Renderer broke"));
    });
  });

  describe("when it can rename and move", () => {
    const shown = (path: string) => {
      const onrename = vi.fn();
      const onmove = vi.fn();
      return { onrename, onmove, loaded: setup(path, { onrename, onmove }) };
    };

    it("offers Rename for a project note and calls it", async () => {
      const { onrename, loaded } = shown(KICKOFF);
      click((await loaded).target.querySelector<HTMLButtonElement>(".ac-note-rename")!);
      expect(onrename).toHaveBeenCalledTimes(1);
    });

    it("offers Move for a project note and calls it", async () => {
      const { onmove, loaded } = shown(KICKOFF);
      click((await loaded).target.querySelector<HTMLButtonElement>(".ac-note-move")!);
      expect(onmove).toHaveBeenCalledTimes(1);
    });

    it("has no Rename for a linked note, which belongs elsewhere in the vault", async () => {
      expect((await shown(WEEKLY).loaded).target.querySelector(".ac-note-rename")).toBeNull();
    });

    it("has no Move for a linked note", async () => {
      expect((await shown(WEEKLY).loaded).target.querySelector(".ac-note-move")).toBeNull();
    });
  });

  describe("when it cannot rename and move", () => {
    it("has no Rename", async () => {
      expect((await setup(KICKOFF)).target.querySelector(".ac-note-rename")).toBeNull();
    });

    it("has no Move", async () => {
      expect((await setup(KICKOFF)).target.querySelector(".ac-note-move")).toBeNull();
    });
  });

  describe("when it shows a linked note", () => {
    it("offers no Delete", async () => {
      expect((await setup(WEEKLY)).target.querySelector(".ac-note-delete")).toBeNull();
    });

    describe("and Unlink is clicked", () => {
      const unlinked = async () => {
        const loaded = await setup(WEEKLY);
        click(loaded.target.querySelector<HTMLButtonElement>(".ac-note-unlink")!);
        await vi.waitFor(() => expect(loaded.onclosed).toHaveBeenCalled());
        return loaded;
      };

      it("removes it from the index", async () => {
        expect((await unlinked()).vault.text("P/notes/_index.md")).not.toContain("Weekly");
      });

      it("leaves the note itself in the vault", async () => {
        expect((await unlinked()).vault.getFileByPath(WEEKLY)).not.toBeNull();
      });
    });
  });
});
