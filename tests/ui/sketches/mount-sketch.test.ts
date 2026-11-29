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
};

vi.mock("tldraw", async () => {
  const { useEffect } = await import("react");
  return {
    Tldraw: (props: { onMount(editor: unknown): void }) => {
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
});
