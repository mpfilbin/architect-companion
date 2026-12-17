// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { InMemoryFileSystem } from "../../support/doubles/InMemoryFileSystem";
import { RecordingContextMenus } from "../../support/doubles/RecordingContextMenus";
import { RecordingSketchCanvases } from "../../support/doubles/RecordingSketchCanvases";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { ProjectState } from "../../../src/ui/state";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { StencilStore } from "../../../src/storage/StencilStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { uiPortsContext } from "../../../src/ui/ports";
import SketchEditor from "../../../src/ui/sketches/SketchEditor.svelte";
import SketchesModule from "../../../src/ui/sketches/SketchesModule.svelte";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/sketches/s.tldr", "{}\n");
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const dialogs = new StubDialogs();
  const canvases = new RecordingSketchCanvases();
  const plugin = { settings: { tldrawLicenseKey: "" }, stencils: new StencilStore(new InMemoryFileSystem(), () => "Stencils") };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const context = uiPortsContext({ notifier: env.notifier, dialogs, settings: plugin as never, stencils: plugin.stencils, menus: new RecordingContextMenus(), sketchCanvases: canvases, externalSaver: null });
  return { env, project, dialogs, canvases, host, context };
}

describe("What the sketch screens ask of their dialogs", () => {
  describe("the sketch list", () => {
    it("opens the New sketch dialog with the folders and the chosen folder", async () => {
      const { project, dialogs, host, context } = await setup();
      const target = render(SketchesModule, { host, project, item: null, onroute: vi.fn() }, context);
      click(target.querySelector<HTMLButtonElement>(".ac-new-sketch, button[aria-label='New sketch']")!);
      expect(dialogs.newSketchForms.map((form) => form.folder)).toEqual([""]);
    });

    it("creates the sketch and opens it when the dialog submits", async () => {
      const { project, dialogs, host, context } = await setup();
      const onroute = vi.fn();
      const target = render(SketchesModule, { host, project, item: null, onroute }, context);
      click(target.querySelector<HTMLButtonElement>(".ac-new-sketch, button[aria-label='New sketch']")!);
      expect(await dialogs.newSketchForms[0]!.onsubmit("Context", "")).toBe(true);
      expect(onroute).toHaveBeenCalledWith("context.tldr");
    });
  });

  describe("the sketch editor", () => {
    const open = async () => {
      const ctx = await setup();
      const doc = await ctx.project.store.readSketch("s.tldr");
      render(SketchEditor, { host: ctx.host, project: ctx.project, doc, onclose: vi.fn() }, ctx.context);
      return ctx;
    };

    it("opens the export dialog from the canvas's menu, offering outside saves only where they work", async () => {
      const { dialogs, canvases } = await open();
      canvases.props.menu!.onExport();
      expect(dialogs.exportSketchForms).toHaveLength(1);
    });

    it("exports nothing for an empty canvas, and says so", async () => {
      const { dialogs, canvases, env } = await open();
      canvases.props.menu!.onExport();
      const notify = vi.spyOn(env.notifier, "notify");
      expect(await dialogs.exportSketchForms[0]!.onsubmit("svg", "project")).toBe(false);
      expect(notify).toHaveBeenCalledWith("Draw something before exporting.");
    });

    it("asks before deleting, and keeps the sketch when declined", async () => {
      const { dialogs, canvases, env } = await open();
      dialogs.confirmAnswer = false;
      canvases.props.menu!.onDelete();
      await vi.waitFor(() => expect(dialogs.confirmations.map((c) => c.title)).toEqual(["Delete this sketch?"]));
      expect(env.vault.getFileByPath("P/sketches/s.tldr")).not.toBeNull();
    });

    it("deletes the sketch when confirmed", async () => {
      const { dialogs, canvases, env } = await open();
      canvases.props.menu!.onDelete();
      await vi.waitFor(() => expect(env.vault.getFileByPath("P/sketches/s.tldr")).toBeNull());
      expect(dialogs.confirmations).toHaveLength(1);
    });
  });
});
