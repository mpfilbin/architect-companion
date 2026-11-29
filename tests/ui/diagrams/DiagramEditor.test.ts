// @vitest-environment jsdom
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { KrokiClient } from "../../../src/services/kroki";
import DiagramEditor from "../../../src/ui/diagrams/DiagramEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;

async function setup(file = "flow.puml", source = "@startuml\n@enduml\n", excalidraw = false) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(`P/diagrams/${file}`, source);
  (env.app as any).plugins = { getPlugin: (id: string) => (excalidraw && id === "obsidian-excalidraw-plugin" ? {} : null) };
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const doc = await project.store.readDiagram(file);
  const request = vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }));
  const plugin = { kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), request), openSettings: vi.fn() };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn() };
  const onclose = vi.fn();
  const target = render(DiagramEditor, { host, project, doc, onclose });
  return { env, project, target, onclose, request };
}

describe("DiagramEditor", () => {
  it("shows the title and type, and inserts two spaces for Tab", async () => {
    const { target } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("Flow");
    expect(target.textContent).toContain("PlantUML");
    const text = target.querySelector<HTMLElement>(".ac-source .cm-content")!;
    expect(text.getAttribute("aria-label")).toBe("Diagram source");
    text.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    expect(text.textContent!.startsWith("  @startuml")).toBe(true);
    expect(target.querySelector(".ac-source .ac-tok-meta")?.textContent).toBe("@startuml");
  });

  it("shows a change made on disk without saving it back", async () => {
    const { env, project, target } = await setup();
    await env.vault.seed("P/diagrams/flow.puml", "@startuml\nactor A\n@enduml\n");
    await project.reload();
    await vi.waitFor(() => expect(target.querySelector(".ac-source .cm-content")!.textContent).toBe("@startumlactor A@enduml"));
    expect(target.querySelector(".ac-banner")).toBeNull();
    expect(env.vault.text("P/diagrams/flow.puml")).toBe("@startuml\nactor A\n@enduml\n");
  });

  it("exports SVG into diagrams/exports, confirming a replace", async () => {
    const { env, target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Export diagram");
    expect([...settingNamed("Format").dropdowns[0].options.values()]).toEqual(["SVG (vector)", "PNG (image)"]);
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/exports/flow.puml.svg")).toBe("<svg/>"));
    expect(notices).toContain("Diagram exported");

    resetObsidianStandIn();
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    const exporting = settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.titleEl.textContent).toBe("Replace the existing export?"));
    await settingNamed("Replace").buttons[0].click(); // Cancel
    await exporting;
    expect(notices).not.toContain("Diagram exported");
  });

  it("deletes after confirmation", async () => {
    const { env, target, onclose } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals.at(-1)!.contentEl.textContent).toContain("The source file will be removed from the project folder.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(env.vault.text("P/diagrams/flow.puml")).toBeUndefined();
  });

  it("offers Open in Excalidraw only for .excalidraw with that plugin installed", async () => {
    const plain = await setup("board.excalidraw", "{}\n", false);
    expect(plain.target.querySelector(".ac-open-excalidraw")).toBeNull();
    const withPlugin = await setup("board.excalidraw", "{}\n", true);
    expect(withPlugin.target.querySelector(".ac-open-excalidraw")).not.toBeNull();
  });
});
