// @vitest-environment jsdom
import type { TFile } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import { EXCALIDRAW_PLUGIN_ID, excalidrawApi } from "../../src/services/excalidraw";
import { excalidrawPluginInstalled } from "../../src/ui/diagrams/excalidraw";
import { makeApp } from "../support/vault";

const file = { path: "P/sketches/map.excalidraw.md", name: "map.excalidraw.md" } as TFile;

function automate() {
  return {
    create: vi.fn(async (p: { filename: string; foldername: string }) => `${p.foldername}/${p.filename}.excalidraw.md`),
    createSVG: vi.fn(async () => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "10");
      return svg;
    }),
    createPNG: vi.fn(async () => ({ arrayBuffer: async () => new Uint8Array([1, 2]).buffer })),
    openFileInNewOrAdjacentLeaf: vi.fn(),
    destroy: vi.fn(),
  };
}

function withPlugin(ea: object | undefined) {
  const env = makeApp();
  (env.app as any).plugins = { getPlugin: (id: string) => (id === EXCALIDRAW_PLUGIN_ID ? { ea } : null) };
  return env;
}

function withFreshInstances() {
  const fresh = automate();
  const base = { ...automate(), getAPI: vi.fn(() => fresh) };
  return { env: withPlugin(base), base, fresh };
}

describe("excalidrawApi", () => {
  it("is null without the plugin", () => {
    expect(excalidrawApi(makeApp().app)).toBeNull();
    const env = makeApp();
    (env.app as any).plugins = { getPlugin: () => null };
    expect(excalidrawApi(env.app)).toBeNull();
    expect(excalidrawPluginInstalled(env.app)).toBe(false);
  });

  it("turns features off when the scripting functions are missing", () => {
    const api = excalidrawApi(withPlugin({}).app)!;
    expect(api.canCreate).toBe(false);
    expect(api.canExport).toBe(false);
    const full = excalidrawApi(withFreshInstances().env.app)!;
    expect(full.canCreate).toBe(true);
    expect(full.canExport).toBe(true);
    expect(excalidrawPluginInstalled(withPlugin({}).app)).toBe(true);
  });

  it("creates in the folder with a fresh instance, opening a new pane, and returns the path", async () => {
    const { env, base, fresh } = withFreshInstances();
    const path = await excalidrawApi(env.app)!.create("P/sketches", "context-map");
    expect(path).toBe("P/sketches/context-map.excalidraw.md");
    expect(fresh.create).toHaveBeenCalledWith({ filename: "context-map", foldername: "P/sketches", onNewPane: true });
    expect(base.create).not.toHaveBeenCalled();
    expect(fresh.destroy).toHaveBeenCalled();
  });

  it("exports SVG as text with the background and no theme", async () => {
    const { env, fresh } = withFreshInstances();
    const svg = await excalidrawApi(env.app)!.exportSvg(file);
    expect(svg).toContain("<svg");
    expect(fresh.createSVG).toHaveBeenCalledWith(file.path, true, { withBackground: true, withTheme: false });
    expect(fresh.destroy).toHaveBeenCalled();
  });

  it("exports PNG at scale 2, with or without the background", async () => {
    const { env, fresh } = withFreshInstances();
    const api = excalidrawApi(env.app)!;
    expect((await api.exportPng(file, false)).byteLength).toBe(2);
    expect(fresh.createPNG).toHaveBeenLastCalledWith(file.path, 2, { withBackground: true, withTheme: false });
    await api.exportPng(file, true);
    expect(fresh.createPNG).toHaveBeenLastCalledWith(file.path, 2, { withBackground: false, withTheme: false });
    expect(fresh.destroy).toHaveBeenCalled();
  });

  it("uses the base instance when getAPI is missing, without destroying it", async () => {
    const base = automate();
    await excalidrawApi(withPlugin(base).app)!.create("P/sketches", "x");
    expect(base.create).toHaveBeenCalled();
    expect(base.destroy).not.toHaveBeenCalled();
  });

  it("opens with Excalidraw when it returns a leaf, without a fallback tab", async () => {
    const { env, base } = withFreshInstances();
    base.openFileInNewOrAdjacentLeaf.mockReturnValue({ leaf: true });
    await excalidrawApi(env.app)!.open(file);
    expect(base.openFileInNewOrAdjacentLeaf).toHaveBeenCalledWith(file);
    expect(env.workspace.leaves).toHaveLength(0);
  });

  it("opens in a new Obsidian tab when Excalidraw returns no leaf or can't open", async () => {
    const { env, base } = withFreshInstances();
    base.openFileInNewOrAdjacentLeaf.mockReturnValue(null);
    await excalidrawApi(env.app)!.open(file);
    expect(base.openFileInNewOrAdjacentLeaf).toHaveBeenCalledWith(file);
    expect(env.workspace.leaves.at(-1).viewState).toEqual({ file: file.path });
    const plain = withPlugin({});
    await excalidrawApi(plain.app)!.open(file);
    expect(plain.workspace.leaves.at(-1).viewState).toEqual({ file: file.path });
  });

  it("never destroys the base instance when getAPI returns it, or returns a non-object", async () => {
    const base: any = automate();
    base.getAPI = vi.fn(() => base);
    await excalidrawApi(withPlugin(base).app)!.create("P/sketches", "x");
    expect(base.create).toHaveBeenCalled();
    expect(base.destroy).not.toHaveBeenCalled();
    base.getAPI = vi.fn(() => "nope");
    await excalidrawApi(withPlugin(base).app)!.create("P/sketches", "y");
    expect(base.destroy).not.toHaveBeenCalled();
  });

  it("checks the method on the instance actually used, and still destroys the fresh one", async () => {
    const fresh: any = automate();
    delete fresh.createSVG;
    const base = { ...automate(), getAPI: vi.fn(() => fresh) };
    const api = excalidrawApi(withPlugin(base).app)!;
    await expect(api.exportSvg(file)).rejects.toThrow("Excalidraw can't export drawings in this version.");
    expect(fresh.destroy).toHaveBeenCalledTimes(1);
    const noCreate: any = automate();
    delete noCreate.create;
    base.getAPI = vi.fn(() => noCreate);
    await expect(api.create("P/sketches", "x")).rejects.toThrow("Excalidraw can't create drawings in this version.");
    expect(noCreate.destroy).toHaveBeenCalledTimes(1);
  });

  it("destroys the fresh instance, not the base, when create rejects", async () => {
    const { env, base, fresh } = withFreshInstances();
    fresh.create.mockRejectedValue(new Error("boom"));
    await expect(excalidrawApi(env.app)!.create("P/sketches", "x")).rejects.toThrow("boom");
    expect(fresh.destroy).toHaveBeenCalledTimes(1);
    expect(base.destroy).not.toHaveBeenCalled();
  });

  it("refuses to create or export when the functions are missing", async () => {
    const api = excalidrawApi(withPlugin({}).app)!;
    await expect(api.create("P/sketches", "x")).rejects.toThrow("Excalidraw can't create drawings");
    await expect(api.exportSvg(file)).rejects.toThrow("Excalidraw can't export drawings");
  });
});
