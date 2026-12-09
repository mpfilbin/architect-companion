// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { LIBRARY_LIMITS, NothingDrawableError, readLibraryItems } from "../../src/domain/excalidraw-library";
import { MAX_SVG_BYTES } from "../../src/domain/stencils";
import { importLibraryBoth, importLibraryFile, importLibraryShapes, importLibraryText, importSvgFiles, pickFiles, readLibraryFile, readSvgStencil } from "../../src/services/stencil-import";

const SVG = (attributes: string) => `<svg xmlns="http://www.w3.org/2000/svg"${attributes}/>`;
const el = (over = {}) => ({ id: "r", type: "rectangle", x: 0, y: 0, width: 10, height: 10, angle: 0, strokeColor: "#000000", backgroundColor: "transparent", fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", opacity: 100, groupIds: [], boundElements: null, isDeleted: false, ...over });
const libText = (...items: unknown[][]) => JSON.stringify({ type: "excalidrawlib", version: 1, library: items });
const threeItems = () => libText([el()], [el({ type: "diamond" })], [el({ type: "image" })]);
const onlyImage = () => libText([el({ type: "image" })]);
const validContent = { shapes: [], bindings: [], rootShapeIds: [], assets: [], schema: {} };
const building = () => ({ buildStencilContent: vi.fn((): unknown => validContent) });
const oversized = (name: string, limit: number) => Object.defineProperty(new File(["x"], name), "size", { value: limit + 1 });

describe("Reading an SVG stencil", () => {
  describe("when the SVG has a width and height", () => {
    it("reads the size from the attributes", () => {
      expect(readSvgStencil("a", SVG(' width="24" height="12"'))).toMatchObject({ name: "a", width: 24, height: 12 });
    });
  });

  describe("when the SVG has only a viewBox", () => {
    it("reads the size from the viewBox", () => {
      expect(readSvgStencil("b", SVG(' viewBox="0 0 300 150"'))).toMatchObject({ width: 300, height: 150 });
    });
  });

  describe("when the SVG has no size", () => {
    it("is 800 by 600", () => {
      expect(readSvgStencil("c", SVG(""))).toMatchObject({ width: 800, height: 600 });
    });
  });

  describe("when the viewBox is absurd", () => {
    it("falls back to the default size, so the stencil can be stored and read back", () => {
      expect(readSvgStencil("big", SVG(' viewBox="0 0 1e999 10"'))).toMatchObject({ width: 800, height: 600 });
    });
  });

  describe("when the text is not an SVG", () => {
    it.each(["<svg", "<html/>"])("rejects %s", (text) => {
      expect(readSvgStencil("x", text)).toBeNull();
    });
  });
});

describe("Importing SVG files", () => {
  describe("when some files are not usable", () => {
    const imported = () => importSvgFiles([
      new File([SVG(' width="1" height="1"')], "Lambda.svg"),
      new File(["<svg"], "bad.svg"),
      new File(["x"], "notes.txt"),
      Object.defineProperty(new File(["<svg/>"], "big.svg"), "size", { value: MAX_SVG_BYTES + 1 }),
    ]);

    it("imports the good file, naming it after the file", async () => {
      expect((await imported()).items.map((i) => i.name)).toEqual(["Lambda"]);
    });

    it("reports what it skipped", async () => {
      expect((await imported()).skipped.map((s) => s.name)).toEqual(["bad.svg", "notes.txt", "big.svg"]);
    });
  });

  describe("when a file name is long", () => {
    it("cuts the name to 80 characters", async () => {
      const file = new File([SVG(' width="1" height="1"')], `${"x".repeat(100)}.svg`);
      expect((await importSvgFiles([file])).items[0].name).toHaveLength(80);
    });
  });
});

describe("Importing a library file", () => {
  const library = JSON.stringify({ type: "excalidrawlib", version: 2, libraryItems: [{ id: "a", name: "Lambda", elements: [el({ strokeWidth: 1 })] }] });

  it("imports its items by name", async () => {
    expect((await importLibraryFile(new File([library], "aws.excalidrawlib"))).items.map((i) => i.name)).toEqual(["Lambda"]);
  });

  it("refuses an oversized file", async () => {
    await expect(importLibraryFile(oversized("big.excalidrawlib", LIBRARY_LIMITS.fileBytes))).rejects.toThrow("too large");
  });
});

describe("Reading a library file's text", () => {
  it("returns the text", async () => {
    expect(await readLibraryFile(new File([threeItems()], "a.excalidrawlib"))).toBe(threeItems());
  });

  it("refuses an oversized file", async () => {
    await expect(readLibraryFile(oversized("big.excalidrawlib", LIBRARY_LIMITS.fileBytes))).rejects.toThrow("too large");
  });
});

describe("Picking files", () => {
  afterEach(() => document.body.replaceChildren());

  describe("when the user chooses files", () => {
    const pick = () => {
      const picking = pickFiles(".svg", true);
      const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
      const file = new File(["x"], "a.svg");
      Object.defineProperty(input, "files", { value: [file] });
      input.dispatchEvent(new Event("change"));
      return { input, file, picking };
    };

    it("allows several files when asked", () => {
      expect(pick().input.multiple).toBe(true);
    });

    it("gives back the files", async () => {
      const { file, picking } = pick();
      expect(await picking).toEqual([file]);
    });
  });

  describe("when the user cancels", () => {
    it("gives back no files", async () => {
      const cancelled = pickFiles(".svg", false);
      document.querySelector<HTMLInputElement>('input[type="file"]')!.dispatchEvent(new Event("cancel"));
      expect(await cancelled).toEqual([]);
    });
  });
});

describe("Importing pictures from library text", () => {
  const imported = () => importLibraryText(threeItems());

  it("imports each drawable item as a picture, named by position", () => {
    expect(imported().items.map((i) => [i.kind, i.name])).toEqual([["picture", "Item 1"], ["picture", "Item 2"]]);
  });

  it("counts the item with nothing drawable as skipped", () => {
    expect(imported().skipped).toBe(1);
  });
});

describe("Importing editable shapes", () => {
  describe("when the editor builds content for each drawable item", () => {
    const imported = () => importLibraryShapes(threeItems(), building());

    it("imports each as saved shapes, named by position", () => {
      expect(imported().items.map((i) => [i.kind, i.name])).toEqual([["shapes", "Item 1"], ["shapes", "Item 2"]]);
    });

    it("keeps the content and gives a size", () => {
      expect(imported().items[0]).toMatchObject({ content: validContent, width: expect.any(Number), height: expect.any(Number) });
    });

    it("gives a thumbnail as an SVG data URL", () => {
      expect((imported().items[0] as { thumbnail: string }).thumbnail).toMatch(/^data:image\/svg\+xml;base64,/);
    });

    it("counts the item with nothing drawable as skipped", () => {
      expect(imported().skipped).toBe(1);
    });
  });

  describe("when the editor cannot build one item", () => {
    it("counts it as skipped too", () => {
      const island = building();
      island.buildStencilContent.mockReturnValueOnce(null);
      expect(importLibraryShapes(threeItems(), island)).toMatchObject({ skipped: 2 });
    });
  });

  describe("when nothing can be built", () => {
    it("refuses when the editor builds nothing", () => {
      expect(() => importLibraryShapes(threeItems(), { buildStencilContent: () => null })).toThrow("nothing that can be drawn");
    });

    it("refuses when what it builds is not valid", () => {
      expect(() => importLibraryShapes(threeItems(), { buildStencilContent: () => ({ nope: true }) })).toThrow("nothing that can be drawn");
    });

    it("refuses when what it builds is over the size limit", () => {
      expect(() => importLibraryShapes(threeItems(), { buildStencilContent: () => ({ ...validContent, pad: "x".repeat(2 * 1024 * 1024 + 1) }) })).toThrow("nothing that can be drawn");
    });

    it("refuses when the library has nothing drawable", () => {
      expect(() => importLibraryShapes(onlyImage(), building())).toThrow("nothing that can be drawn");
    });
  });
});

describe("Importing both pictures and shapes", () => {
  describe("when every item builds both ways", () => {
    const result = () => importLibraryBoth(threeItems(), building());

    it("makes a pair for each item, keyed by library position", () => {
      expect(result().items.map((i) => [i.name, i.kind, "pair" in i ? i.pair : undefined])).toEqual([
        ["Item 1", "picture", "p0"], ["Item 1", "shapes", "p0"], ["Item 2", "picture", "p1"], ["Item 2", "shapes", "p1"],
      ]);
    });

    it("counts the stencils", () => {
      expect(result().stencils).toBe(2);
    });

    it("counts the pairs", () => {
      expect(result().pairs).toBe(2);
    });

    it("counts the items in the library", () => {
      expect(result().total).toBe(3);
    });

    it("counts the skipped item", () => {
      expect(result().skipped).toBe(1);
    });
  });

  describe("when an item builds one way only", () => {
    const result = () => {
      const island = building();
      island.buildStencilContent.mockReturnValueOnce(null);
      return importLibraryBoth(threeItems(), island);
    };

    it("stores it as a single, unpaired stencil", () => {
      expect(result().items.map((i) => [i.name, i.kind, "pair" in i ? i.pair : undefined])).toEqual([
        ["Item 1", "picture", undefined], ["Item 2", "picture", "p1"], ["Item 2", "shapes", "p1"],
      ]);
    });

    it("counts the stencils", () => {
      expect(result().stencils).toBe(2);
    });

    it("counts the pairs", () => {
      expect(result().pairs).toBe(1);
    });
  });

  describe("when the editor builds nothing", () => {
    const none = { buildStencilContent: () => null };

    it("keeps going with the pictures", () => {
      expect(importLibraryBoth(threeItems(), none).items.map((i) => i.kind)).toEqual(["picture", "picture"]);
    });

    it("makes no pairs", () => {
      expect(importLibraryBoth(threeItems(), none).pairs).toBe(0);
    });

    it("refuses when no picture can be drawn either", () => {
      expect(() => importLibraryBoth(onlyImage(), none)).toThrow("nothing that can be drawn");
    });
  });
});

describe("Importing from an already-read library", () => {
  let parse: MockInstance<typeof JSON.parse>;
  let read: ReturnType<typeof readLibraryItems>;

  beforeEach(() => {
    read = readLibraryItems(threeItems());
    parse = vi.spyOn(JSON, "parse");
  });

  afterEach(() => parse.mockRestore());

  it("imports pictures without parsing it again", () => {
    importLibraryText(read);
    expect(parse).not.toHaveBeenCalled();
  });

  it("imports shapes without parsing it again", () => {
    importLibraryShapes(read, building());
    expect(parse).not.toHaveBeenCalled();
  });

  it("imports both without parsing it again", () => {
    importLibraryBoth(read, building());
    expect(parse).not.toHaveBeenCalled();
  });

  it("still imports the two drawable items", () => {
    expect(importLibraryText(read).items).toHaveLength(2);
  });
});

describe("Finding nothing drawable", () => {
  it.each([
    ["pictures", () => importLibraryText(onlyImage())],
    ["shapes", () => importLibraryShapes(onlyImage(), { buildStencilContent: () => validContent })],
    ["both", () => importLibraryBoth(onlyImage(), { buildStencilContent: () => validContent })],
  ])("signals it with one shared error type when importing %s", (_what, run) => {
    expect(run).toThrow(NothingDrawableError);
  });
});
