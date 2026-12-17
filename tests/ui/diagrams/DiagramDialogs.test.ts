// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { KrokiClient } from "../../../src/infrastructure/obsidian/kroki";
import { ProjectStore } from "../../../src/storage/ProjectStore";
const outside = vi.hoisted(() => ({ save: null as null | ((request: unknown) => Promise<unknown>) }));
import DiagramEditor from "../../../src/ui/diagrams/DiagramEditor.svelte";
import DiagramsModule from "../../../src/ui/diagrams/DiagramsModule.svelte";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ObsidianDiagramTools } from "../../../src/infrastructure/obsidian/ObsidianDiagramTools";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingContextMenus } from "../../support/doubles/RecordingContextMenus";
import { RecordingMarkdownPreview } from "../../support/doubles/RecordingMarkdownPreview";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { RecordingSourceEditors } from "../../support/doubles/RecordingSourceEditors";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
const SOURCE = "@startuml\n@enduml\n";

async function world(file = "flow.puml", source = SOURCE) {
  outside.save = null;
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(`P/diagrams/${file}`, source);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }));
  const plugin = {
    kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request),
    settings: { diagramEditorLayout: "beside", diagramEditorSplit: { beside: 0.5, below: 0.5 } },
    saveSettings: vi.fn(async () => {}),
  };
  const dialogs = new StubDialogs();
  const notifier = new RecordingNotifier();
  const menus = new RecordingContextMenus();
  const context = uiPortsContext({
    notifier,
    dialogs,
    menus,
    markdown: new RecordingMarkdownPreview(),
    sourceEditors: new RecordingSourceEditors(),
    renderer: plugin as never,
    settings: plugin as never,
    settingsPage: { open: vi.fn() },
    diagramTools: new ObsidianDiagramTools(plugin.kroki),
    externalSaver: outside.save as never,
  });
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  return { env, project, plugin, dialogs, notifier, menus, context, host };
}

async function editor(file = "flow.puml", source = SOURCE) {
  const w = await world(file, source);
  const doc = await w.project.store.readDiagram(file);
  const onclose = vi.fn();
  const target = render(DiagramEditor, { host: w.host, project: w.project, doc, onclose }, w.context);
  const choose = (entry: string) => {
    click(target.querySelector<HTMLButtonElement>(".ac-menu-diagram")!);
    w.menus.choose(entry);
  };
  return { ...w, target, onclose, choose };
}

describe("What the diagram editor asks of its dialogs", () => {
  describe("when Delete diagram is chosen", () => {
    it("asks first, saying the source file goes", async () => {
      const { choose, dialogs } = await editor();
      choose("Delete diagram…");
      await vi.waitFor(() => expect(dialogs.confirmations).toHaveLength(1));
      expect(dialogs.confirmations[0]).toEqual({ title: "Delete this diagram?", message: "The source file will be removed from the project folder.", confirmText: "Delete" });
    });

    it("removes the file and closes when confirmed", async () => {
      const { choose, onclose, env } = await editor();
      choose("Delete diagram…");
      await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
      expect(env.vault.getFileByPath("P/diagrams/flow.puml")).toBeNull();
    });

    it("keeps the file when declined", async () => {
      const { choose, dialogs, onclose, env } = await editor();
      dialogs.confirmAnswer = false;
      choose("Delete diagram…");
      await vi.waitFor(() => expect(dialogs.confirmations).toHaveLength(1));
      expect([env.vault.getFileByPath("P/diagrams/flow.puml") !== null, onclose.mock.calls.length]).toEqual([true, 0]);
    });
  });

  describe("when Export is chosen", () => {
    it.each([["flow.puml", "plantuml"], ["flow.mmd", "mermaid"]])("opens the export dialog for %s", async (file, type) => {
      const { choose, dialogs } = await editor(file, type === "mermaid" ? "graph TD\n" : SOURCE);
      choose("Export…");
      expect(dialogs.exportDiagramForms.map((form) => form.type)).toEqual([type]);
    });

    it("offers no outside choice where it cannot work", async () => {
      const { choose, dialogs } = await editor();
      choose("Export…");
      expect(dialogs.exportDiagramForms[0].saveOutside).toBe(false);
    });

    it("writes the export into the project", async () => {
      const { choose, dialogs, env, notifier } = await editor();
      choose("Export…");
      const ok = await dialogs.exportDiagramForms[0].onsubmit("svg", "project");
      expect([ok, env.vault.text("P/diagrams/exports/flow.puml.svg"), notifier.messages]).toEqual([true, "<svg/>", ["Diagram exported"]]);
    });

    it("asks before replacing an export that is there", async () => {
      const { choose, dialogs, env } = await editor();
      await env.vault.seed("P/diagrams/exports/flow.puml.svg", "old");
      choose("Export…");
      await dialogs.exportDiagramForms[0].onsubmit("svg", "project");
      expect(dialogs.confirmations[0]).toEqual({ title: "Replace the existing export?", message: "diagrams/exports/flow.puml.svg already exists.", confirmText: "Replace" });
    });

    it("leaves the export alone, and the dialog open, when replacing is declined", async () => {
      const { choose, dialogs, env } = await editor();
      await env.vault.seed("P/diagrams/exports/flow.puml.svg", "old");
      dialogs.confirmAnswer = false;
      choose("Export…");
      expect([await dialogs.exportDiagramForms[0].onsubmit("svg", "project"), env.vault.text("P/diagrams/exports/flow.puml.svg")]).toEqual([false, "old"]);
    });
  });
});

describe("What the diagrams module asks of its dialogs", () => {
  const module = async () => {
    const w = await world();
    const onroute = vi.fn();
    const target = render(DiagramsModule, { host: w.host, project: w.project, item: null, onroute }, w.context);
    click(target.querySelector<HTMLButtonElement>(".ac-new-diagram")!);
    return { ...w, onroute, form: w.dialogs.newDiagramForms[0] };
  };

  it("offers the diagrams' folders, from the top level", async () => {
    const { form } = await module();
    expect([form.folders, form.folder]).toEqual([[], ""]);
  });

  it("creates the diagram and opens it", async () => {
    const { form, onroute, env } = await module();
    const ok = await form.onsubmit("Checkout", "mermaid", "", "");
    expect([ok, onroute.mock.calls.at(-1)?.[0], env.vault.getFileByPath("P/diagrams/checkout.mmd") !== null]).toEqual([true, "checkout.mmd", true]);
  });

  it("keeps the form open when the diagram cannot be created", async () => {
    const { form } = await module();
    expect(await form.onsubmit("  ", "mermaid", "", "")).toBe(false);
  });
});
