// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** A stand-in tldraw editor: records what the island does to user preferences and how it exports. */
const editor = {
  store: { mergeRemoteChanges: (fn: () => void) => fn(), allRecords: () => [], remove: vi.fn(), listen: vi.fn(() => () => {}) },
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
    AssetRecordType: { createId: (id: string) => id },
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
