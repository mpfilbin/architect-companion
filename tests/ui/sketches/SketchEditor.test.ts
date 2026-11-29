// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

let props: { onChange(s: unknown): void; onLoadError(): void; licenseKey?: string } | null = null;
const island = {
  update: vi.fn(),
  exportSvg: vi.fn(async (): Promise<string | null> => "<svg/>"),
  exportPng: vi.fn(async (): Promise<ArrayBuffer | null> => new Uint8Array([1]).buffer),
  unmount: vi.fn(),
};
vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({
  mountSketch: (_el: HTMLElement, p: typeof props) => {
    props = p;
    return island;
  },
}));
const { default: SketchEditor } = await import("../../../src/ui/sketches/SketchEditor.svelte");

beforeEach(() => {
  resetObsidianStandIn();
  vi.clearAllMocks();
  props = null;
});
afterEach(() => vi.useRealTimers());

async function setup(initial = "{}\n", licenseKey = "") {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/sketches/s.tldr", initial);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const doc = await project.store.readSketch("s.tldr");
  const host = { app: env.app, plugin: { settings: { tldrawLicenseKey: licenseKey } }, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onclose = vi.fn();
  const target = render(SketchEditor, { host, project, doc, onclose });
  return { env, target, onclose, project };
}

describe("SketchEditor", () => {
  it("mounts tldraw with the license key from the plugin settings", async () => {
    await setup("{}\n", "tldraw-key");
    expect(props!.licenseKey).toBe("tldraw-key");
    unmountAll();
  });

  it("autosaves canvas changes and flushes on unmount", async () => {
    vi.useFakeTimers();
    const { env } = await setup();
    props!.onChange({ document: { n: 1 } });
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(env.vault.text("P/sketches/s.tldr")).toContain('"n": 1'));
    props!.onChange({ document: { n: 2 } });
    unmountAll();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/s.tldr")).toContain('"n": 2'));
    expect(island.unmount).toHaveBeenCalled();
  });

  it("shows the load error, then asks before replacing an unreadable file; declining pauses saving", async () => {
    vi.useFakeTimers();
    const { env, target } = await setup("{broken");
    expect(target.querySelector(".ac-sketch-problem")?.textContent).toContain("This sketch file could not be opened. A blank canvas is shown instead.");
    props!.onChange({ document: {} });
    await vi.advanceTimersByTimeAsync(700);
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Replace this sketch?"));
    expect(modals.at(-1)!.contentEl.textContent).toContain("This sketch couldn't be read. Saving will replace it with the current canvas.");
    await settingNamed("Replace").buttons[0].click(); // Cancel
    await vi.waitFor(() => expect(target.querySelector(".ac-sketch-blocked")?.textContent).toContain("Changes to this sketch aren't being saved."));
    expect(env.vault.text("P/sketches/s.tldr")).toBe("{broken");
    click(target.querySelector<HTMLButtonElement>(".ac-save-anyway")!);
    await vi.waitFor(() => expect(env.vault.text("P/sketches/s.tldr")).toContain('"document"'));
  });

  it("exports SVG and PNG into sketches/exports, refusing an empty page", async () => {
    const { env, target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Export sketch");
    expect([...settingNamed("Format").dropdowns[0].options.values()]).toEqual(["SVG (vector)", "PNG (white background)", "PNG (transparent)"]);
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/exports/s.tldr.svg")).toBe("<svg/>"));
    expect(notices).toContain("Sketch exported");

    resetObsidianStandIn();
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    settingNamed("Format").dropdowns[0].change("png-transparent");
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.binary("P/sketches/exports/s.tldr.transparent.png")).toBeDefined());
    expect(island.exportPng).toHaveBeenCalledWith(true);

    resetObsidianStandIn();
    island.exportSvg.mockResolvedValueOnce(null);
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    settingNamed("Format").dropdowns[0].change("svg");
    const exporting = settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("Replace the existing export?"));
    await settingNamed("Replace").buttons[1].click();
    await exporting;
    expect(notices).toContain("Draw something before exporting.");
  });

  it("deletes after confirmation", async () => {
    const { env, target, onclose } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this sketch?");
    expect(modals.at(-1)!.contentEl.textContent).toContain("The sketch file will be removed from the project folder.");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(onclose).toHaveBeenCalled());
    expect(env.vault.text("P/sketches/s.tldr")).toBeUndefined();
  });

  it("reloads the canvas when the file changes on disk and the canvas is clean", async () => {
    const { env, project } = await setup();
    await env.vault.seed("P/sketches/s.tldr", '{\n  "document": {\n    "n": 5\n  }\n}\n');
    await project.reload();
    await vi.waitFor(() => expect(island.update).toHaveBeenCalledWith({ snapshot: { document: { n: 5 } } }));
  });
});
