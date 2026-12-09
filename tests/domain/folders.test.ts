import { describe, expect, it } from "vitest";
import { isValidDiagramPath } from "../../src/domain/diagrams";
import { folderTree, isValidFolderPath, isUnder, itemCount, newFolderName, renamedPath, titleInFolder } from "../../src/domain/folders";
import { sketchTitle } from "../../src/domain/sketches";

describe("Validating a folder path", () => {
  it.each(["", "Payments", "Payments/Refunds", "Payments/exports", "my folder"])("accepts %j", (path) => {
    expect(isValidFolderPath(path)).toBe(true);
  });

  it.each(["exports", "Exports/a", ".git", "a/.x", "a//b", "a/", "/a", "a\\b", "..", "a/.."])("rejects %j", (path) => {
    expect(isValidFolderPath(path)).toBe(false);
  });
});

describe("Validating a diagram path", () => {
  it("accepts a file in a folder", () => {
    expect(isValidDiagramPath("Payments/context.puml")).toBe(true);
  });

  it("rejects a file in the top-level exports folder", () => {
    expect(isValidDiagramPath("exports/context.puml")).toBe(false);
  });

  it("rejects a path that leaves the project", () => {
    expect(isValidDiagramPath("../context.puml")).toBe(false);
  });
});

describe("Checking a new folder's name", () => {
  describe("when the name is fine", () => {
    it("trims it", () => {
      expect(newFolderName("", "  Payments  ")).toBe("Payments");
    });

    it("accepts a name that only starts like a Windows device name", () => {
      expect(newFolderName("", "Console")).toBe("Console");
    });

    it("accepts exports below the top level", () => {
      expect(newFolderName("Payments", "exports")).toBe("exports");
    });
  });

  describe("when the name is blank", () => {
    it("is required", () => {
      expect(() => newFolderName("", "  ")).toThrow("Folder name is required");
    });
  });

  describe("when the name is a Windows device name", () => {
    it.each(["CON", "nul", "Com1", "lpt9", "aux.old"])("rejects %s as reserved", (name) => {
      expect(() => newFolderName("", name)).toThrow("reserved name on Windows");
    });
  });

  describe("when the name has a character a folder can't contain", () => {
    it.each(["a/b", "a\\b", "a:b", "a#b", "[a]", "a|b"])("rejects %s", (name) => {
      expect(() => newFolderName("", name)).toThrow("can't contain");
    });
  });

  describe("when the name starts or ends with a dot", () => {
    it.each([".a", "a.", ".."])("rejects %s", (name) => {
      expect(() => newFolderName("", name)).toThrow("start or end with a dot");
    });
  });

  describe("when the name is Exports at the top level", () => {
    it("is reserved", () => {
      expect(() => newFolderName("", "Exports")).toThrow("reserved");
    });
  });
});

describe("Titling an item by its file name", () => {
  describe("when the item is at the top level", () => {
    it("is its title", () => {
      expect(titleInFolder("context.puml", "Context")).toBe("Context");
    });
  });

  describe("when the item is in folders", () => {
    it("puts the folders before its title", () => {
      expect(titleInFolder("a/b/context.puml", "Context")).toBe("a / b / Context");
    });

    it("titles a sketch from its file name, whatever folder it is in", () => {
      expect(sketchTitle("a/context-map.tldr")).toBe("Context Map");
    });
  });
});

describe("Building the folder tree", () => {
  const tree = () =>
    folderTree(["b", "a", "a/inner"], [{ fileName: "z.tldr" }, { fileName: "a/inner/y.tldr" }, { fileName: "a/x.tldr" }, { fileName: "c.tldr" }]);

  it("keeps the order of the top-level items", () => {
    expect(tree().items.map((item) => item.fileName)).toEqual(["z.tldr", "c.tldr"]);
  });

  it("sorts folders by name", () => {
    expect(tree().folders.map((folder) => folder.path)).toEqual(["a", "b"]);
  });

  it("nests an item in its folder", () => {
    expect(tree().folders[0].folders[0].items.map((item) => item.fileName)).toEqual(["a/inner/y.tldr"]);
  });

  it("counts the items below a folder", () => {
    expect(itemCount(tree().folders[0])).toBe(2);
  });

  it("lists an empty folder with no items", () => {
    expect(itemCount(tree().folders[1])).toBe(0);
  });

  describe("when an item's folder was not listed", () => {
    it("makes a folder for it", () => {
      expect(folderTree([], [{ fileName: "a/b/x.tldr" }]).folders[0].folders[0].path).toBe("a/b");
    });
  });
});

describe("Renaming a folder's path", () => {
  it("renames the folder itself", () => {
    expect(renamedPath("A", "A", "B")).toBe("B");
  });

  it("carries a folder below it to the new name", () => {
    expect(renamedPath("A/inner", "A", "B")).toBe("B/inner");
  });

  it("carries a file below it to the new name", () => {
    expect(renamedPath("A/inner/x.puml", "A", "B")).toBe("B/inner/x.puml");
  });

  it("renames a nested folder on its own", () => {
    expect(renamedPath("A/inner", "A/inner", "A/deeper")).toBe("A/deeper");
  });

  it("leaves a sibling that merely starts with the same letters", () => {
    expect(renamedPath("AB/x.puml", "A", "B")).toBe("AB/x.puml");
  });

  it("leaves an unrelated folder", () => {
    expect(renamedPath("other", "A", "B")).toBe("other");
  });

  it("leaves a top-level file", () => {
    expect(renamedPath("x.puml", "A", "B")).toBe("x.puml");
  });
});

describe("Checking whether a path is under a folder", () => {
  describe("when the path is the folder or inside it", () => {
    it("is true for the folder itself", () => {
      expect(isUnder("A", "A")).toBe(true);
    });

    it("is true for a file in it", () => {
      expect(isUnder("A/x.mmd", "A")).toBe(true);
    });

    it("is true at any depth", () => {
      expect(isUnder("A/B/x.mmd", "A")).toBe(true);
    });
  });

  describe("when the path is outside the folder", () => {
    it("is false for a sibling that merely starts with the same letters", () => {
      expect(isUnder("AB/x.mmd", "A")).toBe(false);
    });

    it("is false for the parent", () => {
      expect(isUnder("A", "A/B")).toBe(false);
    });

    it("is false for a top-level file", () => {
      expect(isUnder("x.mmd", "A")).toBe(false);
    });
  });
});

describe("The reserved exports folder", () => {
  describe("when the items are diagrams and sketches, the default", () => {
    it("is reserved at the top level", () => {
      expect(isValidFolderPath("exports")).toBe(false);
    });

    it("is reserved whatever its case", () => {
      expect(isValidFolderPath("Exports/a")).toBe(false);
    });

    it("explains that it is for exported files when a new folder takes the name", () => {
      expect(() => newFolderName("", "exports")).toThrow("reserved for exported files");
    });

    it("is an ordinary name below the top level", () => {
      expect(isValidFolderPath("a/exports")).toBe(true);
    });
  });

  describe("when the items are notes, which have no exports folder", () => {
    it("accepts exports as a path", () => {
      expect(isValidFolderPath("exports", false)).toBe(true);
    });

    it("accepts a path below Exports", () => {
      expect(isValidFolderPath("Exports/a", false)).toBe(true);
    });

    it("accepts exports as a new folder's name", () => {
      expect(newFolderName("", "exports", false)).toBe("exports");
    });

    it("still rejects a dot folder", () => {
      expect(isValidFolderPath(".hidden", false)).toBe(false);
    });

    it("still rejects a slash in a name", () => {
      expect(() => newFolderName("", "a/b", false)).toThrow("can't contain");
    });
  });
});
