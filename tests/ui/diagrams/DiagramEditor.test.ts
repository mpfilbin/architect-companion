// @vitest-environment jsdom
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mermaidStub, modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { KrokiClient } from "../../../src/services/kroki";
const outside = vi.hoisted(() => ({ save: null as null | ((request: unknown) => Promise<unknown>) }));
vi.mock("../../../src/services/save-outside", async (importOriginal) => ({ ...(await importOriginal<object>()), resolveSaveOutside: () => outside.save }));
import DiagramEditor from "../../../src/ui/diagrams/DiagramEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { stubCanvas } from "../../support/canvas";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => {
  resetObsidianStandIn();
  outside.save = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;

async function setup(file = "flow.puml", source = "@startuml\n@enduml\n") {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(`P/diagrams/${file}`, source);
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

  it("validates and formats on request, saving the result until the source changes again", async () => {
    const { env, target } = await setup("flow.dot", "digraph {\na\n}\n");
    click(target.querySelector<HTMLButtonElement>(".ac-validate")!);
    await vi.waitFor(() => expect(target.querySelector(".ac-check-result")?.textContent).toBe("Valid. Source formatted."));
    expect(target.querySelector(".ac-source .cm-content")!.textContent).toBe("digraph {  a}");
    await vi.waitFor(() => expect(env.vault.text("P/diagrams/flow.dot")).toBe("digraph {\n  a\n}\n"));

    target.querySelector<HTMLElement>(".ac-source .cm-content")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    expect(target.querySelector(".ac-check-result")).toBeNull();
  });

  it("removes a success message after a short delay, but keeps an error", async () => {
    const { target, request } = await setup("flow.dot", "digraph {\n}\n");
    const button = target.querySelector<HTMLButtonElement>(".ac-validate")!;
    const message = () => target.querySelector(".ac-check-result")?.textContent;
    vi.useFakeTimers();

    click(button);
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(message()).toBe("Valid. Already formatted.");
    expect(target.querySelector(".ac-check-result")?.getAttribute("role")).toBe("status");
    await vi.advanceTimersByTimeAsync(4000);
    flushSync();
    expect(message()).toBeUndefined();

    request.mockResolvedValue({ status: 400, text: "syntax error", arrayBuffer: enc("") });
    // The Kroki client caches good renders, so only changed source reaches the server again.
    target.querySelector<HTMLElement>(".ac-source .cm-content")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    flushSync();
    click(button);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(10_000);
    flushSync();
    expect(message()).toContain("syntax error");
    expect(target.querySelector(".ac-check-result")?.getAttribute("role")).toBe("alert");
  });

  it("saves a diagram outside the vault when asked, without a replace prompt or a project file", async () => {
    const save = vi.fn(async () => ({ status: "saved", path: "/Users/me/out/flow.puml.svg" }));
    outside.save = save;
    const { env, target } = await setup();
    await env.vault.seed("P/diagrams/exports/flow.puml.svg", "old");
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    settingNamed("Save to").dropdowns[0].change("outside");
    await settingNamed("Export").buttons[0].click();
    expect(save).toHaveBeenCalledWith({ defaultName: "diagrams/exports/flow.puml.svg", filters: [{ name: "SVG image", extensions: ["svg"] }], data: "<svg/>" });
    expect(notices).toContain("Saved to /Users/me/out/flow.puml.svg");
    expect(env.vault.text("P/diagrams/exports/flow.puml.svg")).toBe("old");
    expect(modals.map((m) => m.titleEl.textContent)).toEqual(["Export diagram"]);
  });

  it("keeps the dialog open when the Save dialog is cancelled, and nothing is written", async () => {
    outside.save = vi.fn(async () => ({ status: "cancelled" }));
    const { env, target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    settingNamed("Save to").dropdowns[0].change("outside");
    await settingNamed("Export").buttons[0].click();
    expect(modals[0].isOpen).toBe(true);
    expect(env.app.vault.getFileByPath("P/diagrams/exports/flow.puml.svg")).toBeNull();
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

  it("offers a Mermaid diagram a white PNG, preselected, and keeps a transparent one beside it", async () => {
    stubCanvas();
    const { env, target } = await setup("flow.mmd", "graph TD\n");
    const exported = (name: string) => env.app.vault.getFileByPath(`P/diagrams/exports/${name}`);

    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    const format = settingNamed("Format").dropdowns[0];
    expect([...format.options]).toEqual([["png", "PNG (image)"], ["png-transparent", "PNG (transparent)"], ["svg", "SVG (vector)"]]);
    expect(format.getValue()).toBe("png");
    await settingNamed("Export").buttons[0].click();
    expect(exported("flow.mmd.png")).not.toBeNull();

    resetObsidianStandIn();
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    settingNamed("Format").dropdowns[0].change("png-transparent");
    await settingNamed("Export").buttons[0].click();
    expect(exported("flow.mmd.transparent.png")).not.toBeNull();
    expect(exported("flow.mmd.png")).not.toBeNull();
    expect(modals.map((modal) => modal.titleEl.textContent)).toEqual(["Export diagram"]);
  });

  it("writes nothing when Mermaid cannot render", async () => {
    vi.spyOn(mermaidStub, "render").mockRejectedValue(new Error("Parse error"));
    const { env, target } = await setup("flow.mmd", "graph TD\n");
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    await settingNamed("Export").buttons[0].click();
    expect(notices).toContain("Parse error");
    expect(env.app.vault.getFileByPath("P/diagrams/exports/flow.mmd.png")).toBeNull();
  });

  it("deletes after confirmation", async () => {
    const { env, target, onclose } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals.at(-1)!.contentEl.textContent).toContain("The source file will be removed from the project folder.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(env.vault.text("P/diagrams/flow.puml")).toBeUndefined();
  });
});
