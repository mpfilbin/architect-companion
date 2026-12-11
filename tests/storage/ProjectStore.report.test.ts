import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/diagrams/flow.mmd", "graph TD\nA-->B\n");
  await env.vault.seed("P/diagrams/Pay/context.puml", "@startuml\n@enduml\n");
  await env.vault.seed("P/diagrams/Pay/Deep/model.mmd", "erDiagram\n");
  await env.vault.seed("P/sketches/board.tldr", "{}\n");
  await env.vault.seed("P/sketches/Pay/map.tldr", "{}\n");
  const store = await ProjectStore.open(env.ports, "P");
  const diagrams = async () => (await store.reportDiagrams()).map((d) => d.fileName).sort();
  const sketches = async () => (await store.reportSketches()).map((s) => s.fileName).sort();
  const saved = () => JSON.parse(env.vault.text("P/architect.json")!);
  return { ...env, store, diagrams, sketches, saved };
}

describe("Choosing diagrams and sketches for the report", () => {
  describe("when no choice has been made", () => {
    it("includes every diagram", async () => {
      expect(await (await setup()).diagrams()).toEqual(["Pay/Deep/model.mmd", "Pay/context.puml", "flow.mmd"]);
    });

    it("includes every sketch", async () => {
      expect(await (await setup()).sketches()).toEqual(["Pay/map.tldr", "board.tldr"]);
    });

    it("saves no list in architect.json", async () => {
      expect((await setup()).saved().report).toBeUndefined();
    });
  });

  describe("when a diagram is taken out", () => {
    const takenOut = async () => {
      const loaded = await setup();
      await loaded.store.setReportIncluded("diagram", "flow.mmd", false);
      return loaded;
    };

    it("leaves the other diagrams in", async () => {
      expect(await (await takenOut()).diagrams()).toEqual(["Pay/Deep/model.mmd", "Pay/context.puml"]);
    });

    it("leaves the sketches in", async () => {
      expect(await (await takenOut()).sketches()).toEqual(["Pay/map.tldr", "board.tldr"]);
    });

    it("saves the list of diagrams in architect.json", async () => {
      expect([...(await takenOut()).saved().report.diagrams].sort()).toEqual(["Pay/Deep/model.mmd", "Pay/context.puml"]);
    });

    it("saves no list of sketches", async () => {
      expect((await takenOut()).saved().report.sketches).toBeUndefined();
    });
  });

  describe("when a sketch is taken out and put back", () => {
    const putBack = async () => {
      const loaded = await setup();
      await loaded.store.setReportIncluded("sketch", "board.tldr", false);
      return loaded;
    };

    it("is out of the report", async () => {
      expect(await (await putBack()).sketches()).toEqual(["Pay/map.tldr"]);
    });

    it("is in the report again after being put back", async () => {
      const loaded = await putBack();
      await loaded.store.setReportIncluded("sketch", "board.tldr", true);
      expect(await loaded.sketches()).toEqual(["Pay/map.tldr", "board.tldr"]);
    });
  });

  describe("when a new sketch is added after a choice was made", () => {
    const added = async () => {
      const loaded = await setup();
      await loaded.store.setReportIncluded("sketch", "board.tldr", false);
      await loaded.vault.seed("P/sketches/fresh.tldr", "{}\n");
      return loaded;
    };

    it("is not in the report", async () => {
      expect(await (await added()).sketches()).toEqual(["Pay/map.tldr"]);
    });

    it("is in the report once included", async () => {
      const loaded = await added();
      await loaded.store.setReportIncluded("sketch", "fresh.tldr", true);
      expect(await loaded.sketches()).toEqual(["Pay/map.tldr", "fresh.tldr"]);
    });
  });

  describe("when the item is not there", () => {
    it("refuses a diagram that does not exist", async () => {
      const { store } = await setup();
      await expect(store.setReportIncluded("diagram", "nope.mmd", true)).rejects.toThrow();
    });

    it("refuses a sketch with an invalid name", async () => {
      const { store } = await setup();
      await expect(store.setReportIncluded("sketch", "../x.tldr", true)).rejects.toThrow();
    });
  });

  describe("when architect.json cannot be saved", () => {
    it("reports it instead of ignoring the choice", async () => {
      const { store, vault } = await setup();
      await vault.modify(vault.getFileByPath("P/architect.json")!, "{ not json");
      await expect(store.setReportIncluded("diagram", "flow.mmd", false)).rejects.toThrow(/architect\.json/);
    });
  });

  describe("when architect.json has fields this version does not know", () => {
    it("keeps them", async () => {
      const { store, vault, saved } = await setup();
      await vault.modify(vault.getFileByPath("P/architect.json")!, JSON.stringify({ ...saved(), future: { kept: true } }));
      await store.setReportIncluded("diagram", "flow.mmd", false);
      expect(saved().future).toEqual({ kept: true });
    });
  });
});

describe("Keeping the report's choices when items change", () => {
  describe("when a diagram is renamed and moved", () => {
    const moved = async () => {
      const loaded = await setup();
      await loaded.store.setReportIncluded("diagram", "flow.mmd", true);
      await loaded.store.setReportIncluded("diagram", "Pay/context.puml", false);
      const renamed = await loaded.store.renameDiagram("flow.mmd", "Checkout flow");
      return { ...loaded, path: await loaded.store.moveDiagram(renamed, "Pay") };
    };

    it("gives it the new path", async () => {
      expect((await moved()).path).toBe("Pay/checkout-flow.mmd");
    });

    it("follows it, keeping the other choices", async () => {
      expect(await (await moved()).diagrams()).toEqual(["Pay/Deep/model.mmd", "Pay/checkout-flow.mmd"]);
    });
  });

  describe("when a sketch is moved", () => {
    it("follows it", async () => {
      const { store, sketches } = await setup();
      await store.setReportIncluded("sketch", "board.tldr", false);
      await store.moveSketch("Pay/map.tldr", "");
      expect(await sketches()).toEqual(["map.tldr"]);
    });
  });

  describe("when a folder is renamed", () => {
    const renamed = async () => {
      const loaded = await setup();
      await loaded.store.setReportIncluded("diagram", "Pay/context.puml", false);
      await loaded.store.renameFolder("diagrams", "Pay", "Cards");
      return loaded;
    };

    it("follows the folder", async () => {
      expect(await (await renamed()).diagrams()).toEqual(["Cards/Deep/model.mmd", "flow.mmd"]);
    });

    it("saves the new paths", async () => {
      expect((await renamed()).saved().report.diagrams.sort()).toEqual(["Cards/Deep/model.mmd", "flow.mmd"]);
    });
  });

  describe("when a folder is deleted", () => {
    it("drops what was in it", async () => {
      const { store, saved } = await setup();
      await store.setReportIncluded("diagram", "Pay/context.puml", false);
      await store.deleteFolder("diagrams", "Pay/Deep");
      expect(saved().report.diagrams).toEqual(["flow.mmd"]);
    });
  });

  describe("when a diagram is deleted", () => {
    it("drops it", async () => {
      const { store, saved } = await setup();
      await store.setReportIncluded("diagram", "flow.mmd", false);
      await store.deleteDiagram("Pay/context.puml");
      expect(saved().report.diagrams).toEqual(["Pay/Deep/model.mmd"]);
    });
  });

  describe("when a sketch is deleted", () => {
    it("drops it", async () => {
      const { store, saved } = await setup();
      await store.setReportIncluded("sketch", "board.tldr", false);
      await store.deleteSketch("Pay/map.tldr");
      expect(saved().report.sketches).toEqual([]);
    });
  });

  describe("when nothing was ever chosen", () => {
    it("leaves architect.json without a list as items are renamed, moved and deleted", async () => {
      const { store, saved } = await setup();
      await store.renameDiagram("flow.mmd", "Renamed");
      await store.moveSketch("board.tldr", "Pay");
      await store.deleteDiagram("Pay/context.puml");
      expect(saved().report).toBeUndefined();
    });
  });
});
