// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in tldraw editor: records what the island does to user preferences and how it exports. */
const sessionListeners: (() => void)[] = [];
const fireSessionChange = () => sessionListeners.forEach((listener) => listener());
const viewCenter = { x: 500, y: 300 };
const editorContent = { shapes: [{ id: "shape:a" }] };

const editor = {
  store: {
    mergeRemoteChanges: (fn: () => void) => fn(),
    allRecords: () => [],
    remove: vi.fn(),
    listen: vi.fn((listener: () => void, options?: { scope?: string }) => {
      if (options?.scope === "session") sessionListeners.push(listener);
      return () => {};
    }),
  },
  getViewportPageBounds: () => ({ center: viewCenter }),
  screenToPage: vi.fn((point: { x: number; y: number }) => ({ x: point.x + 1000, y: point.y + 1000 })),
  getSelectedShapeIds: vi.fn((): string[] => []),
  getSelectionPageBounds: vi.fn(() => ({ w: 50, h: 40 })),
  getContentFromCurrentPage: vi.fn(() => editorContent),
  putExternalContent: vi.fn(async () => {}),
  createAssets: vi.fn(),
  createShape: vi.fn(),
  markHistoryStoppingPoint: vi.fn(),
  select: vi.fn(),
  user: { updateUserPreferences: vi.fn() },
  clearHistory: vi.fn(),
  registerExternalContentHandler: vi.fn(),
  registerExternalAssetHandler: vi.fn(),
  getCurrentPageShapeIds: vi.fn(() => new Set(["shape:a"])),
  getSvgString: vi.fn(async () => ({ svg: "<svg/>" })),
  toImage: vi.fn(async () => ({ blob: new Blob([new Uint8Array([137, 80])]) })),
};

const tldrawProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }));

vi.mock("tldraw", async () => {
  const { useEffect } = await import("react");
  return {
    Tldraw: (props: { onMount(editor: unknown): void }) => {
      tldrawProps.last = props as unknown as Record<string, unknown>;
      useEffect(() => void props.onMount(editor), []);
      return null;
    },
    EmbedShapeUtil: { configure: () => ({}) },
    AssetRecordType: { createId: (id?: string) => id ?? "asset:new" },
    createShapeId: () => "shape:new",
    inlineBase64AssetStore: { upload: vi.fn() },
    defaultHandleExternalTldrawContent: vi.fn(),
    getHashForString: (s: string) => s,
    getSnapshot: vi.fn(),
    loadSnapshot: vi.fn(),
    toRichText: (s: string) => s,
  };
});
vi.mock("../../../src/ui/sketches/react/assets", () => ({ TLDRAW_ASSET_URLS: {} }));
vi.mock("../../../src/ui/sketches/react/tldraw-css-text", () => ({ TLDRAW_CSS: "" }));

import { mountSketch } from "../../../src/ui/sketches/react/mountSketch";

beforeEach(() => {
  sessionListeners.length = 0;
  editor.getSelectedShapeIds.mockReturnValue([]);
  for (const mock of [editor.createAssets, editor.createShape, editor.select, editor.putExternalContent, editor.screenToPage, editor.markHistoryStoppingPoint]) mock.mockClear();
  editor.user.updateUserPreferences.mockReset();
  editor.getSvgString.mockClear();
  editor.toImage.mockClear();
});

describe("mountSketch license key", () => {
  it("hands the license key to tldraw", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, licenseKey: "tldraw-key", onChange: () => {}, onLoadError: () => {} });
    await island.whenReady();
    expect(tldrawProps.last).toHaveProperty("licenseKey", "tldraw-key");
    island.unmount();
  });

  it("leaves the key undefined when there is none, so tldraw behaves as before", async () => {
    for (const licenseKey of [undefined, ""]) {
      const island = mountSketch(document.createElement("div"), { snapshot: null, licenseKey, onChange: () => {}, onLoadError: () => {} });
      await island.whenReady();
      expect(tldrawProps.last!.licenseKey, String(licenseKey)).toBeUndefined();
      island.unmount();
    }
  });
});

describe("mountSketch colour scheme", () => {
  it("applies the colour scheme to tldraw's user preferences for an editor mount", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, colorScheme: "dark", onChange: () => {}, onLoadError: () => {} });
    await island.whenReady();
    await vi.waitFor(() => expect(editor.user.updateUserPreferences).toHaveBeenCalledWith({ colorScheme: "dark" }));
    island.update({ colorScheme: "light" });
    expect(editor.user.updateUserPreferences).toHaveBeenLastCalledWith({ colorScheme: "light" });
    island.unmount();
  });

  it("leaves the shared user preferences alone when no colour scheme is given (hidden export)", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    await island.whenReady();
    await new Promise((r) => setTimeout(r, 0));
    expect(editor.user.updateUserPreferences).not.toHaveBeenCalled();
    expect(await island.exportSvg({ darkMode: false })).toBe("<svg/>");
    expect(editor.getSvgString).toHaveBeenCalledWith(["shape:a"], { darkMode: false });
    island.unmount();
  });

  it("passes darkMode, scale and pixelRatio through to the PNG export, and keeps the PNG export's defaults without them", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    await island.whenReady();
    expect(new Uint8Array((await island.exportPng(false, { darkMode: false, scale: 1, pixelRatio: 2 }))!)).toEqual(new Uint8Array([137, 80]));
    expect(editor.toImage).toHaveBeenLastCalledWith(["shape:a"], { darkMode: false, format: "png", background: true, scale: 1, pixelRatio: 2 });
    await island.exportPng(true);
    expect(editor.toImage).toHaveBeenLastCalledWith(["shape:a"], { format: "png", background: false, scale: 2 });
    island.unmount();
  });
});

async function ready(props: Partial<Parameters<typeof mountSketch>[1]> = {}) {
  const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {}, ...props });
  await island.whenReady();
  return island;
}

describe("mountSketch stencils", () => {
  it("places a picture as an inline image asset, at most 160 units on its longest side, centered in the view", async () => {
    const island = await ready();
    expect(island.placePicture({ name: "A", svg: "<svg/>", width: 400, height: 200 })).toBe(true);
    const asset = editor.createAssets.mock.calls[0][0][0];
    expect(asset.props.src).toMatch(/^data:image\/svg\+xml;base64,/);
    const shape = editor.createShape.mock.calls[0][0];
    expect([shape.props.w, shape.props.h]).toEqual([160, 80]);
    expect([shape.x + 80, shape.y + 40]).toEqual([viewCenter.x, viewCenter.y]);
    expect(editor.select).toHaveBeenCalled();
    island.unmount();
  });

  it("places a picture where it was dropped", async () => {
    const island = await ready();
    island.placePicture({ name: "A", svg: "<svg/>", width: 100, height: 50 }, { x: 10, y: 20 });
    expect(editor.screenToPage).toHaveBeenCalledWith({ x: 10, y: 20 });
    const shape = editor.createShape.mock.calls[0][0];
    expect([shape.x + 50, shape.y + 25]).toEqual([1010, 1020]);
    island.unmount();
  });

  it("places saved shapes through the sanitised paste path, handing tldraw a plain copy", async () => {
    const island = await ready();
    const content = { shapes: [], assets: [{ props: { src: "data:image/png;base64,AA==" } }] };
    expect(await island.placeShapes(content, { x: 1, y: 2 })).toBe(true);
    const call = editor.putExternalContent.mock.calls[0][0];
    expect(call).toMatchObject({ type: "tldraw", point: { x: 1001, y: 1002 } });
    // tldraw clones and mutates what it is given, so it must not be the caller's own (possibly reactive) object.
    expect(call.content).toEqual(content);
    expect(call.content).not.toBe(content);
    expect(call.content.assets[0]).not.toBe(content.assets[0]);
    island.unmount();
  });

  it("reports false, without throwing, when tldraw refuses the shapes", async () => {
    const island = await ready();
    editor.putExternalContent.mockRejectedValueOnce(new Error("bad content"));
    expect(await island.placeShapes({ shapes: [] })).toBe(false);
    island.unmount();
  });

  it("captures the selection with a thumbnail and size", async () => {
    const island = await ready();
    expect(await island.captureSelection()).toBeNull();
    editor.getSelectedShapeIds.mockReturnValue(["shape:a"]);
    const captured = await island.captureSelection();
    expect(captured!.content).toBe(editorContent);
    expect(captured!.thumbnail).toMatch(/^data:image\/png;base64,/);
    expect([captured!.width, captured!.height]).toEqual([50, 40]);
    island.unmount();
  });

  it("reports selection changes", async () => {
    const seen: boolean[] = [];
    const island = await ready({ onSelectionChange: (has) => seen.push(has) });
    editor.getSelectedShapeIds.mockReturnValue(["shape:a"]);
    fireSessionChange();
    fireSessionChange();
    editor.getSelectedShapeIds.mockReturnValue([]);
    fireSessionChange();
    expect(seen).toEqual([true, false]);
    island.unmount();
  });

  it("does nothing before the editor is ready", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    expect(island.placePicture({ name: "A", svg: "<svg/>", width: 1, height: 1 })).toBe(false);
    expect(await island.placeShapes({})).toBe(false);
    expect(await island.captureSelection()).toBeNull();
    island.unmount();
  });
});
