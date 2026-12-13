import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { AutosaveFile } from "../../../src/ui/components/autosave-file";
import { ProjectState } from "../../../src/ui/state";
import { makeApp, seedProject } from "../../support/vault";

const FILE = "P/diagrams/a.d2";

async function setup(beforeWrite?: () => Promise<boolean>) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, "a\n");
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  let draft = "a\n";
  const apply = vi.fn((disk: string) => (draft = disk));
  const onclose = vi.fn();
  const file = new AutosaveFile({
    project, title: "A", initial: "a\n", draft: () => draft,
    read: async (store) => (await store.readDiagram("a.d2")).source,
    write: async (store, text) => (await store.saveDiagramSource("a.d2", text)).source,
    remove: (store) => store.deleteDiagram("a.d2"),
    apply, goneMessage: "Gone", onclose, beforeWrite, notify: (message) => notices.push(message), delay: 100,
  });
  file.start();
  return { env, project, file, apply, onclose, setDraft: (t: string) => (draft = t) };
}

const gone = async ({ env, project }: Awaited<ReturnType<typeof setup>>) => {
  await env.vault.delete(env.vault.getFileByPath(FILE)!);
  await project.reload();
};

describe("Autosaving a file", () => {
  beforeEach(() => resetObsidianStandIn());

  describe("when the draft changes", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const edited = async (beforeWrite?: () => Promise<boolean>, disk?: string) => {
      const loaded = await setup(beforeWrite);
      if (disk) loaded.env.vault.poke(FILE, disk);
      loaded.setDraft("b\n");
      loaded.file.changed();
      await vi.advanceTimersByTimeAsync(100);
      return loaded;
    };

    describe("and the file is as it was loaded", () => {
      it("saves it after the delay", async () => {
        const { env } = await edited();
        await vi.waitFor(() => expect(env.vault.text(FILE)).toBe("b\n"));
      });

      it("records it as loaded", async () => {
        const { file } = await edited();
        await vi.waitFor(() => expect(get(file.loaded)).toBe("b\n"));
      });
    });

    describe("and beforeWrite declines", () => {
      it("does not write", async () => {
        const { env, file } = await edited(async () => false);
        await vi.waitFor(() => expect(get(file.loaded)).toBe("a\n"));
        expect(env.vault.text(FILE)).toBe("a\n");
      });
    });

    describe("and the file changed on disk", () => {
      it("raises a conflict", async () => {
        const { file } = await edited(undefined, "theirs\n");
        await vi.waitFor(() => expect(get(file.conflict)).toBe("theirs\n"));
      });

      it("does not overwrite the disk change", async () => {
        const { env, file } = await edited(undefined, "theirs\n");
        await vi.waitFor(() => expect(get(file.conflict)).toBe("theirs\n"));
        expect(env.vault.text(FILE)).toBe("theirs\n");
      });
    });
  });

  describe("when the file changes on disk and the editor is clean", () => {
    it("applies the change", async () => {
      const { env, project, apply } = await setup();
      await env.vault.seed(FILE, "z\n");
      await project.reload();
      await vi.waitFor(() => expect(apply).toHaveBeenCalledWith("z\n"));
    });
  });

  describe("when the file is gone", () => {
    it("closes the editor", async () => {
      const loaded = await setup();
      await gone(loaded);
      await vi.waitFor(() => expect(loaded.onclose).toHaveBeenCalled());
    });

    it("says so", async () => {
      const loaded = await setup();
      await gone(loaded);
      await vi.waitFor(() => expect(loaded.onclose).toHaveBeenCalled());
      expect(notices).toContain("Gone");
    });

    describe("with unsaved edits", () => {
      it("says the edits were lost, as the file may only have been renamed or moved", async () => {
        const loaded = await setup();
        loaded.setDraft("typed\n");
        loaded.file.changed();
        await gone(loaded);
        await vi.waitFor(() => expect(loaded.onclose).toHaveBeenCalled());
        expect(notices).toContain("Gone. If it was renamed or moved, your latest edits were not saved.");
      });
    });
  });
});
