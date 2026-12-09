import { describe, expect, it } from "vitest";
import { isValidDiagramPath } from "../../src/domain/diagrams";
import { folderTree, isValidFolderPath, isUnder, itemCount, newFolderName, renamedPath, titleInFolder } from "../../src/domain/folders";
import { sketchTitle } from "../../src/domain/sketches";

describe("folder paths", () => {
  it("accepts nested folders, but not dot folders, backslashes or the top-level exports folder", () => {
    for (const good of ["", "Payments", "Payments/Refunds", "Payments/exports", "my folder"]) expect(isValidFolderPath(good), good).toBe(true);
    for (const bad of ["exports", "Exports/a", ".git", "a/.x", "a//b", "a/", "/a", "a\\b", "..", "a/.."]) expect(isValidFolderPath(bad), bad).toBe(false);
    expect(isValidDiagramPath("Payments/context.puml")).toBe(true);
    expect(isValidDiagramPath("exports/context.puml")).toBe(false);
    expect(isValidDiagramPath("../context.puml")).toBe(false);
  });

  it("checks a new folder's name, trimming it", () => {
    expect(newFolderName("", "  Payments  ")).toBe("Payments");
    expect(newFolderName("Payments", "exports")).toBe("exports");
    expect(() => newFolderName("", "  ")).toThrow("Folder name is required");
    for (const reserved of ["CON", "nul", "Com1", "lpt9", "aux.old"]) expect(() => newFolderName("", reserved), reserved).toThrow("reserved name on Windows");
    expect(newFolderName("", "Console")).toBe("Console");
    for (const bad of ["a/b", "a\\b", "a:b", "a#b", "[a]", "a|b"]) expect(() => newFolderName("", bad), bad).toThrow("can't contain");
    for (const bad of [".a", "a.", ".."]) expect(() => newFolderName("", bad), bad).toThrow("start or end with a dot");
    expect(() => newFolderName("", "Exports")).toThrow("reserved");
  });

  it("titles and reads an item by its file name, whatever folder it is in", () => {
    expect(titleInFolder("context.puml", "Context")).toBe("Context");
    expect(titleInFolder("a/b/context.puml", "Context")).toBe("a / b / Context");
    expect(sketchTitle("a/context-map.tldr")).toBe("Context Map");
  });
});

describe("folderTree", () => {
  it("nests items, sorts folders by name, keeps item order and lists empty folders", () => {
    const tree = folderTree(["b", "a", "a/inner"], [{ fileName: "z.tldr" }, { fileName: "a/inner/y.tldr" }, { fileName: "a/x.tldr" }, { fileName: "c.tldr" }]);
    expect(tree.items.map((item) => item.fileName)).toEqual(["z.tldr", "c.tldr"]);
    expect(tree.folders.map((folder) => folder.path)).toEqual(["a", "b"]);
    expect(tree.folders[0].folders[0].items.map((item) => item.fileName)).toEqual(["a/inner/y.tldr"]);
    expect([itemCount(tree.folders[0]), itemCount(tree.folders[1])]).toEqual([2, 0]);
  });

  it("makes a folder for an item whose folder wasn't listed", () => {
    expect(folderTree([], [{ fileName: "a/b/x.tldr" }]).folders[0].folders[0].path).toBe("a/b");
  });
});

describe("renamedPath", () => {
  it("carries the folder and everything below it to the new name, and leaves the rest alone", () => {
    expect(renamedPath("A", "A", "B")).toBe("B");
    expect(renamedPath("A/inner", "A", "B")).toBe("B/inner");
    expect(renamedPath("A/inner/x.puml", "A", "B")).toBe("B/inner/x.puml");
    expect(renamedPath("A/inner", "A/inner", "A/deeper")).toBe("A/deeper");
    expect(renamedPath("AB/x.puml", "A", "B")).toBe("AB/x.puml");
    expect(renamedPath("other", "A", "B")).toBe("other");
    expect(renamedPath("x.puml", "A", "B")).toBe("x.puml");
  });
});

describe("isUnder", () => {
  it("is true for the folder itself and for anything inside it, at any depth", () => {
    expect(isUnder("A", "A")).toBe(true);
    expect(isUnder("A/x.mmd", "A")).toBe(true);
    expect(isUnder("A/B/x.mmd", "A")).toBe(true);
  });
  it("is false for a sibling that merely starts with the same letters, and for the parent", () => {
    expect(isUnder("AB/x.mmd", "A")).toBe(false);
    expect(isUnder("A", "A/B")).toBe(false);
    expect(isUnder("x.mmd", "A")).toBe(false);
  });
});

describe("the reserved exports folder", () => {
  it("is reserved at the top level for diagrams and sketches, by default", () => {
    expect(isValidFolderPath("exports")).toBe(false);
    expect(isValidFolderPath("Exports/a")).toBe(false);
    expect(() => newFolderName("", "exports")).toThrow("reserved for exported files");
    expect(isValidFolderPath("a/exports")).toBe(true);
    expect(newFolderName("a", "exports")).toBe("exports");
  });
  it("is an ordinary name for notes, which have no exports folder", () => {
    expect(isValidFolderPath("exports", false)).toBe(true);
    expect(isValidFolderPath("Exports/a", false)).toBe(true);
    expect(newFolderName("", "exports", false)).toBe("exports");
    expect(isValidFolderPath(".hidden", false)).toBe(false);
    expect(() => newFolderName("", "a/b", false)).toThrow("can't contain");
  });
});
