import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store };
}

const GONE = "That folder no longer exists";

describe("Creating a folder", () => {
  describe("when folders are nested", () => {
    const created = async () => {
      const { env, store } = await setup();
      const top = await store.createFolder("diagrams", "", " Payments ");
      const inner = await store.createFolder("diagrams", "Payments", "Refunds");
      return { env, store, top, inner };
    };

    it("trims the name of a top-level folder", async () => {
      expect((await created()).top).toBe("Payments");
    });

    it("returns the path of a nested folder", async () => {
      expect((await created()).inner).toBe("Payments/Refunds");
    });

    it("creates it, even before the module folder exists", async () => {
      expect((await created()).env.vault.getFolderByPath("P/diagrams/Payments/Refunds")).not.toBeNull();
    });

    it("lists the folders of the module", async () => {
      expect((await created()).store.listFolders("diagrams")).toEqual(["Payments", "Payments/Refunds"]);
    });

    it("does not list them for another module", async () => {
      expect((await created()).store.listFolders("sketches")).toEqual([]);
    });
  });

  describe("when the name is taken ignoring case", () => {
    it("refuses", async () => {
      const { store } = await setup();
      await store.createFolder("sketches", "", "Payments");
      await expect(store.createFolder("sketches", "", "payments")).rejects.toThrow('"payments" already exists there');
    });
  });

  describe("when the name is bad", () => {
    it("refuses a name with a slash", async () => {
      const { store } = await setup();
      await expect(store.createFolder("sketches", "", "a/b")).rejects.toThrow("can't contain");
    });
  });

  describe("when the parent is missing", () => {
    it.each(["Gone", ".."])("refuses the parent %s", async (parent) => {
      const { store } = await setup();
      await expect(store.createFolder("sketches", parent, "x")).rejects.toThrow(GONE);
    });
  });
});

describe("Listing folders", () => {
  const listed = async () => {
    const { env, store } = await setup();
    await env.vault.seed("P/diagrams/exports/a.mmd", "x");
    await env.vault.seed("P/diagrams/.trash/b.mmd", "x");
    await env.vault.seed("P/diagrams/kept/c.mmd", "x");
    return store;
  };

  it("skips exports and dot folders", async () => {
    expect((await listed()).listFolders("diagrams")).toEqual(["kept"]);
  });

  it("lists only the diagrams in the folders it shows", async () => {
    expect((await listed()).listDiagrams().map((d) => d.fileName)).toEqual(["kept/c.mmd"]);
  });

  it("counts only those diagrams", async () => {
    expect((await (await listed()).loadAll()).diagramCount).toBe(1);
  });
});

describe("Creating diagrams and sketches in a folder", () => {
  const created = async () => {
    const { env, store } = await setup();
    await store.createFolder("diagrams", "", "A");
    await store.createFolder("sketches", "", "A");
    return {
      env, store,
      top: await store.createDiagram("Flow", "mermaid", "graph TD"),
      inA: await store.createDiagram("Flow", "mermaid", "graph TD", "A"),
      again: await store.createDiagram("Flow", "mermaid", "graph TD", "A"),
      sketch: await store.createSketch("Board", "A"),
    };
  };

  it("names a top-level diagram after its title", async () => {
    expect((await created()).top.fileName).toBe("flow.mmd");
  });

  it("puts a diagram in the folder, without clashing with the top level", async () => {
    expect((await created()).inA.fileName).toBe("A/flow.mmd");
  });

  it("suffixes a repeated name within its folder", async () => {
    expect((await created()).again).toMatchObject({ fileName: "A/flow-2.mmd", title: "Flow 2" });
  });

  it("puts a sketch in the folder", async () => {
    expect((await created()).sketch).toMatchObject({ fileName: "A/board.tldr", title: "Board" });
  });

  it("writes the sketch's file", async () => {
    expect((await created()).env.vault.text("P/sketches/A/board.tldr")).toBe("{}\n");
  });

  it("counts the sketch", async () => {
    const { store } = await created();
    expect((await store.loadAll()).sketchCount).toBe(1);
  });

  describe("when the folder is gone", () => {
    it("refuses a diagram", async () => {
      const { store } = await setup();
      await expect(store.createDiagram("Flow", "mermaid", "x", "Gone")).rejects.toThrow(GONE);
    });

    it("refuses a sketch", async () => {
      const { store } = await setup();
      await expect(store.createSketch("Board", "Gone")).rejects.toThrow(GONE);
    });
  });
});

describe("Working with items inside folders", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.env.vault.seed("P/diagrams/A/B/flow.mmd", "graph TD\n");
    return loaded;
  };

  it("reads a diagram", async () => {
    const { store } = await seeded();
    expect((await store.readDiagram("A/B/flow.mmd")).source).toBe("graph TD\n");
  });

  it("saves a diagram", async () => {
    const { env, store } = await seeded();
    await store.saveDiagramSource("A/B/flow.mmd", "graph LR");
    expect(env.vault.text("P/diagrams/A/B/flow.mmd")).toBe("graph LR\n");
  });

  it("deletes a diagram", async () => {
    const { env, store } = await seeded();
    await store.deleteDiagram("A/B/flow.mmd");
    expect(env.vault.text("P/diagrams/A/B/flow.mmd")).toBeUndefined();
  });

  it("writes an export under the folder", async () => {
    const { env, store } = await seeded();
    await store.writeExport("diagrams/exports/A/B/flow.mmd.svg", "<svg/>");
    expect(env.vault.text("P/diagrams/exports/A/B/flow.mmd.svg")).toBe("<svg/>");
  });

  it("writes a report asset under the folder", async () => {
    const { env, store } = await seeded();
    await store.writeExport("report-assets/A/flow.mmd.svg", "<svg/>");
    expect(env.vault.text("P/report-assets/A/flow.mmd.svg")).toBe("<svg/>");
  });

  it.each(["diagrams/exports/A/.x.svg", "diagrams/exports/.A/x.svg", "diagrams/exports/A//x.svg", "diagrams/exports/A/", "sketches/exports/../x.svg"])("refuses the export path %s", async (bad) => {
    const { store } = await seeded();
    await expect(store.writeExport(bad, "x")).rejects.toThrow(/Export path is not allowed|outside the project folder/);
  });
});

describe("Moving items between folders", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.env.vault.seed("P/diagrams/flow.mmd", "top\n");
    await loaded.env.vault.seed("P/sketches/map.tldr", "drawing");
    await loaded.store.createFolder("diagrams", "", "A");
    await loaded.store.createFolder("sketches", "", "A");
    return loaded;
  };

  describe("when a diagram moves into a folder", () => {
    it("gives the new path, keeping its name", async () => {
      const { store } = await seeded();
      expect(await store.moveDiagram("flow.mmd", "A")).toBe("A/flow.mmd");
    });

    it("moves the content", async () => {
      const { env, store } = await seeded();
      await store.moveDiagram("flow.mmd", "A");
      expect(env.vault.text("P/diagrams/A/flow.mmd")).toBe("top\n");
    });

    it("leaves nothing behind", async () => {
      const { env, store } = await seeded();
      await store.moveDiagram("flow.mmd", "A");
      expect(env.vault.text("P/diagrams/flow.mmd")).toBeUndefined();
    });
  });

  describe("when a diagram moves to where it already is", () => {
    it("stays put", async () => {
      const { store } = await seeded();
      await store.moveDiagram("flow.mmd", "A");
      expect(await store.moveDiagram("A/flow.mmd", "A")).toBe("A/flow.mmd");
    });
  });

  describe("when the target folder has a file of that name", () => {
    const clashing = async () => {
      const loaded = await seeded();
      await loaded.store.moveDiagram("flow.mmd", "A");
      await loaded.env.vault.seed("P/diagrams/flow.mmd", "other\n");
      return { ...loaded, result: loaded.store.moveDiagram("A/flow.mmd", "") };
    };

    it("refuses", async () => {
      await expect((await clashing()).result).rejects.toThrow("That folder already has a file named flow.mmd");
    });

    it("does not overwrite it", async () => {
      const { env, result } = await clashing();
      await result.catch(() => undefined);
      expect(env.vault.text("P/diagrams/flow.mmd")).toBe("other\n");
    });
  });

  describe("when a sketch moves", () => {
    it("moves into a folder", async () => {
      const { store } = await seeded();
      expect(await store.moveSketch("map.tldr", "A")).toBe("A/map.tldr");
    });

    it("moves back out", async () => {
      const { store } = await seeded();
      await store.moveSketch("map.tldr", "A");
      expect(await store.moveSketch("A/map.tldr", "")).toBe("map.tldr");
    });

    it.each(["Gone", "exports"])("refuses the folder %s", async (folder) => {
      const { store } = await seeded();
      await expect(store.moveSketch("map.tldr", folder)).rejects.toThrow(GONE);
    });
  });

  describe("when the diagram is bad", () => {
    it("refuses one that is gone", async () => {
      const { store } = await seeded();
      await expect(store.moveDiagram("gone.mmd", "A")).rejects.toThrow("That diagram no longer exists");
    });

    it("refuses an unsafe name", async () => {
      const { store } = await seeded();
      await expect(store.moveDiagram("../architect.json", "A")).rejects.toThrow("Diagram file name is not valid");
    });
  });
});

describe("Renaming a folder", () => {
  describe("when it has items at any depth", () => {
    const renamed = async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/a.mmd", "graph TD\n");
      await env.vault.seed("P/diagrams/Payments/Refunds/b.mmd", "graph LR\n");
      await env.vault.seed("P/diagrams/Other/c.mmd", "x");
      return { env, store, path: await store.renameFolder("diagrams", "Payments", " Billing ") };
    };

    it("returns the new path, trimmed", async () => {
      expect((await renamed()).path).toBe("Billing");
    });

    it("renames the folders with it", async () => {
      expect((await renamed()).store.listFolders("diagrams")).toEqual(["Billing", "Billing/Refunds", "Other"]);
    });

    it("moves every diagram in it", async () => {
      expect((await renamed()).store.listDiagrams().map((d) => d.fileName).sort()).toEqual(["Billing/Refunds/b.mmd", "Billing/a.mmd", "Other/c.mmd"]);
    });

    it("keeps their content", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/Billing/Refunds/b.mmd")).toBe("graph LR\n");
    });

    it("leaves nothing under the old name", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/Payments/a.mmd")).toBeUndefined();
    });

    it("renames a nested folder too", async () => {
      const { env, store } = await renamed();
      expect(await store.renameFolder("diagrams", "Billing/Refunds", "Returns")).toBe("Billing/Returns");
      expect(env.vault.text("P/diagrams/Billing/Returns/b.mmd")).toBe("graph LR\n");
    });
  });

  describe("when it holds sketches", () => {
    const renamed = async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/sketches/Ideas/a.tldr", "{}\n");
      await env.vault.seed("P/diagrams/Ideas/b.mmd", "x");
      return { store, path: await store.renameFolder("sketches", "Ideas", "Plans") };
    };

    it("renames it", async () => {
      expect((await renamed()).path).toBe("Plans");
    });

    it("moves its sketches", async () => {
      expect((await renamed()).store.listSketches().map((s) => s.fileName)).toEqual(["Plans/a.tldr"]);
    });

    it("does not touch the other module", async () => {
      expect((await renamed()).store.listFolders("diagrams")).toEqual(["Ideas"]);
    });
  });

  describe("when the name is the same", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.env.vault.seed("P/diagrams/Payments/a.mmd", "x");
      return loaded;
    };

    it("changes nothing", async () => {
      const { store } = await seeded();
      expect(await store.renameFolder("diagrams", "Payments", "Payments")).toBe("Payments");
    });

    it("ignores surrounding spaces", async () => {
      const { store } = await seeded();
      expect(await store.renameFolder("diagrams", "Payments", " Payments ")).toBe("Payments");
    });

    it("allows a change of case", async () => {
      const { env, store } = await seeded();
      expect(await store.renameFolder("diagrams", "Payments", "payments")).toBe("payments");
      expect(env.vault.text("P/diagrams/payments/a.mmd")).toBe("x");
    });
  });

  describe("when the new name is not usable", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.env.vault.seed("P/diagrams/Payments/a.mmd", "x");
      await loaded.env.vault.seed("P/diagrams/Billing/b.mmd", "x");
      await loaded.env.vault.seed("P/diagrams/notes.mmd", "x");
      return loaded;
    };

    it.each([
      ["another folder has it, ignoring case", "billing", '"billing" already exists there'],
      ["a file has it", "notes.mmd", "already exists there"],
      ["it has a slash", "a/b", "can't contain"],
      ["it is blank", "  ", "Folder name is required"],
      ["it starts with a dot", ".x", "start or end with a dot"],
    ])("refuses it when %s", async (_why, name, message) => {
      const { store } = await seeded();
      await expect(store.renameFolder("diagrams", "Payments", name)).rejects.toThrow(message);
    });

    it("leaves the folder as it was", async () => {
      const { env, store } = await seeded();
      await store.renameFolder("diagrams", "Payments", "billing").catch(() => undefined);
      expect(env.vault.text("P/diagrams/Payments/a.mmd")).toBe("x");
    });
  });

  describe("when the folder cannot be reached", () => {
    it.each([["is gone", "Gone"], ["is the top level", ""], ["is outside the module", ".."], ["is in another module", "../sketches"]])("refuses one that %s", async (_why, path) => {
      const { store } = await setup();
      await expect(store.renameFolder("diagrams", path, "x")).rejects.toThrow(GONE);
    });
  });

  describe("when the name is exports", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.env.vault.seed("P/diagrams/Payments/Inner/a.mmd", "x");
      return loaded;
    };

    it("is reserved at the top level", async () => {
      const { store } = await seeded();
      await expect(store.renameFolder("diagrams", "Payments", "exports")).rejects.toThrow("reserved");
    });

    it("is allowed deeper down", async () => {
      const { store } = await seeded();
      expect(await store.renameFolder("diagrams", "Payments/Inner", "exports")).toBe("Payments/exports");
    });
  });
});

describe("Renaming a diagram or sketch", () => {
  describe("when a diagram gets a new title", () => {
    const renamed = async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/old.puml", "@startuml\n@enduml\n");
      return { env, store, path: await store.renameDiagram("Payments/old.puml", " Refund Flow ") };
    };

    it("returns the new path, keeping the folder and type", async () => {
      expect((await renamed()).path).toBe("Payments/refund-flow.puml");
    });

    it("moves the content", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/Payments/refund-flow.puml")).toBe("@startuml\n@enduml\n");
    });

    it("leaves nothing under the old name", async () => {
      expect((await renamed()).env.vault.text("P/diagrams/Payments/old.puml")).toBeUndefined();
    });

    it("lists it with the new title", async () => {
      expect((await renamed()).store.listDiagrams().map((d) => [d.fileName, d.title, d.type])).toEqual([["Payments/refund-flow.puml", "Refund Flow", "plantuml"]]);
    });
  });

  describe("when a sketch gets a new title", () => {
    const renamed = async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/sketches/old.tldr", "{}\n");
      return { env, store, path: await store.renameSketch("old.tldr", "Context Map") };
    };

    it("returns the new path", async () => {
      expect((await renamed()).path).toBe("context-map.tldr");
    });

    it("moves the content", async () => {
      expect((await renamed()).env.vault.text("P/sketches/context-map.tldr")).toBe("{}\n");
    });

    it("lists it under the new name", async () => {
      expect((await renamed()).store.listSketches().map((s) => s.fileName)).toEqual(["context-map.tldr"]);
    });
  });

  describe("when the new title gives the same file name", () => {
    it("changes nothing", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/old-flow.mmd", "graph TD\n");
      expect(await store.renameDiagram("old-flow.mmd", "Old  Flow")).toBe("old-flow.mmd");
    });
  });

  describe("when the new title is not usable", () => {
    const seeded = async () => {
      const loaded = await setup();
      await loaded.env.vault.seed("P/diagrams/a.mmd", "a");
      await loaded.env.vault.seed("P/diagrams/b.mmd", "b");
      await loaded.env.vault.seed("P/sketches/a.tldr", "{}\n");
      await loaded.env.vault.seed("P/sketches/b.tldr", "{}\n");
      return loaded;
    };

    it("refuses a diagram name that is taken", async () => {
      const { store } = await seeded();
      await expect(store.renameDiagram("a.mmd", "B")).rejects.toThrow("A diagram named b.mmd already exists in that folder");
    });

    it("refuses a sketch name that is taken", async () => {
      const { store } = await seeded();
      await expect(store.renameSketch("a.tldr", "b")).rejects.toThrow("A sketch named b.tldr already exists in that folder");
    });

    it("refuses a blank diagram name", async () => {
      const { store } = await seeded();
      await expect(store.renameDiagram("a.mmd", "  ")).rejects.toThrow("Diagram name is required");
    });

    it("refuses a blank sketch name", async () => {
      const { store } = await seeded();
      await expect(store.renameSketch("a.tldr", "")).rejects.toThrow("Sketch name is required");
    });

    it("refuses a diagram that is gone", async () => {
      const { store } = await seeded();
      await expect(store.renameDiagram("gone.mmd", "x")).rejects.toThrow();
    });

    it("refuses an unsafe sketch name", async () => {
      const { store } = await seeded();
      await expect(store.renameSketch("../x.tldr", "x")).rejects.toThrow();
    });

    it("leaves the diagram as it was", async () => {
      const { env, store } = await seeded();
      await store.renameDiagram("a.mmd", "B").catch(() => undefined);
      expect(env.vault.text("P/diagrams/a.mmd")).toBe("a");
    });
  });

  describe("when the same title is used in another folder", () => {
    it("allows it", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/a.mmd", "a");
      await env.vault.seed("P/diagrams/Other/b.mmd", "b");
      expect(await store.renameDiagram("Other/b.mmd", "A")).toBe("Other/a.mmd");
    });
  });
});

describe("Deleting a folder", () => {
  describe("when it has diagrams and folders inside", () => {
    const deleted = async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/Payments/a.mmd", "x");
      await env.vault.seed("P/diagrams/Payments/Refunds/b.mmd", "x");
      await env.vault.seed("P/diagrams/Payments/Refunds/Deep/c.puml", "x");
      await env.vault.seed("P/diagrams/Payments2/d.mmd", "x");
      await env.vault.seed("P/diagrams/top.mmd", "x");
      await env.vault.seed("P/sketches/Payments/s.tldr", "{}\n");
      await store.deleteFolder("diagrams", "Payments");
      return { env, store };
    };

    it("leaves only the other folders", async () => {
      expect((await deleted()).store.listFolders("diagrams")).toEqual(["Payments2"]);
    });

    it("leaves only the other diagrams", async () => {
      expect((await deleted()).store.listDiagrams().map((d) => d.fileName).sort()).toEqual(["Payments2/d.mmd", "top.mmd"]);
    });

    it("removes the folder", async () => {
      expect((await deleted()).env.vault.getFolderByPath("P/diagrams/Payments")).toBeNull();
    });

    it("removes what was deep inside", async () => {
      expect((await deleted()).env.vault.text("P/diagrams/Payments/Refunds/Deep/c.puml")).toBeUndefined();
    });

    it("leaves the other module alone", async () => {
      expect((await deleted()).store.listSketches().map((s) => s.fileName)).toEqual(["Payments/s.tldr"]);
    });
  });

  describe("when it is nested", () => {
    const deleted = async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/sketches/Ideas/Old/a.tldr", "{}\n");
      await env.vault.seed("P/sketches/Ideas/b.tldr", "{}\n");
      await store.deleteFolder("sketches", "Ideas/Old");
      return store;
    };

    it("leaves its parent", async () => {
      expect((await deleted()).listFolders("sketches")).toEqual(["Ideas"]);
    });

    it("leaves the parent's sketches", async () => {
      expect((await deleted()).listSketches().map((s) => s.fileName)).toEqual(["Ideas/b.tldr"]);
    });
  });

  describe("when it is empty", () => {
    it("deletes it", async () => {
      const { store } = await setup();
      await store.createFolder("diagrams", "", "Empty");
      await store.deleteFolder("diagrams", "Empty");
      expect(store.listFolders("diagrams")).toEqual([]);
    });
  });

  describe("when it cannot be reached", () => {
    it.each([["the top level", ""], ["a folder that is gone", "Gone"], ["a bad path", "../x"]])("refuses %s", async (_what, path) => {
      const { store } = await setup();
      await expect(store.deleteFolder("diagrams", path)).rejects.toThrow(GONE);
    });
  });
});

describe("Counting a folder's files", () => {
  const seeded = async () => {
    const loaded = await setup();
    await loaded.env.vault.seed("P/notes/Research/a.md", "x");
    await loaded.env.vault.seed("P/notes/Research/diagram.png", "x");
    await loaded.env.vault.seed("P/notes/Research/Deep/sketch.excalidraw.md", "x");
    await loaded.env.vault.seed("P/notes/Other/b.md", "x");
    await loaded.env.vault.seed("P/notes/Research2/c.md", "x");
    return loaded;
  };

  it("counts every file at any depth, whatever its kind", async () => {
    const { store } = await seeded();
    expect(store.folderFileCount("notes", "Research")).toBe(3);
  });

  it("counts a nested folder", async () => {
    const { store } = await seeded();
    expect(store.folderFileCount("notes", "Research/Deep")).toBe(1);
  });

  it("counts an empty folder as none", async () => {
    const { store } = await seeded();
    await store.createFolder("notes", "", "Empty");
    expect(store.folderFileCount("notes", "Empty")).toBe(0);
  });
});

describe("The exports folder name", () => {
  const withNotesExports = async () => {
    const loaded = await setup();
    await loaded.env.vault.seed("P/notes/exports/meeting.md", "x");
    return loaded;
  };

  describe("in notes", () => {
    it("is an ordinary folder name when listed", async () => {
      expect((await withNotesExports()).store.listFolders("notes")).toEqual(["exports"]);
    });

    it("can be the parent of a new folder", async () => {
      const { store } = await withNotesExports();
      expect(await store.createFolder("notes", "exports", "inner")).toBe("exports/inner");
    });

    it("can be renamed", async () => {
      const { store } = await withNotesExports();
      expect(await store.renameFolder("notes", "exports", "Exports2")).toBe("Exports2");
    });

    it("can be the new name of a folder", async () => {
      const { store } = await withNotesExports();
      await store.createFolder("notes", "", "archive");
      expect(await store.renameFolder("notes", "archive", "exports2")).toBe("exports2");
    });
  });

  describe("in diagrams and sketches", () => {
    it("is reserved for diagrams", async () => {
      const { store } = await setup();
      await expect(store.createFolder("diagrams", "", "exports")).rejects.toThrow("reserved for exported files");
    });

    it("is reserved for sketches, ignoring case", async () => {
      const { store } = await setup();
      await expect(store.createFolder("sketches", "", "Exports")).rejects.toThrow("reserved for exported files");
    });

    it("is not listed", async () => {
      const { env, store } = await setup();
      await env.vault.seed("P/diagrams/exports/a.mmd", "x");
      expect(store.listFolders("diagrams")).toEqual([]);
    });
  });

  describe("when a notes folder is called exports", () => {
    const setUp = async () => {
      const loaded = await setup();
      await loaded.store.createFolder("notes", "", "exports");
      return loaded;
    };

    it("creates a note in it", async () => {
      const { store } = await setUp();
      expect((await store.createNote("Plan", "meeting", "exports")).path).toBe("P/notes/exports/Plan.md");
    });

    it("moves a note into it", async () => {
      const { env, store } = await setUp();
      await env.vault.seed("P/notes/Loose.md", "x");
      expect(await store.moveNote("P/notes/Loose.md", "exports")).toBe("P/notes/exports/Loose.md");
    });

    it("deletes it", async () => {
      const { env, store } = await setUp();
      await store.deleteFolder("notes", "exports");
      expect(env.vault.getFolderByPath("P/notes/exports")).toBeNull();
    });
  });
});
