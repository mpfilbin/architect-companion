// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { makeApp } from "../../support/vault";
import { render, unmountAll } from "../../support/svelte";

const island = { update: vi.fn(), exportSvg: vi.fn(), exportPng: vi.fn(), placePicture: vi.fn(), placeShapes: vi.fn(), captureSelection: vi.fn(), unmount: vi.fn() };
const mountSketch = vi.fn(() => island);
vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({ mountSketch: (...args: unknown[]) => mountSketch(...(args as [])) }));

const { default: SketchHost } = await import("../../../src/ui/sketches/SketchHost.svelte");

beforeEach(() => {
  resetObsidianStandIn();
  vi.clearAllMocks();
  document.body.classList.remove("theme-dark");
});

describe("SketchHost", () => {
  it("mounts the island with the snapshot and theme, follows css-change, and unmounts", () => {
    const env = makeApp();
    const onready = vi.fn();
    render(SketchHost, { app: env.app, snapshot: { document: {} }, onchange: vi.fn(), onloaderror: vi.fn(), onready });
    expect(mountSketch).toHaveBeenCalledTimes(1);
    expect((mountSketch.mock.calls[0] as unknown[])[1]).toMatchObject({ snapshot: { document: {} }, colorScheme: "light" });
    expect(onready).toHaveBeenCalledWith(island);
    document.body.classList.add("theme-dark");
    env.workspace.trigger("css-change");
    expect(island.update).toHaveBeenCalledWith({ colorScheme: "dark" });
    unmountAll();
    expect(island.unmount).toHaveBeenCalledTimes(1);
    env.workspace.trigger("css-change");
    expect(island.update).toHaveBeenCalledTimes(1);
  });

  it("passes selection changes on", () => {
    const env = makeApp();
    const onselectionchange = vi.fn();
    render(SketchHost, { app: env.app, snapshot: null, onchange: vi.fn(), onloaderror: vi.fn(), onready: vi.fn(), onselectionchange });
    ((mountSketch.mock.calls[0] as unknown[])[1] as { onSelectionChange(has: boolean): void }).onSelectionChange(true);
    expect(onselectionchange).toHaveBeenCalledWith(true);
    unmountAll();
  });

  it("offers the editor's stencil panel to whoever fills it", () => {
    const env = makeApp();
    const mountstencilpanel = vi.fn();
    render(SketchHost, { app: env.app, snapshot: null, onchange: vi.fn(), onloaderror: vi.fn(), onready: vi.fn(), mountstencilpanel });
    expect((mountSketch.mock.calls[0] as unknown[])[1]).toMatchObject({ mountStencilPanel: mountstencilpanel });
    unmountAll();
  });

  it("mounts the island with the tldraw license key", () => {
    const env = makeApp();
    render(SketchHost, { app: env.app, snapshot: null, licenseKey: "tldraw-key", onchange: vi.fn(), onloaderror: vi.fn(), onready: vi.fn() });
    expect((mountSketch.mock.calls[0] as unknown[])[1]).toMatchObject({ licenseKey: "tldraw-key" });
    unmountAll();
  });

  it("hands the editor's menu actions to the island", () => {
    const env = makeApp();
    const menu = { onExport: vi.fn(), onDelete: vi.fn() };
    render(SketchHost, { app: env.app, snapshot: null, onchange: vi.fn(), onloaderror: vi.fn(), onready: vi.fn(), menu });
    expect((mountSketch.mock.calls[0] as unknown[])[1]).toMatchObject({ menu });
    unmountAll();
  });
});
