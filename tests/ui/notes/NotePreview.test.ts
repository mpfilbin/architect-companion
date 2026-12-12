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
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), confirmLeave: async () => true };
  const target = render(NotePreview, { host, project, note, onclosed, ...extra });
  await vi.waitFor(() => expect(markdownRenders.length).toBeGreaterThan(0));
  return { ...env, project, target, onclosed };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("The note preview", () => {
  describe("when it shows a project note", () => {
    it("renders it with Obsidian's renderer, using the note as the source path", async () => {
      await setup(KICKOFF);
      expect(markdownRenders.at(-1)).toEqual({ markdown: "# Kickoff\nHello\n", sourcePath: KICKOFF });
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
      const { target, workspace } = await setup(KICKOFF);
      click(target.querySelector<HTMLButtonElement>(".ac-note-open")!);
      await vi.waitFor(() => expect(workspace.leaves.at(-1)?.viewState).toEqual({ file: KICKOFF }));
    });
  });

  describe("when the note changes on disk", () => {
    it("renders it again", async () => {
      const { vault } = await setup(KICKOFF);
      await vault.modify(vault.getFileByPath(KICKOFF)!, "# Kickoff\nChanged\n");
      await vi.waitFor(() => expect(markdownRenders.at(-1)?.markdown).toContain("Changed"));
    });

    describe("while a render is in flight", () => {
      const changed = async () => {
        const loaded = await setup(KICKOFF);
        const file = loaded.vault.getFileByPath(KICKOFF)!;
        void loaded.vault.modify(file, "# Kickoff\nFirst\n");
        void loaded.vault.modify(file, "# Kickoff\nSecond\n");
        await vi.waitFor(() => expect(markdownRenders.at(-1)?.markdown).toContain("Second"));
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
      const { vault } = await setup(KICKOFF);
      const before = markdownRenders.length;
      void vault.modify(vault.getFileByPath(KICKOFF)!, "# Kickoff\nLate\n");
      unmountAll();
      await tick();
      expect(markdownRenders).toHaveLength(before);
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
