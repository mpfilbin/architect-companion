// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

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
vi.mock("../../../src/infrastructure/tldraw/assets", () => ({ TLDRAW_ASSET_URLS: {} }));
vi.mock("../../../src/infrastructure/tldraw/tldraw-css-text", () => ({ TLDRAW_CSS: "" }));

import { isValidStencilContent } from "../../../src/domain/stencils";
import { mountSketch } from "../../../src/infrastructure/tldraw/mountSketch";

type Options = Partial<Parameters<typeof mountSketch>[1]>;

/** Puts the shared stand-in editor back to a known state, as each island starts from. */
function resetEditor(): void {
  sessionListeners.length = 0;
  editor.getSelectedShapeIds.mockReturnValue([]);
  for (const mock of [editor.createAssets, editor.createShape, editor.select, editor.putExternalContent, editor.screenToPage, editor.markHistoryStoppingPoint, editor.clearHistory]) mock.mockClear();
  editor.user.updateUserPreferences.mockReset();
  editor.getSvgString.mockClear();
  editor.toImage.mockClear();
  editor.getShapeUtil.mockClear();
  editor.store.schema.validateRecord.mockClear();
  editor.isShapeHidden.mockImplementation(() => false);
  editor.getCurrentPageShapeIds.mockImplementation(() => new Set(["shape:a"]));
  for (const mock of Object.values(editor.sideEffects)) mock.mockClear();
}

/** An island that is torn down after the test; it may not be ready yet. */
function mounted(props: Options = {}, el: HTMLElement = document.createElement("div")) {
  resetEditor();
  const island = mountSketch(el, { snapshot: null, onChange: () => {}, onLoadError: () => {}, ...props });
  let unmounted = false;
  const unmount = () => {
    if (!unmounted) island.unmount();
    unmounted = true;
  };
  onTestFinished(unmount);
  return { island, el, unmount };
}

/** An island whose editor has mounted. */
async function ready(props: Options = {}) {
  const world = mounted(props);
  await world.island.whenReady();
  return world.island;
}

describe("The sketch island's license key", () => {
  it("hands the key to tldraw", async () => {
    await ready({ licenseKey: "tldraw-key" });
    expect(tldrawProps.last).toHaveProperty("licenseKey", "tldraw-key");
  });

  it.each([[undefined], [""]])("leaves the key undefined for %j, so tldraw behaves as before", async (licenseKey) => {
    await ready({ licenseKey });
    expect(tldrawProps.last!.licenseKey).toBeUndefined();
  });
});

describe("The sketch island's links", () => {
  it("trusts only web and mail links, so a crafted file cannot launch an app link without the confirmation", async () => {
    await ready();
    expect(tldrawProps.last!.options).toEqual({ trustedLinkProtocols: ["http:", "https:", "mailto:"] });
  });
});

describe("The sketch island's attribution", () => {
  it("gives tldraw no current user, so opening a sketch writes no user record into it", async () => {
    await ready();
    expect((tldrawProps.last!.users as { currentUser: { get(): unknown } }).currentUser.get()).toBeNull();
  });
});

describe("The sketch island's editor UI", () => {
  describe("without a stencil panel to fill", () => {
    it("gives the editor no custom components", async () => {
      await ready();
      expect(tldrawProps.last!.components).toBeUndefined();
    });

    it("gives it no stencil children", async () => {
      await ready();
      expect(tldrawProps.last!.children).toEqual([null, null]);
    });
  });

  describe("with a stencil panel to fill", () => {
    it("gives the editor a custom toolbar", async () => {
      await ready({ mountStencilPanel: () => () => {} });
      expect(tldrawProps.last!.components).toHaveProperty("Toolbar");
    });

    it("gives it stencil children", async () => {
      await ready({ mountStencilPanel: () => () => {} });
      expect(tldrawProps.last!.children).toBeTruthy();
    });
  });
});

describe("The sketch island's layers", () => {
  describe("in an editor that only shows", () => {
    it("tells tldraw which shapes a hidden layer hides", async () => {
      await ready();
      expect(typeof tldrawProps.last!.getShapeVisibility).toBe("function");
    });

    it("gives no layer UI", async () => {
      await ready();
      expect(tldrawProps.last!.components).toBeUndefined();
    });

    it("watches no shape creation", async () => {
      await ready();
      expect(editor.sideEffects.registerBeforeCreateHandler).not.toHaveBeenCalled();
    });
  });

  describe("in the editor you draw in", () => {
    it("tells tldraw which shapes a hidden layer hides", async () => {
      await ready({ layers: true });
      expect(typeof tldrawProps.last!.getShapeVisibility).toBe("function");
    });

    it("gives the layer UI", async () => {
      await ready({ layers: true });
      expect(tldrawProps.last!.components).toHaveProperty("Toolbar");
    });

    it("gives the layer children", async () => {
      await ready({ layers: true });
      expect(tldrawProps.last!.children).toBeTruthy();
    });

    it("watches shape creation once", async () => {
      await ready({ layers: true });
      expect(editor.sideEffects.registerBeforeCreateHandler).toHaveBeenCalledTimes(1);
    });

    it("watches for completed operations once", async () => {
      await ready({ layers: true });
      expect(editor.sideEffects.registerOperationCompleteHandler).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a layer is hidden", () => {
    const hiding = async () => {
      const island = await ready();
      editor.getCurrentPageShapeIds.mockImplementation(() => new Set(["shape:a", "shape:b", "shape:c"]));
      editor.isShapeHidden.mockImplementation((id: string) => id === "shape:b");
      return island;
    };

    it("leaves its shapes out of the SVG export", async () => {
      const island = await hiding();
      await island.exportSvg();
      expect(editor.getSvgString.mock.calls[0][0]).toEqual(["shape:a", "shape:c"]);
    });

    it("leaves its shapes out of the PNG export", async () => {
      const island = await hiding();
      await island.exportPng(false);
      expect(editor.toImage.mock.calls[0][0]).toEqual(["shape:a", "shape:c"]);
    });
  });

  describe("when everything is hidden", () => {
    const hidden = async () => {
      const island = await ready();
      editor.isShapeHidden.mockImplementation(() => true);
      return island;
    };

    it("exports no SVG", async () => {
      expect(await (await hidden()).exportSvg()).toBeNull();
    });

    it("exports no PNG", async () => {
      expect(await (await hidden()).exportPng(false)).toBeNull();
    });
  });
});

describe("The sketch island's license gate", () => {
  const gate = () => {
    const el = document.createElement("div");
    const blocked = document.createElement("div");
    blocked.dataset.testid = "tl-license-expired";
    return { el, blocked };
  };

  describe("when tldraw replaces the editor with its license gate", () => {
    const gated = async () => {
      const { el, blocked } = gate();
      const onLicenseBlocked = vi.fn();
      const { island } = mounted({ onLicenseBlocked }, el);
      await island.whenReady();
      el.appendChild(document.createElement("div")).appendChild(blocked);
      await vi.waitFor(() => expect(onLicenseBlocked).toHaveBeenCalled());
      return { island, onLicenseBlocked };
    };

    it("reports it", async () => {
      expect((await gated()).onLicenseBlocked).toHaveBeenCalledTimes(1);
    });

    it("reports it only once", async () => {
      const { onLicenseBlocked } = await gated();
      await new Promise((r) => setTimeout(r, 600));
      expect(onLicenseBlocked).toHaveBeenCalledTimes(1);
    });

    it("is no longer ready", async () => {
      expect((await gated()).island.isReady()).toBe(false);
    });
  });

  describe("while looking for the gate", () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] }));
    afterEach(() => vi.useRealTimers());

    const watching = async () => {
      const { el, blocked } = gate();
      const onLicenseBlocked = vi.fn();
      const world = mounted({ onLicenseBlocked }, el);
      await world.island.whenReady();
      return { ...world, blocked, onLicenseBlocked };
    };

    it("polls on one timer", async () => {
      await watching();
      expect(vi.getTimerCount()).toBe(1);
    });

    it("stops after 30 seconds", async () => {
      await watching();
      vi.advanceTimersByTime(30_000);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("no longer reports a gate that appears after that", async () => {
      const { el, blocked, onLicenseBlocked } = await watching();
      vi.advanceTimersByTime(30_000);
      el.appendChild(blocked);
      vi.advanceTimersByTime(1_000);
      expect(onLicenseBlocked).not.toHaveBeenCalled();
    });

    it("stops when unmounted", async () => {
      const { unmount } = await watching();
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe("The sketch island's updates before the editor has mounted", () => {
  const early = async () => {
    const { island } = mounted();
    const readyBefore = island.isReady();
    island.update({ snapshot: null, colorScheme: "dark" });
    island.update({ colorScheme: "light" });
    await island.whenReady();
    return { island, readyBefore };
  };

  it("is not ready at first", async () => {
    expect((await early()).readyBefore).toBe(false);
  });

  it("applies the newest colour scheme once the editor is there", async () => {
    await early();
    expect(editor.user.updateUserPreferences).toHaveBeenCalledWith({ colorScheme: "light" });
  });

  it("never applies the older colour scheme", async () => {
    await early();
    expect(editor.user.updateUserPreferences).not.toHaveBeenCalledWith({ colorScheme: "dark" });
  });

  it("applies the reload that was dropped before, which clears the undo history", async () => {
    await early();
    expect(editor.clearHistory).toHaveBeenCalled();
  });
});

describe("The sketch island's colour scheme", () => {
  describe("for an editor mount", () => {
    it("applies the scheme to tldraw's user preferences", async () => {
      await ready({ colorScheme: "dark" });
      await vi.waitFor(() => expect(editor.user.updateUserPreferences).toHaveBeenCalledWith({ colorScheme: "dark" }));
    });

    it("follows a later change", async () => {
      const island = await ready({ colorScheme: "dark" });
      await vi.waitFor(() => expect(editor.user.updateUserPreferences).toHaveBeenCalledWith({ colorScheme: "dark" }));
      island.update({ colorScheme: "light" });
      expect(editor.user.updateUserPreferences).toHaveBeenLastCalledWith({ colorScheme: "light" });
    });
  });

  describe("for a hidden export, which is given none", () => {
    const exporting = async () => {
      const island = await ready();
      await new Promise((r) => setTimeout(r, 0));
      return island;
    };

    it("leaves the shared user preferences alone", async () => {
      await exporting();
      expect(editor.user.updateUserPreferences).not.toHaveBeenCalled();
    });

    it("exports the SVG", async () => {
      expect(await (await exporting()).exportSvg({ darkMode: false })).toBe("<svg/>");
    });

    it("passes darkMode and padding to the SVG export", async () => {
      await (await exporting()).exportSvg({ darkMode: false });
      expect(editor.getSvgString).toHaveBeenCalledWith(["shape:a"], { padding: 32, darkMode: false });
    });
  });

  describe("the PNG export", () => {
    it("returns the image's bytes", async () => {
      const island = await ready();
      expect(new Uint8Array((await island.exportPng(false, { darkMode: false, scale: 1, pixelRatio: 2 }))!)).toEqual(new Uint8Array([137, 80]));
    });

    it("passes darkMode, scale and pixelRatio through", async () => {
      const island = await ready();
      await island.exportPng(false, { darkMode: false, scale: 1, pixelRatio: 2 });
      expect(editor.toImage).toHaveBeenLastCalledWith(["shape:a"], { padding: 32, darkMode: false, format: "png", background: true, scale: 1, pixelRatio: 2 });
    });

    it("keeps its defaults without them", async () => {
      const island = await ready();
      await island.exportPng(true);
      expect(editor.toImage).toHaveBeenLastCalledWith(["shape:a"], { padding: 32, format: "png", background: false, scale: 2 });
    });
  });
});

describe("The sketch island's stencils", () => {
  describe("when a picture is placed", () => {
    const placed = async (size = { width: 400, height: 200 }, at?: { x: number; y: number }) => {
      const island = await ready();
      const result = island.placePicture({ name: "A", svg: "<svg/>", ...size }, at);
      return { result, shape: editor.createShape.mock.calls[0][0] };
    };

    it("succeeds", async () => {
      expect((await placed()).result).toBe(true);
    });

    it("is an inline image asset", async () => {
      await placed();
      expect(editor.createAssets.mock.calls[0][0][0].props.src).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it("is at most 160 units on its longest side", async () => {
      const { shape } = await placed();
      expect([shape.props.w, shape.props.h]).toEqual([160, 80]);
    });

    it("is centered in the view", async () => {
      const { shape } = await placed();
      expect([shape.x + 80, shape.y + 40]).toEqual([viewCenter.x, viewCenter.y]);
    });

    it("is selected", async () => {
      await placed();
      expect(editor.select).toHaveBeenCalled();
    });

    describe("where it was dropped", () => {
      it("asks the editor for the page point", async () => {
        await placed({ width: 100, height: 50 }, { x: 10, y: 20 });
        expect(editor.screenToPage).toHaveBeenCalledWith({ x: 10, y: 20 });
      });

      it("centers it there", async () => {
        const { shape } = await placed({ width: 100, height: 50 }, { x: 10, y: 20 });
        expect([shape.x + 50, shape.y + 25]).toEqual([1010, 1020]);
      });
    });
  });

  describe("when saved shapes are placed", () => {
    const content = { shapes: [], assets: [{ props: { src: "data:image/png;base64,AA==" } }] };
    const placed = async () => {
      const island = await ready();
      const result = await island.placeShapes(content, { x: 1, y: 2 });
      return { result, call: editor.putExternalContent.mock.calls[0][0] as { type: string; point: unknown; content: typeof content } };
    };

    it("succeeds", async () => {
      expect((await placed()).result).toBe(true);
    });

    it("goes through the sanitised paste path, at the drop point", async () => {
      expect((await placed()).call).toMatchObject({ type: "tldraw", point: { x: 1001, y: 1002 } });
    });

    it("hands tldraw an equal copy of the content", async () => {
      expect((await placed()).call.content).toEqual(content);
    });

    // tldraw clones and mutates what it is given, so it must not be the caller's own (possibly reactive) object.
    it("hands tldraw a copy, not the caller's object", async () => {
      expect((await placed()).call.content).not.toBe(content);
    });

    it("copies the nested objects too", async () => {
      expect((await placed()).call.content.assets[0]).not.toBe(content.assets[0]);
    });

    it("reports false, without throwing, when tldraw refuses the shapes", async () => {
      const island = await ready();
      editor.putExternalContent.mockRejectedValueOnce(new Error("bad content"));
      expect(await island.placeShapes({ shapes: [] })).toBe(false);
    });
  });

  describe("when the selection is captured", () => {
    it("is null with nothing selected", async () => {
      expect(await (await ready()).captureSelection()).toBeNull();
    });

    describe("with something selected", () => {
      const captured = async () => {
        const island = await ready();
        editor.getSelectedShapeIds.mockReturnValue(["shape:a"]);
        return (await island.captureSelection())!;
      };

      it("holds the editor's content", async () => {
        expect((await captured()).content).toBe(editorContent);
      });

      it("has a PNG thumbnail", async () => {
        expect((await captured()).thumbnail).toMatch(/^data:image\/png;base64,/);
      });

      it("has the selection's size", async () => {
        const result = await captured();
        expect([result.width, result.height]).toEqual([50, 40]);
      });
    });
  });

  describe("when the selection changes", () => {
    it("reports each change once", async () => {
      const seen: boolean[] = [];
      await ready({ onSelectionChange: (has) => seen.push(has) });
      editor.getSelectedShapeIds.mockReturnValue(["shape:a"]);
      fireSessionChange();
      fireSessionChange();
      editor.getSelectedShapeIds.mockReturnValue([]);
      fireSessionChange();
      expect(seen).toEqual([true, false]);
    });
  });

  describe("before the editor is ready", () => {
    it("places no picture", () => {
      expect(mounted().island.placePicture({ name: "A", svg: "<svg/>", width: 1, height: 1 })).toBe(false);
    });

    it("places no shapes", async () => {
      expect(await mounted().island.placeShapes({})).toBe(false);
    });

    it("captures nothing", async () => {
      expect(await mounted().island.captureSelection()).toBeNull();
    });

    it("builds no stencil content", () => {
      expect(mounted().island.buildStencilContent({ shapes: [], bindings: [] })).toBeNull();
    });
  });
});

describe("The sketch island's readiness", () => {
  it("is not ready until the editor mounts", () => {
    expect(mounted().island.isReady()).toBe(false);
  });

  it("is ready once it has", async () => {
    expect((await ready()).isReady()).toBe(true);
  });
});

describe("Building stencil content in the sketch island", () => {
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
  const built = async () => {
    const island = await ready();
    const content = island.buildStencilContent(spec) as any;
    return { content, ids: content.shapes.map((s: any) => s.id) as string[] };
  };

  it("completes descriptions into valid saved-shapes content", async () => {
    expect(isValidStencilContent((await built()).content)).toBe(true);
  });

  it("makes a shape for each description", async () => {
    expect((await built()).content.shapes).toHaveLength(5);
  });

  it("gives each a distinct id", async () => {
    expect(new Set((await built()).ids).size).toBe(5);
  });

  it("starts each shape from the editor's defaults, then ours, with text as rich text", async () => {
    expect((await built()).content.shapes[0].props).toMatchObject({ keep: "default", geo: "diamond", richText: "Condition", color: "red" });
  });

  it("drops the plain text prop", async () => {
    expect((await built()).content.shapes[0].props).not.toHaveProperty("text");
  });

  it("parents every shape on the page or another shape", async () => {
    const { content, ids } = await built();
    expect(content.shapes.every((s: any) => s.parentId === "page:p" || ids.includes(s.parentId))).toBe(true);
  });

  it("parents a child on its group", async () => {
    const { content, ids } = await built();
    expect(content.shapes[3].parentId).toBe(ids[2]);
  });

  it("lists the top-level shapes as the roots", async () => {
    const { content, ids } = await built();
    expect(content.rootShapeIds).toEqual([ids[0], ids[1], ids[2]]);
  });

  it("makes one binding", async () => {
    expect((await built()).content.bindings).toHaveLength(1);
  });

  it("binds the arrow to its target", async () => {
    const { content, ids } = await built();
    expect(content.bindings[0]).toMatchObject({ typeName: "binding", type: "arrow", fromId: ids[1], toId: ids[0], props: { terminal: "end", isPrecise: false, isExact: false } });
  });

  it("holds no assets", async () => {
    expect((await built()).content.assets).toEqual([]);
  });

  it("carries the editor's schema", async () => {
    expect((await built()).content.schema).toEqual({ schemaVersion: 2, sequences: {} });
  });

  it("places nothing", async () => {
    await built();
    expect(editor.createShape).not.toHaveBeenCalled();
  });

  it("gives null when a shape type is unknown", async () => {
    const island = await ready();
    expect(island.buildStencilContent({ shapes: [{ ...spec.shapes[0], type: "nope" as never }], bindings: [] })).toBeNull();
  });

  it("asks the editor for each shape's own defaults, not one type's for all", async () => {
    await built();
    expect(editor.getShapeUtil.mock.calls.map((call) => call[0]).sort()).toEqual(["arrow", "draw", "geo", "group", "text"]);
  });

  describe("when every record is checked against tldraw's schema", () => {
    it("checks each shape and binding", async () => {
      await built();
      expect(editor.store.schema.validateRecord).toHaveBeenCalledTimes(spec.shapes.length + spec.bindings.length);
    });

    it("gives null when one is refused", async () => {
      const island = await ready();
      editor.store.schema.validateRecord.mockImplementationOnce(() => {
        throw new Error("Expected a non-zero positive number, got 0");
      });
      expect(island.buildStencilContent(spec)).toBeNull();
    });
  });
});
