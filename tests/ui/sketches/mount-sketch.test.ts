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
    schema: { serialize: () => ({ schemaVersion: 2, sequences: {} }), validateRecord: vi.fn((_store: unknown, record: unknown) => record) },
    listen: vi.fn((listener: () => void, options?: { scope?: string }) => {
      if (options?.scope === "session") sessionListeners.push(listener);
      return () => {};
    }),
  },
  getViewportPageBounds: () => ({ center: viewCenter }),
  getCurrentPageId: () => "page:p",
  getShapeUtil: vi.fn((_type: string) => ({ getDefaultProps: () => ({ keep: "default" }) })),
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
  isShapeHidden: vi.fn((_id: string) => false),
  sideEffects: {
    registerBeforeCreateHandler: vi.fn(() => vi.fn()),
    registerAfterCreateHandler: vi.fn(() => vi.fn()),
    registerAfterChangeHandler: vi.fn(() => vi.fn()),
    registerOperationCompleteHandler: vi.fn(() => vi.fn()),
  },
  getSvgString: vi.fn(async () => ({ svg: "<svg/>" })),
  toImage: vi.fn(async () => ({ blob: new Blob([new Uint8Array([137, 80])]) })),
};

const tldrawProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }));
const counters = vi.hoisted(() => ({ shape: 0, binding: 0 }));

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
    createShapeId: () => `shape:${++counters.shape}`,
    createBindingId: () => `binding:${++counters.binding}`,
    getIndices: (n: number) => Array.from({ length: n }, (_, i) => `a${i + 1}`),
    b64Vecs: { encodePoints: () => "encoded" },
    inlineBase64AssetStore: { upload: vi.fn() },
    defaultHandleExternalTldrawContent: vi.fn(),
    getHashForString: (s: string) => s,
    atom: (_name: string, value: unknown) => ({ get: () => value }),
    getSnapshot: vi.fn(),
    loadSnapshot: vi.fn(),
    toRichText: (s: string) => s,
  };
});
vi.mock("../../../src/ui/sketches/react/assets", () => ({ TLDRAW_ASSET_URLS: {} }));
vi.mock("../../../src/ui/sketches/react/tldraw-css-text", () => ({ TLDRAW_CSS: "" }));

import { isValidStencilContent } from "../../../src/domain/stencils";
import { mountSketch } from "../../../src/ui/sketches/react/mountSketch";

beforeEach(() => {
  sessionListeners.length = 0;
  editor.getSelectedShapeIds.mockReturnValue([]);
  for (const mock of [editor.createAssets, editor.createShape, editor.select, editor.putExternalContent, editor.screenToPage, editor.markHistoryStoppingPoint]) mock.mockClear();
  editor.user.updateUserPreferences.mockReset();
  editor.getSvgString.mockClear();
  editor.toImage.mockClear();
  editor.isShapeHidden.mockImplementation(() => false);
  editor.getCurrentPageShapeIds.mockImplementation(() => new Set(["shape:a"]));
  for (const mock of Object.values(editor.sideEffects)) mock.mockClear();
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

describe("mountSketch links", () => {
  it("trusts only web and mail links, so a crafted file cannot launch an app link without the confirmation", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    await island.whenReady();
    expect(tldrawProps.last!.options).toEqual({ trustedLinkProtocols: ["http:", "https:", "mailto:"] });
    island.unmount();
  });
});

describe("mountSketch attribution", () => {
  it("gives tldraw no current user, so opening a sketch writes no user record into it", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    await island.whenReady();
    expect((tldrawProps.last!.users as { currentUser: { get(): unknown } }).currentUser.get()).toBeNull();
    island.unmount();
  });
});

describe("mountSketch stencils", () => {
  it("gives the editor stencil UI only when there is a panel to fill", async () => {
    const without = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    await without.whenReady();
    expect([tldrawProps.last!.components, tldrawProps.last!.children]).toEqual([undefined, [null, null]]);
    without.unmount();

    const withPanel = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {}, mountStencilPanel: () => () => {} });
    await withPanel.whenReady();
    expect(tldrawProps.last!.components).toHaveProperty("Toolbar");
    expect(tldrawProps.last!.children).toBeTruthy();
    withPanel.unmount();
  });
});

describe("mountSketch layers", () => {
  it("tells tldraw which shapes a hidden layer hides, in every editor, but gives the layer UI only to the one you draw in", async () => {
    const hidden = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    await hidden.whenReady();
    expect(typeof tldrawProps.last!.getShapeVisibility).toBe("function");
    expect(tldrawProps.last!.components).toBeUndefined();
    expect(editor.sideEffects.registerBeforeCreateHandler).not.toHaveBeenCalled();
    hidden.unmount();

    const drawing = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {}, layers: true });
    await drawing.whenReady();
    expect(tldrawProps.last!.components).toHaveProperty("Toolbar");
    expect(tldrawProps.last!.children).toBeTruthy();
    expect(editor.sideEffects.registerBeforeCreateHandler).toHaveBeenCalledTimes(1);
    expect(editor.sideEffects.registerOperationCompleteHandler).toHaveBeenCalledTimes(1);
    drawing.unmount();
  });

  it("leaves what a hidden layer holds out of the SVG and PNG exports, and exports nothing when everything is hidden", async () => {
    editor.getCurrentPageShapeIds.mockImplementation(() => new Set(["shape:a", "shape:b", "shape:c"]));
    editor.isShapeHidden.mockImplementation((id: string) => id === "shape:b");
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    await island.whenReady();
    await island.exportSvg();
    await island.exportPng(false);
    expect(editor.getSvgString.mock.calls[0][0]).toEqual(["shape:a", "shape:c"]);
    expect(editor.toImage.mock.calls[0][0]).toEqual(["shape:a", "shape:c"]);
    editor.isShapeHidden.mockImplementation(() => true);
    expect(await island.exportSvg()).toBeNull();
    expect(await island.exportPng(false)).toBeNull();
    island.unmount();
  });
});

describe("mountSketch license gate", () => {
  it("reports once when tldraw replaces the editor with its license gate", async () => {
    const el = document.createElement("div");
    const onLicenseBlocked = vi.fn();
    const island = mountSketch(el, { snapshot: null, onChange: () => {}, onLoadError: () => {}, onLicenseBlocked });
    await island.whenReady();
    const gate = document.createElement("div");
    gate.dataset.testid = "tl-license-expired";
    el.appendChild(document.createElement("div")).appendChild(gate);
    await vi.waitFor(() => expect(onLicenseBlocked).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 600));
    expect(onLicenseBlocked).toHaveBeenCalledTimes(1);
    expect(island.isReady()).toBe(false);
    island.unmount();
  });

  it("stops looking for the gate after 30 seconds, and when unmounted", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    try {
      const el = document.createElement("div");
      const onLicenseBlocked = vi.fn();
      const island = mountSketch(el, { snapshot: null, onChange: () => {}, onLoadError: () => {}, onLicenseBlocked });
      await island.whenReady();
      expect(vi.getTimerCount()).toBe(1);
      vi.advanceTimersByTime(30_000);
      expect(vi.getTimerCount()).toBe(0);
      const gate = document.createElement("div");
      gate.dataset.testid = "tl-license-expired";
      el.appendChild(gate);
      vi.advanceTimersByTime(1_000);
      expect(onLicenseBlocked).not.toHaveBeenCalled();
      island.unmount();

      const second = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
      await second.whenReady();
      second.unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("mountSketch updates before the editor has mounted", () => {
  it("applies a reload and a colour scheme that arrived first, once the editor is there", async () => {
    editor.clearHistory.mockClear();
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    expect(island.isReady()).toBe(false);
    island.update({ snapshot: null, colorScheme: "dark" });
    island.update({ colorScheme: "light" });
    await island.whenReady();
    // The newest value of each wins, and the reload that was dropped before is applied (it clears the undo history).
    expect(editor.user.updateUserPreferences).toHaveBeenCalledWith({ colorScheme: "light" });
    expect(editor.user.updateUserPreferences).not.toHaveBeenCalledWith({ colorScheme: "dark" });
    expect(editor.clearHistory).toHaveBeenCalled();
    island.unmount();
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
    expect(editor.getSvgString).toHaveBeenCalledWith(["shape:a"], { padding: 32, darkMode: false });
    island.unmount();
  });

  it("passes darkMode, scale and pixelRatio through to the PNG export, and keeps the PNG export's defaults without them", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    await island.whenReady();
    expect(new Uint8Array((await island.exportPng(false, { darkMode: false, scale: 1, pixelRatio: 2 }))!)).toEqual(new Uint8Array([137, 80]));
    expect(editor.toImage).toHaveBeenLastCalledWith(["shape:a"], { padding: 32, darkMode: false, format: "png", background: true, scale: 1, pixelRatio: 2 });
    await island.exportPng(true);
    expect(editor.toImage).toHaveBeenLastCalledWith(["shape:a"], { padding: 32, format: "png", background: false, scale: 2 });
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

describe("mountSketch building stencil content", () => {
  const spec = {
    shapes: [
      { key: "s0", type: "geo", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: null, props: { geo: "diamond", w: 100, h: 60, text: "Condition", color: "red" } },
      { key: "s1", type: "arrow", x: 10, y: 10, rotation: 0, opacity: 1, parentKey: null, props: { kind: "arc", start: { x: 0, y: 0 }, end: { x: 50, y: 0 }, bend: 0, text: "" } },
      { key: "s2", type: "group", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: null, props: {} },
      { key: "s3", type: "text", x: 5, y: 5, rotation: 0, opacity: 1, parentKey: "s2", props: { text: "Yes", size: "m" } },
      { key: "s4", type: "draw", x: 0, y: 0, rotation: 0, opacity: 1, parentKey: "s2", props: { points: [{ x: 0, y: 0 }, { x: 5, y: 5 }], isClosed: false } },
    ],
    bindings: [{ arrowKey: "s1", targetKey: "s0", terminal: "end" }],
  };

  it("completes descriptions into valid saved-shapes content, placing nothing", async () => {
    const island = await ready();
    const content = island.buildStencilContent(spec) as any;
    expect(isValidStencilContent(content)).toBe(true);
    expect(content.shapes).toHaveLength(5);
    const ids = content.shapes.map((s: any) => s.id);
    expect(new Set(ids).size).toBe(5);
    expect(content.shapes[0].props).toMatchObject({ keep: "default", geo: "diamond", richText: "Condition", color: "red" }); // defaults, then ours, text as rich text
    expect(content.shapes[0].props).not.toHaveProperty("text");
    expect(content.shapes.every((s: any) => s.parentId === "page:p" || ids.includes(s.parentId))).toBe(true);
    expect(content.shapes[3].parentId).toBe(ids[2]);
    expect(content.rootShapeIds).toEqual([ids[0], ids[1], ids[2]]);
    expect(content.bindings).toHaveLength(1);
    expect(content.bindings[0]).toMatchObject({ typeName: "binding", type: "arrow", fromId: ids[1], toId: ids[0], props: { terminal: "end", isPrecise: false, isExact: false } });
    expect(content.assets).toEqual([]);
    expect(content.schema).toEqual({ schemaVersion: 2, sequences: {} });
    expect(editor.createShape).not.toHaveBeenCalled();
    island.unmount();
  });
  it("gives null before the editor is ready, and when a shape type is unknown", async () => {
    const early = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    expect(early.buildStencilContent(spec)).toBeNull();
    const island = await ready();
    expect(island.buildStencilContent({ shapes: [{ ...spec.shapes[0], type: "nope" as never }], bindings: [] })).toBeNull();
    island.unmount();
  });

  it("checks every record against tldraw's schema, and gives null when one is refused", async () => {
    const island = await ready();
    editor.store.schema.validateRecord.mockClear();
    expect(island.buildStencilContent(spec)).not.toBeNull();
    expect(editor.store.schema.validateRecord).toHaveBeenCalledTimes(spec.shapes.length + spec.bindings.length);
    editor.store.schema.validateRecord.mockImplementationOnce(() => {
      throw new Error("Expected a non-zero positive number, got 0");
    });
    expect(island.buildStencilContent(spec)).toBeNull();
    island.unmount();
  });
  it("reports whether the editor is ready", async () => {
    const island = mountSketch(document.createElement("div"), { snapshot: null, onChange: () => {}, onLoadError: () => {} });
    expect(island.isReady()).toBe(false);
    await island.whenReady();
    expect(island.isReady()).toBe(true);
    island.unmount();
  });

  it("asks the editor for each shape's own defaults, not one type's for all", async () => {
    const island = await ready();
    editor.getShapeUtil.mockClear();
    expect(island.buildStencilContent(spec)).not.toBeNull();
    expect(editor.getShapeUtil.mock.calls.map((call) => call[0]).sort()).toEqual(["arrow", "draw", "geo", "group", "text"]);
    island.unmount();
  });
});
