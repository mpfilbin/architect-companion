// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import NotesModule from "../../../src/ui/notes/NotesModule.svelte";
import { RecordingContextMenus } from "../../support/doubles/RecordingContextMenus";
import { RecordingFileOpener } from "../../support/doubles/RecordingFileOpener";
import { RecordingMarkdownPreview } from "../../support/doubles/RecordingMarkdownPreview";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
  await env.vault.seed("P/notes/meetings/Sync.md", "# Sync\n");
  await env.vault.seed("Team/Weekly.md", "# Weekly\n");
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const dialogs = new StubDialogs();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), confirmLeave: async () => true };
  const context = uiPortsContext({ notifier: env.notifier, dialogs, files: new RecordingFileOpener(), menus: new RecordingContextMenus(), markdown: new RecordingMarkdownPreview() });
  const target = render(NotesModule, { host, project, item: null, tab: null, onroute }, context);
  await vi.waitFor(() => expect(target.querySelector(".ac-note-row")).not.toBeNull());
  return { ...env, project, dialogs, onroute, target };
}

describe("What the notes module asks of its dialogs", () => {
  describe("when a new note is asked for", () => {
    const asked = async () => {
      const world = await setup();
      click(world.target.querySelector<HTMLButtonElement>(".ac-new-note")!);
      return { ...world, form: world.dialogs.newNoteForms[0] };
    };

    it("offers the notes' folders", async () => {
      expect((await asked()).form.folders).toEqual(["meetings"]);
    });

    it("starts at the top level", async () => {
      expect((await asked()).form.folder).toBe("");
    });

    it("creates the note and opens it", async () => {
      const { form, onroute, vault } = await asked();
      const ok = await form.onsubmit("Retro", "blank", "meetings");
      expect([ok, vault.getFileByPath("P/notes/meetings/Retro.md") !== null, onroute.mock.calls.at(-1)?.[0]]).toEqual([true, true, "P/notes/meetings/Retro.md"]);
    });

    it("keeps the form open when the note cannot be created", async () => {
      const { form } = await asked();
      expect(await form.onsubmit("  ", "blank", "")).toBe(false);
    });
  });

  describe("when a note is linked", () => {
    const asked = async () => {
      const world = await setup();
      click(world.target.querySelector<HTMLButtonElement>(".ac-link-note")!);
      await vi.waitFor(() => expect(world.dialogs.linkNoteRequests).toHaveLength(1));
      return { ...world, request: world.dialogs.linkNoteRequests[0] };
    };

    it("offers the vault's notes outside the project", async () => {
      expect((await asked()).request.files.map((file) => file.path)).toEqual(["Team/Weekly.md"]);
    });

    it("links the note chosen and opens it", async () => {
      const { request, onroute, vault } = await asked();
      request.onchoose(request.files[0]);
      await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("Team/Weekly.md", null));
      expect(vault.text("P/notes/_index.md")).toContain("Weekly");
    });
  });
});
