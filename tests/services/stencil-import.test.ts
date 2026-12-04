// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { LIBRARY_LIMITS, NothingDrawableError, readLibraryItems } from "../../src/domain/excalidraw-library";
import { MAX_SVG_BYTES } from "../../src/domain/stencils";
import { importLibraryBoth, importLibraryFile, importLibraryShapes, importLibraryText, importSvgFiles, pickFiles, readLibraryFile, readSvgStencil } from "../../src/services/stencil-import";

afterEach(() => document.body.replaceChildren());

describe("stencil import", () => {
  it("reads an SVG's size from its attributes or its viewBox", () => {
    expect(readSvgStencil("a", '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"/>')).toMatchObject({ name: "a", width: 24, height: 12 });
    expect(readSvgStencil("b", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150"/>')).toMatchObject({ width: 300, height: 150 });
    expect(readSvgStencil("c", '<svg xmlns="http://www.w3.org/2000/svg"/>')).toMatchObject({ width: 800, height: 600 });
  });
  it("falls back to a default size for an absurd viewBox, so the stencil can be stored and read back", () => {
    expect(readSvgStencil("big", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1e999 10"/>')).toMatchObject({ width: 800, height: 600 });
  });
  it("rejects what is not an SVG", () => {
    expect(readSvgStencil("x", "<svg")).toBeNull();
    expect(readSvgStencil("x", "<html/>")).toBeNull();
  });
  it("imports SVG files, naming them after the file and reporting what it skipped", async () => {
    const ok = new File(['<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'], "Lambda.svg");
    const bad = new File(["<svg"], "bad.svg");
    const wrongType = new File(["x"], "notes.txt");
    const big = Object.defineProperty(new File(["<svg/>"], "big.svg"), "size", { value: MAX_SVG_BYTES + 1 });
    const { items, skipped } = await importSvgFiles([ok, bad, wrongType, big]);
    expect(items.map((i) => i.name)).toEqual(["Lambda"]);
    expect(skipped.map((s) => s.name)).toEqual(["bad.svg", "notes.txt", "big.svg"]);
  });
  it("cuts a long file name to 80 characters", async () => {
    const file = new File(['<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'], `${"x".repeat(100)}.svg`);
    expect((await importSvgFiles([file])).items[0].name).toHaveLength(80);
  });
  it("imports a library file, and refuses an oversized one", async () => {
    const text = JSON.stringify({ type: "excalidrawlib", version: 2, libraryItems: [{ id: "a", name: "Lambda", elements: [{ id: "r", type: "rectangle", x: 0, y: 0, width: 10, height: 10, angle: 0, strokeColor: "#000000", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", opacity: 100, groupIds: [], boundElements: null, isDeleted: false }] }] });
    expect((await importLibraryFile(new File([text], "aws.excalidrawlib"))).items.map((i) => i.name)).toEqual(["Lambda"]);
    await expect(importLibraryFile(Object.defineProperty(new File(["x"], "big.excalidrawlib"), "size", { value: LIBRARY_LIMITS.fileBytes + 1 }))).rejects.toThrow("too large");
  });
  it("picks files, and gives none back on cancel", async () => {
    const picking = pickFiles(".svg", true);
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.multiple).toBe(true);
    const file = new File(["x"], "a.svg");
    Object.defineProperty(input, "files", { value: [file] });
    input.dispatchEvent(new Event("change"));
    expect(await picking).toEqual([file]);
    const cancelled = pickFiles(".svg", false);
    document.querySelector<HTMLInputElement>('input[type="file"]')!.dispatchEvent(new Event("cancel"));
    expect(await cancelled).toEqual([]);
  });

  const el = (over = {}) => ({ id: "r", type: "rectangle", x: 0, y: 0, width: 10, height: 10, angle: 0, strokeColor: "#000000", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", opacity: 100, groupIds: [], boundElements: null, isDeleted: false, ...over });
  const libText = (...items: unknown[][]) => JSON.stringify({ type: "excalidrawlib", version: 1, library: items });
  const threeItems = libText([el()], [el({ type: "diamond" })], [el({ type: "image" })]);
  const validContent = { shapes: [], bindings: [], rootShapeIds: [], assets: [], schema: {} };

  it("reads a library file's text, refusing an oversized file", async () => {
    expect(await readLibraryFile(new File([threeItems], "a.excalidrawlib"))).toBe(threeItems);
    await expect(readLibraryFile(Object.defineProperty(new File(["x"], "big.excalidrawlib"), "size", { value: LIBRARY_LIMITS.fileBytes + 1 }))).rejects.toThrow("too large");
  });

  it("imports pictures from library text", () => {
    const { items, skipped } = importLibraryText(threeItems);
    expect(items.map((i) => [i.kind, i.name])).toEqual([["picture", "Item 1"], ["picture", "Item 2"]]);
    expect(skipped).toBe(1);
  });

  it("imports editable shapes through the editor, skipping and counting what it cannot build", () => {
    const island = { buildStencilContent: vi.fn(() => validContent) };
    const { items, skipped } = importLibraryShapes(threeItems, island);
    expect(items.map((i) => [i.kind, i.name])).toEqual([["shapes", "Item 1"], ["shapes", "Item 2"]]);
    expect(items[0]).toMatchObject({ content: validContent, width: expect.any(Number), height: expect.any(Number) });
    expect((items[0] as { thumbnail: string }).thumbnail).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(skipped).toBe(1);

    island.buildStencilContent.mockReturnValueOnce(null as never);
    expect(importLibraryShapes(threeItems, island)).toMatchObject({ skipped: 2 });
  });

  it("refuses editable shapes when nothing can be built, valid or small enough", () => {
    const island = { buildStencilContent: vi.fn((): unknown => null) };
    expect(() => importLibraryShapes(threeItems, island)).toThrow("nothing that can be drawn");
    island.buildStencilContent.mockReturnValue({ nope: true });
    expect(() => importLibraryShapes(threeItems, island)).toThrow("nothing that can be drawn");
    island.buildStencilContent.mockReturnValue({ ...validContent, pad: "x".repeat(2 * 1024 * 1024 + 1) });
    expect(() => importLibraryShapes(threeItems, island)).toThrow("nothing that can be drawn");
    expect(() => importLibraryShapes(libText([el({ type: "image" })]), { buildStencilContent: () => validContent })).toThrow("nothing that can be drawn");
  });

  it("makes a pair for each item built both ways, keyed by library position", () => {
    const island = { buildStencilContent: vi.fn(() => validContent) };
    const result = importLibraryBoth(threeItems, island);
    expect(result.items.map((i) => [i.name, i.kind, "pair" in i ? i.pair : undefined])).toEqual([
      ["Item 1", "picture", "p0"], ["Item 1", "shapes", "p0"], ["Item 2", "picture", "p1"], ["Item 2", "shapes", "p1"],
    ]);
    expect([result.stencils, result.pairs, result.total, result.skipped]).toEqual([2, 2, 3, 1]);
  });
  it("stores an item built one way only as a single, unpaired stencil", () => {
    const island = { buildStencilContent: vi.fn(() => validContent) };
    island.buildStencilContent.mockReturnValueOnce(null as never);
    const result = importLibraryBoth(threeItems, island);
    expect(result.items.map((i) => [i.name, i.kind, "pair" in i ? i.pair : undefined])).toEqual([
      ["Item 1", "picture", undefined], ["Item 2", "picture", "p1"], ["Item 2", "shapes", "p1"],
    ]);
    expect([result.stencils, result.pairs]).toEqual([2, 1]);
  });
  it("keeps going when one side builds nothing, and refuses only when neither does", () => {
    const none = { buildStencilContent: () => null };
    expect(importLibraryBoth(threeItems, none).items.map((i) => i.kind)).toEqual(["picture", "picture"]);
    expect(importLibraryBoth(threeItems, none).pairs).toBe(0);
    expect(() => importLibraryBoth(libText([el({ type: "image" })]), none)).toThrow("nothing that can be drawn");
  });
  it("imports from an already-read library without parsing it again", () => {
    const read = readLibraryItems(threeItems);
    const island = { buildStencilContent: vi.fn(() => validContent) };
    const parse = vi.spyOn(JSON, "parse");
    try {
      expect(importLibraryText(read).items).toHaveLength(2);
      expect(importLibraryShapes(read, island).items).toHaveLength(2);
      expect(importLibraryBoth(read, island).items).toHaveLength(4);
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }  });

  it("signals an empty side with one shared error type, whichever converter finds nothing", () => {
    const empty = libText([el({ type: "image" })]);
    const island = { buildStencilContent: () => validContent };
    expect(() => importLibraryText(empty)).toThrow(NothingDrawableError);
    expect(() => importLibraryShapes(empty, island)).toThrow(NothingDrawableError);
    expect(() => importLibraryBoth(empty, island)).toThrow(NothingDrawableError);
  });
});
