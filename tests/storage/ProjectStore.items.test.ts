import { describe, expect, it } from "vitest";
import { blankAdr } from "../../src/domain/adr";
import { newQualityItem } from "../../src/domain/quality";
import { blankRequirement } from "../../src/domain/requirements";
import { blankWorkPackage } from "../../src/domain/roadmap";
import type { ArchitectureRisk } from "../../src/domain/types";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const REQS = "P/requirements/requirements.json";
const RISKS = "P/risks/risks.json";
const QUALITY = "P/quality/characteristics.json";
const VISION = "P/vision/vision.json";
const META = "P/architect.json";

async function open() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store, read: (path: string) => JSON.parse(env.vault.text(path)!) };
}

const risk = (id: string, name = "Lock-in"): ArchitectureRisk => ({
  id, name, description: "", category: "technical", admPhase: "G", initialEffect: "marginal",
  initialFrequency: "occasional", mitigation: "", residualEffect: "marginal", residualFrequency: "occasional",
  owner: "", status: "identified", adrIds: [], notes: "",
});
const requirement = (statement: string) => ({ ...blankRequirement("functional", []), statement });
const ids = (items: { id: string }[]) => items.map((i) => i.id);

describe("Saving a requirement", () => {
  describe("when the file is missing", () => {
    it("creates it", async () => {
      const { store, read } = await open();
      await store.upsertRequirement(requirement("Export CSV"));
      expect(read(REQS).items).toHaveLength(1);
    });

    it("ends the file with a newline", async () => {
      const { env, store } = await open();
      await store.upsertRequirement(requirement("Export CSV"));
      expect(env.vault.text(REQS)!.endsWith("}\n")).toBe(true);
    });
  });

  describe("when it is saved again", () => {
    const saved = async () => {
      const loaded = await open();
      const item = requirement("Export CSV");
      await loaded.store.upsertRequirement(item);
      await loaded.store.upsertRequirement({ ...item, statement: "Export CSV daily" });
      return loaded.read(REQS).items;
    };

    it("replaces by id", async () => {
      expect(await saved()).toHaveLength(1);
    });

    it("keeps the edit", async () => {
      expect((await saved())[0].statement).toBe("Export CSV daily");
    });
  });

  describe("when it has no statement", () => {
    it("is refused", async () => {
      const { store } = await open();
      await expect(store.upsertRequirement(blankRequirement("functional", []))).rejects.toThrow("Requirement statement is required");
    });
  });

  describe("when someone else edited the file on disk in the meantime", () => {
    it("keeps their item", async () => {
      const { env, store, read } = await open();
      const a = requirement("A");
      await store.upsertRequirement(a);
      const b = { ...blankRequirement("functional", [a]), id: "REQ-099", statement: "B (external)" };
      env.vault.onBeforeProcess = () => {
        env.vault.poke(REQS, json({ items: [a, b] }));
        env.vault.onBeforeProcess = null;
      };
      await store.upsertRequirement({ ...a, statement: "A edited" });
      expect(read(REQS).items.map((i: { statement: string }) => i.statement)).toEqual(["A edited", "B (external)"]);
    });
  });

  describe("when the file cannot be parsed", () => {
    const broken = async () => {
      const loaded = await open();
      await loaded.env.vault.seed(REQS, "{ broken");
      await loaded.store.loadAll();
      return loaded;
    };

    it("refuses to save over it", async () => {
      const { store } = await broken();
      await expect(store.upsertRequirement(requirement("A"))).rejects.toThrow("requirements/requirements.json could not be read; fix or remove it before saving");
    });

    it("leaves it untouched", async () => {
      const { env, store } = await broken();
      await store.upsertRequirement(requirement("A")).catch(() => undefined);
      expect(env.vault.text(REQS)).toBe("{ broken");
    });
  });

  describe("when the file became unparseable after the last load", () => {
    const broken = async () => {
      const loaded = await open();
      await loaded.store.upsertRequirement(requirement("A"));
      loaded.env.vault.poke(REQS, "{ broken");
      return { ...loaded, result: loaded.store.upsertRequirement(requirement("B")) };
    };

    it("refuses", async () => {
      await expect((await broken()).result).rejects.toThrow("could not be read");
    });

    it("leaves it untouched", async () => {
      const { env, result } = await broken();
      await result.catch(() => undefined);
      expect(env.vault.text(REQS)).toBe("{ broken");
    });
  });
});

describe("Deleting a requirement", () => {
  it("deletes it by id", async () => {
    const { store, read } = await open();
    const a = requirement("A");
    await store.upsertRequirement(a);
    await store.deleteRequirement(a.id);
    expect(read(REQS).items).toEqual([]);
  });
});

describe("Saving quality characteristics", () => {
  const TRADEOFF = { id: "t1", leftId: "performance", rightId: "security", decision: "Lean fast", adrFileName: "" };

  describe("when an item is saved and deleted", () => {
    const seeded = async () => {
      const loaded = await open();
      await loaded.env.vault.seed(QUALITY, json({ items: [], tradeoffs: [TRADEOFF] }));
      const item = newQualityItem("performance", "q1");
      await loaded.store.upsertQualityItem(item);
      await loaded.store.upsertQualityItem({ ...item, driving: true });
      return loaded;
    };

    it("replaces the item by id", async () => {
      const { read } = await seeded();
      expect(read(QUALITY).items).toHaveLength(1);
    });

    it("keeps the edit", async () => {
      const { read } = await seeded();
      expect(read(QUALITY).items[0].driving).toBe(true);
    });

    it("leaves the trade-offs alone when saving", async () => {
      const { read } = await seeded();
      expect(read(QUALITY).tradeoffs).toHaveLength(1);
    });

    it("deletes the item by id", async () => {
      const { store, read } = await seeded();
      await store.deleteQualityItem("q1");
      expect(read(QUALITY).items).toEqual([]);
    });

    it("leaves the trade-offs alone when deleting", async () => {
      const { store, read } = await seeded();
      await store.deleteQualityItem("q1");
      expect(read(QUALITY).tradeoffs).toHaveLength(1);
    });
  });

  describe("when a characteristic is moved in the ranking", () => {
    const seeded = async () => {
      const loaded = await open();
      const items = ["performance", "security", "cost"].map((catalogId, i) => newQualityItem(catalogId, `q${i}`));
      await loaded.env.vault.seed(QUALITY, json({ items, tradeoffs: [TRADEOFF] }));
      return { ...loaded, items };
    };

    it("moves it earlier", async () => {
      const { store, read } = await seeded();
      await store.moveQualityItem("q2", 0);
      expect(ids(read(QUALITY).items)).toEqual(["q2", "q0", "q1"]);
    });

    it("moves it later", async () => {
      const { store, read } = await seeded();
      await store.moveQualityItem("q0", 2);
      expect(ids(read(QUALITY).items)).toEqual(["q1", "q2", "q0"]);
    });

    it("leaves the item itself alone", async () => {
      const { store, read, items } = await seeded();
      await store.moveQualityItem("q2", 0);
      expect(read(QUALITY).items[0]).toEqual(items[2]);
    });

    it("leaves the trade-offs alone", async () => {
      const { store, read } = await seeded();
      await store.moveQualityItem("q2", 0);
      expect(read(QUALITY).tradeoffs).toEqual([TRADEOFF]);
    });

    it("applies queued moves in order", async () => {
      const { store, read } = await seeded();
      await Promise.all([store.moveQualityItem("q0", 1), store.moveQualityItem("q0", 2)]);
      expect(ids(read(QUALITY).items)).toEqual(["q1", "q2", "q0"]);
    });
  });

  describe("when the id being moved is unknown", () => {
    it("keeps the order", async () => {
      const { env, store, read } = await open();
      const items = ["performance", "security"].map((catalogId, i) => newQualityItem(catalogId, `q${i}`));
      await env.vault.seed(QUALITY, json({ items, tradeoffs: [] }));
      await store.moveQualityItem("nope", 0);
      expect(ids(read(QUALITY).items)).toEqual(["q0", "q1"]);
    });
  });
});

describe("Saving a trade-off", () => {
  const twice = async () => {
    const loaded = await open();
    const first = await loaded.store.upsertTradeoff({ id: "new-1", leftId: "cost", rightId: "availability", decision: "a", adrFileName: "" });
    const second = await loaded.store.upsertTradeoff({ id: "new-2", leftId: "cost", rightId: "availability", decision: "b", adrFileName: "0001-x.md" });
    return { ...loaded, first, second };
  };

  it("keeps the id it is given for a new pair", async () => {
    expect((await twice()).first.id).toBe("new-1");
  });

  it("keeps the existing id when the pair is saved again", async () => {
    expect((await twice()).second).toEqual({ id: "new-1", leftId: "cost", rightId: "availability", decision: "b", adrFileName: "0001-x.md" });
  });

  it("keeps one trade-off per pair", async () => {
    expect((await twice()).read(QUALITY).tradeoffs).toHaveLength(1);
  });
});

describe("Saving risks", () => {
  describe("when two risks are saved", () => {
    const saved = async () => {
      const loaded = await open();
      await loaded.store.upsertRisk(risk("RSK-001"));
      await loaded.store.upsertRisk(risk("RSK-002", "Key person"));
      return loaded;
    };

    it("keeps both", async () => {
      expect(ids((await saved()).read(RISKS).items)).toEqual(["RSK-001", "RSK-002"]);
    });

    it("deletes one by id", async () => {
      const { store, read } = await saved();
      await store.deleteRisk("RSK-001");
      expect(ids(read(RISKS).items)).toEqual(["RSK-002"]);
    });
  });

  describe("when a risk has no name", () => {
    it("is refused", async () => {
      const { store } = await open();
      await expect(store.upsertRisk(risk("RSK-003", "  "))).rejects.toThrow("Risk name is required");
    });
  });
});

describe("Serialized writes", () => {
  it("gives two concurrent new decisions different numbers", async () => {
    const { store } = await open();
    const [a, b] = await Promise.all([
      store.saveAdr({ ...blankAdr("2026-01-01"), title: "Use Kafka" }),
      store.saveAdr({ ...blankAdr("2026-01-01"), title: "Use Postgres" }),
    ]);
    expect(new Set([a.id, b.id]).size).toBe(2);
  });

  describe("when a write fails", () => {
    it("fails that write", async () => {
      const { store } = await open();
      await expect(store.upsertRisk(risk("RSK-001", ""))).rejects.toThrow();
    });

    it("keeps the queue going", async () => {
      const { store } = await open();
      await store.upsertRisk(risk("RSK-001", "")).catch(() => undefined);
      await expect(store.upsertRisk(risk("RSK-001"))).resolves.toMatchObject({ id: "RSK-001" });
    });
  });

  describe("when an item is saved", () => {
    it("touches architect.json", async () => {
      const { store, read } = await open();
      const before = read(META).updated;
      await store.upsertRisk(risk("RSK-001"));
      expect(read(META).updated).not.toBe(before);
    });
  });
});

describe("Saving new items from the same snapshot", () => {
  describe("when two new requirements share a prefix", () => {
    const saved = async () => {
      const loaded = await open();
      await loaded.store.upsertRequirement({ ...blankRequirement("functional", []), id: "REQ-004", statement: "Existing" });
      const snapshot = loaded.read(REQS).items;
      const first = { ...blankRequirement("business-constraint", snapshot), statement: "A" };
      const second = { ...blankRequirement("business-constraint", snapshot), statement: "B" };
      return { ...loaded, first, second, savedFirst: await loaded.store.upsertRequirement(first, { isNew: true }), savedSecond: await loaded.store.upsertRequirement(second, { isNew: true }) };
    };

    it("starts them both with the same next number", async () => {
      const { first, second } = await saved();
      expect([first.id, second.id]).toEqual(["CON-005", "CON-005"]);
    });

    it("keeps the first's number", async () => {
      expect((await saved()).savedFirst.id).toBe("CON-005");
    });

    it("gives the second the next free number, keeping its prefix", async () => {
      expect((await saved()).savedSecond).toMatchObject({ id: "CON-006", statement: "B" });
    });

    it("saves them in order", async () => {
      expect((await saved()).read(REQS).items.map((i: { id: string; statement: string }) => [i.id, i.statement])).toEqual([["REQ-004", "Existing"], ["CON-005", "A"], ["CON-006", "B"]]);
    });
  });

  describe("when the id appeared on disk after the editor opened", () => {
    const saved = async () => {
      const loaded = await open();
      const mine = requirement("Mine");
      await loaded.env.vault.seed(REQS, json({ items: [{ ...mine, statement: "Synced" }] }));
      return { ...loaded, saved: await loaded.store.upsertRequirement(mine, { isNew: true }) };
    };

    it("renumbers it", async () => {
      expect((await saved()).saved.id).toBe("REQ-002");
    });

    it("keeps the synced item", async () => {
      expect((await saved()).read(REQS).items.map((i: { statement: string }) => i.statement)).toEqual(["Synced", "Mine"]);
    });
  });

  describe("when the item is not new", () => {
    it("still replaces by id", async () => {
      const { store, read } = await open();
      const a = requirement("A");
      await store.upsertRequirement(a, { isNew: true });
      await store.upsertRequirement({ ...a, statement: "A edited" });
      expect(read(REQS).items).toHaveLength(1);
    });
  });

  describe("when two new risks share an id", () => {
    const saved = async () => {
      const loaded = await open();
      return { ...loaded, first: await loaded.store.upsertRisk(risk("RSK-001", "First"), { isNew: true }), second: await loaded.store.upsertRisk(risk("RSK-001", "Second"), { isNew: true }) };
    };

    it("keeps the first's number", async () => {
      expect((await saved()).first.id).toBe("RSK-001");
    });

    it("gives the second the next free number", async () => {
      expect((await saved()).second).toMatchObject({ id: "RSK-002", name: "Second" });
    });

    it("saves them in order", async () => {
      expect((await saved()).read(RISKS).items.map((r: { id: string; name: string }) => [r.id, r.name])).toEqual([["RSK-001", "First"], ["RSK-002", "Second"]]);
    });
  });
});

describe("Touching architect.json after a save", () => {
  describe("when updating architect.json fails", () => {
    const failing = async () => {
      const loaded = await open();
      loaded.env.vault.poke(META, "{ broken");
      return loaded;
    };

    it("still resolves the save, so a retry can't duplicate the item", async () => {
      const { store } = await failing();
      await expect(store.upsertRisk(risk("RSK-001"), { isNew: true })).resolves.toMatchObject({ id: "RSK-001" });
    });

    it("writes the item", async () => {
      const { store, read } = await failing();
      await store.upsertRisk(risk("RSK-001"), { isNew: true });
      expect(read(RISKS).items).toHaveLength(1);
    });

    it("still saves a decision", async () => {
      const { store } = await failing();
      await expect(store.saveAdr({ ...blankAdr("2026-01-01"), title: "Use Kafka" })).resolves.toMatchObject({ id: "0001" });
    });
  });
});

describe("Saving over files the normalizer would drop entries from", () => {
  const cases: [string, string][] = [
    ["a root that is not an object", json([{ id: "REQ-001", statement: "A" }])],
    ["items that is not a list", json({ items: { id: "REQ-001" } })],
    ["an entry without an id", json({ items: [{ id: "REQ-001", statement: "A" }, { statement: "no id" }] })],
  ];
  const seeded = async (content: string) => {
    const loaded = await open();
    await loaded.env.vault.seed(REQS, content);
    await loaded.store.loadAll();
    return { ...loaded, result: loaded.store.upsertRequirement({ ...blankRequirement("functional", []), id: "REQ-009", statement: "B" }, { isNew: true }) };
  };

  describe.each(cases)("when the file has %s", (_label, content) => {
    it("reports it as a problem", async () => {
      const { store, result } = await seeded(content);
      await result.catch(() => undefined);
      expect(store.problems().map((p) => p.file)).toContain("requirements/requirements.json");
    });

    it("refuses to save over it", async () => {
      await expect((await seeded(content)).result).rejects.toThrow("requirements/requirements.json could not be read; fix or remove it before saving");
    });

    it("leaves it untouched", async () => {
      const { env, result } = await seeded(content);
      await result.catch(() => undefined);
      expect(env.vault.text(REQS)).toBe(content);
    });
  });

  describe("when an id-less entry appears after the last load", () => {
    const appeared = async () => {
      const loaded = await open();
      await loaded.store.upsertRisk(risk("RSK-001"));
      const content = json({ items: [risk("RSK-001"), { name: "no id" }] });
      loaded.env.vault.poke(RISKS, content);
      return { ...loaded, content, result: loaded.store.upsertRisk(risk("RSK-001", "Edited")) };
    };

    it("refuses", async () => {
      await expect((await appeared()).result).rejects.toThrow("risks/risks.json could not be read");
    });

    it("leaves it untouched", async () => {
      const { env, content, result } = await appeared();
      await result.catch(() => undefined);
      expect(env.vault.text(RISKS)).toBe(content);
    });
  });

  describe("when the quality file's trade-offs have an entry without an id", () => {
    const seededQuality = async () => {
      const loaded = await open();
      const content = json({ items: [], tradeoffs: [{ leftId: "cost", rightId: "availability" }] });
      await loaded.env.vault.seed(QUALITY, content);
      await loaded.store.loadAll();
      return { ...loaded, content };
    };

    it("reports it as a problem", async () => {
      const { store } = await seededQuality();
      expect(store.problems().map((p) => p.file)).toContain("quality/characteristics.json");
    });

    it("refuses to save an item", async () => {
      const { store } = await seededQuality();
      await expect(store.upsertQualityItem(newQualityItem("performance", "q1"))).rejects.toThrow("could not be read");
    });

    it("leaves it untouched", async () => {
      const { env, store, content } = await seededQuality();
      await store.upsertQualityItem(newQualityItem("performance", "q1")).catch(() => undefined);
      expect(env.vault.text(QUALITY)).toBe(content);
    });
  });

  describe("when the file has no collection key", () => {
    const seededEmpty = async () => {
      const loaded = await open();
      await loaded.env.vault.seed(RISKS, json({}));
      await loaded.store.loadAll();
      return loaded;
    };

    it("reports no problem", async () => {
      expect((await seededEmpty()).store.problems()).toEqual([]);
    });

    it("accepts a save", async () => {
      await expect((await seededEmpty()).store.upsertRisk(risk("RSK-001"))).resolves.toMatchObject({ id: "RSK-001" });
    });
  });
});

describe("Saving over the vision file", () => {
  const cases: [string, string, string][] = [
    ["a root that is not an object", json(["important", "stuff"]), ""],
    ["a list that is not a list", json({ vision: "V", goals: { a: 1 } }), "V"],
    ["entries that are not text", json({ vision: "V", drivers: [{ text: "Faster" }, "Cheaper"] }), "V"],
  ];
  const seeded = async (content: string) => {
    const loaded = await open();
    await loaded.env.vault.seed(VISION, content);
    const snapshot = await loaded.store.loadAll();
    return { ...loaded, snapshot, result: loaded.store.saveVision({ ...snapshot.vision, vision: "Replaced" }) };
  };

  describe.each(cases)("when the file has %s", (_label, content, readVision) => {
    it("reports it as a problem", async () => {
      const { store, result } = await seeded(content);
      await result.catch(() => undefined);
      expect(store.problems().map((p) => p.file)).toContain("vision/vision.json");
    });

    it("loads what it can", async () => {
      expect((await seeded(content)).snapshot.vision.vision).toBe(readVision);
    });

    it("refuses to save over it", async () => {
      await expect((await seeded(content)).result).rejects.toThrow("vision/vision.json could not be read; fix or remove it before saving");
    });

    it("leaves it untouched", async () => {
      const { env, result } = await seeded(content);
      await result.catch(() => undefined);
      expect(env.vault.text(VISION)).toBe(content);
    });
  });

  describe("when the lists are text lists or the single-text form an earlier version wrote", () => {
    const loaded = async () => {
      const opened = await open();
      await opened.env.vault.seed(VISION, json({ vision: "V", goals: "One\nTwo", drivers: ["Faster"] }));
      return { ...opened, snapshot: await opened.store.loadAll() };
    };

    it("reports no problem", async () => {
      expect((await loaded()).store.problems()).toEqual([]);
    });

    it("reads the single text as entries", async () => {
      expect((await loaded()).snapshot.vision.goals).toEqual(["One", "Two"]);
    });

    it("saves them as lists", async () => {
      const { store, snapshot, read } = await loaded();
      await store.saveVision({ ...snapshot.vision, vision: "V2" });
      expect(read(VISION)).toMatchObject({ vision: "V2", goals: ["One", "Two"], drivers: ["Faster"] });
    });
  });
});

describe("Saving into a project that is gone", () => {
  describe("when it was deleted", () => {
    const gone = async () => {
      const loaded = await open();
      await loaded.store.upsertRequirement(requirement("Keep"));
      await loaded.env.vault.delete(loaded.env.vault.getFolderByPath("P")!);
      return loaded;
    };

    it("refuses a late requirement", async () => {
      const { store } = await gone();
      await expect(store.upsertRequirement({ ...blankRequirement("functional", []), id: "REQ-009", statement: "Late" })).rejects.toThrow("not an Architect Companion project");
    });

    it("refuses a late decision", async () => {
      const { store } = await gone();
      await expect(store.saveAdr({ ...blankAdr("2026-01-01"), title: "Late" })).rejects.toThrow("not an Architect Companion project");
    });

    it("refuses a late diagram", async () => {
      const { store } = await gone();
      await expect(store.createDiagram("Late", "mermaid", "graph TD\n")).rejects.toThrow("not an Architect Companion project");
    });

    it("refuses a late note", async () => {
      const { store } = await gone();
      await expect(store.createNote("Late", "x", "")).rejects.toThrow("not an Architect Companion project");
    });

    it("does not bring the folder back", async () => {
      const { env, store } = await gone();
      await store.upsertRequirement(requirement("Late")).catch(() => undefined);
      expect(env.vault.getAbstractFileByPath("P")).toBeNull();
    });
  });

  describe("when it was renamed", () => {
    const renamed = async () => {
      const loaded = await open();
      await loaded.env.vault.seed(REQS, json({ items: [] }));
      await loaded.env.vault.rename(loaded.env.vault.getFolderByPath("P")!, "Q");
      return { ...loaded, result: loaded.store.upsertRequirement(requirement("Late")) };
    };

    it("refuses a late save", async () => {
      await expect((await renamed()).result).rejects.toThrow("not an Architect Companion project");
    });

    it("does not recreate the old folder", async () => {
      const { env, result } = await renamed();
      await result.catch(() => undefined);
      expect(env.vault.getAbstractFileByPath("P")).toBeNull();
    });

    it("leaves the renamed project's file alone", async () => {
      const { env, result } = await renamed();
      await result.catch(() => undefined);
      expect(JSON.parse(env.vault.text("Q/requirements/requirements.json")!)).toEqual({ items: [] });
    });
  });
});

describe("Saving decisions that change under an open editor", () => {
  describe("when the decision was deleted", () => {
    const deleted = async () => {
      const loaded = await open();
      const saved = await loaded.store.saveAdr({ ...blankAdr("2026-01-01"), title: "Use Postgres" });
      await loaded.store.deleteAdr(saved.fileName);
      return { ...loaded, saved, result: loaded.store.saveAdr({ ...saved, context: "edited" }) };
    };

    it("refuses the editor's save", async () => {
      await expect((await deleted()).result).rejects.toThrow("no longer exists");
    });

    it("does not bring it back", async () => {
      const { env, saved, result } = await deleted();
      await result.catch(() => undefined);
      expect(env.vault.getAbstractFileByPath(`P/decisions/${saved.fileName}`)).toBeNull();
    });
  });

  describe("when the file name carries no number", () => {
    const saved = async () => {
      const loaded = await open();
      await loaded.env.vault.seed("P/decisions/adr-001-use-x.md", "---\ntitle: Use X\n---\n\n## Decision\n\nX.\n");
      await loaded.env.vault.seed("P/decisions/0004-other.md", '---\nid: "0004"\ntitle: Other\n---\n');
      const [first] = (await loaded.store.listAdrs()).filter((adr) => adr.fileName === "adr-001-use-x.md");
      return { ...loaded, first, saved: await loaded.store.saveAdr({ ...first, context: "Why" }) };
    };

    it("has no id before saving", async () => {
      expect((await saved()).first.id).toBe("");
    });

    it("numbers it when it is saved, so links to it are unambiguous", async () => {
      expect((await saved()).saved.id).toBe("0005");
    });

    it("writes the number to the file", async () => {
      expect((await saved()).env.vault.text("P/decisions/adr-001-use-x.md")).toContain('id: "0005"');
    });
  });
});

describe("Ids of deleted items", () => {
  describe("when a requirement is deleted", () => {
    const deleted = async () => {
      const loaded = await open();
      const one = await loaded.store.upsertRequirement({ ...blankRequirement("functional", []), statement: "One" }, { isNew: true });
      const two = await loaded.store.upsertRequirement({ ...blankRequirement("functional", [one]), statement: "Two" }, { isNew: true });
      await loaded.store.deleteRequirement(two.id);
      const three = await loaded.store.upsertRequirement({ ...blankRequirement("functional", [one]), statement: "Three" }, { isNew: true });
      return { ...loaded, two, three };
    };

    it("is not given to the next new item, so a stale link cannot attach to it", async () => {
      const { two, three } = await deleted();
      expect(three.id).not.toBe(two.id);
    });

    it("is recorded in architect.json", async () => {
      const { read, two } = await deleted();
      expect(read(META).retiredIds).toEqual([two.id]);
    });
  });

  describe("when a work package is deleted", () => {
    it("is skipped for the next work package", async () => {
      const { store } = await open();
      const wp = await store.upsertWorkPackage({ ...blankWorkPackage([]), name: "A" }, { isNew: true });
      await store.deleteWorkPackage(wp.id);
      expect((await store.upsertWorkPackage({ ...blankWorkPackage([]), name: "B" }, { isNew: true })).id).not.toBe(wp.id);
    });
  });

  describe("when a risk is deleted", () => {
    it("is skipped for the next risk", async () => {
      const { store } = await open();
      const first = await store.upsertRisk(risk("RSK-001"), { isNew: true });
      await store.deleteRisk(first.id);
      expect((await store.upsertRisk(risk("RSK-001", "Other"), { isNew: true })).id).not.toBe("RSK-001");
    });
  });

  describe("when a decision is deleted", () => {
    it("is not reused for the next decision", async () => {
      const { store } = await open();
      const first = await store.saveAdr({ ...blankAdr("2026-01-01"), title: "First" });
      const second = await store.saveAdr({ ...blankAdr("2026-01-01"), title: "Second" });
      await store.deleteAdr(second.fileName);
      const third = await store.saveAdr({ ...blankAdr("2026-01-01"), title: "Third" });
      expect([first.id, second.id, third.id]).toEqual(["0001", "0002", "0003"]);
    });
  });

  describe("when nothing numbered was deleted", () => {
    it("adds nothing to architect.json", async () => {
      const { store, read } = await open();
      await store.upsertRequirement({ ...blankRequirement("functional", []), statement: "One" }, { isNew: true });
      expect(read(META)).not.toHaveProperty("retiredIds");
    });
  });

  describe("when architect.json is edited afterwards", () => {
    it("survives other edits to it", async () => {
      const { store, read } = await open();
      const made = await store.upsertRequirement({ ...blankRequirement("functional", []), statement: "Two" }, { isNew: true });
      await store.deleteRequirement(made.id);
      await store.updateMeta("Renamed", "d");
      expect(read(META).retiredIds).toEqual([made.id]);
    });
  });
});

describe("Duplicate ids in a data file", () => {
  const duplicated = async () => {
    const loaded = await open();
    await loaded.env.vault.seed(RISKS, json({ items: [risk("RSK-001"), risk("RSK-001", "Another")] }));
    const store = await ProjectStore.open(loaded.env.ports, "P");
    await store.loadAll();
    return { ...loaded, store };
  };

  it("makes the file unreadable", async () => {
    const { store } = await duplicated();
    expect(store.problems().map((problem) => problem.message)).toEqual(['risks/risks.json could not be read: "items" has more than one entry with the id RSK-001']);
  });

  it("refuses a delete, instead of removing every entry that shares the id", async () => {
    const { store } = await duplicated();
    await expect(store.deleteRisk("RSK-001")).rejects.toThrow("could not be read");
  });

  it("leaves both entries", async () => {
    const { store, read } = await duplicated();
    await store.deleteRisk("RSK-001").catch(() => undefined);
    expect(read(RISKS).items).toHaveLength(2);
  });
});

describe("Writing architect.json while the cached read is stale", () => {
  describe("when it was changed on disk", () => {
    const written = async () => {
      const loaded = await open();
      loaded.env.vault.holdStale(META);
      loaded.env.vault.poke(META, json({ schemaVersion: 2, name: "Renamed elsewhere", description: "d", created: "c", updated: "u", extra: { kept: true } }));
      await loaded.store.upsertRequirement({ ...blankRequirement("functional", []), statement: "One" }, { isNew: true });
      return loaded.read(META);
    };

    it("keeps the schemaVersion, name and unknown field changed on disk", async () => {
      expect(await written()).toMatchObject({ schemaVersion: 2, name: "Renamed elsewhere", extra: { kept: true } });
    });

    it("updates the timestamp", async () => {
      expect((await written()).updated).not.toBe("u");
    });
  });

  describe("when a business block is saved", () => {
    it("stamps the highest format", async () => {
      const { env, store, read } = await open();
      env.vault.holdStale(META);
      env.vault.poke(META, json({ schemaVersion: 2, name: "P", description: "", created: "c", updated: "u" }));
      await store.upsertBlock({
        id: "b1", name: "Billing", kind: "Business capability", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "business", change: "",
      });
      expect(read(META)).toMatchObject({ schemaVersion: 2, name: "P" });
    });
  });
});

describe("Saving a decision that supersedes one that has vanished", () => {
  const saved = async () => {
    const loaded = await open();
    const first = await loaded.store.saveAdr({ ...blankAdr("2026-01-01"), title: "First" });
    await loaded.env.vault.delete(loaded.env.vault.getFileByPath(`P/decisions/${first.fileName}`)!);
    return { ...loaded, first, second: await loaded.store.saveAdr({ ...blankAdr("2026-02-01"), title: "Second", supersedes: first.id }) };
  };

  it("saves it", async () => {
    expect((await saved()).second.fileName).toBeTruthy();
  });

  it("does not bring the deleted decision back", async () => {
    const { env, first } = await saved();
    expect(env.vault.getFileByPath(`P/decisions/${first.fileName}`)).toBeNull();
  });

  it("lists only the new decision", async () => {
    const { store } = await saved();
    expect((await store.listAdrs()).map((adr) => adr.title)).toEqual(["Second"]);
  });
});

describe("Reading project files saved with a byte order mark", () => {
  const bommed = async () => {
    const loaded = await open();
    await loaded.env.vault.seed(META, `﻿${json({ schemaVersion: 1, name: "P", description: "", created: "c", updated: "u" })}`);
    await loaded.env.vault.seed(RISKS, `﻿${json({ items: [risk("RSK-001")] })}`);
    const store = await ProjectStore.open(loaded.env.ports, "P");
    return { ...loaded, store };
  };

  it("reads them", async () => {
    const { store } = await bommed();
    expect((await store.loadAll()).risks.items.map((item) => item.id)).toEqual(["RSK-001"]);
  });

  it("reports no problem", async () => {
    const { store } = await bommed();
    await store.loadAll();
    expect(store.problems()).toEqual([]);
  });

  it("saves over them like any other", async () => {
    const { store, read } = await bommed();
    await store.upsertRisk(risk("RSK-002", "Second"), { isNew: false });
    expect(read(RISKS).items).toHaveLength(2);
  });

  describe("when architect.json is not JSON", () => {
    it("names the parse error", async () => {
      const { env } = await open();
      await env.vault.seed(META, "{ nope");
      await expect(ProjectStore.open(env.ports, "P")).rejects.toThrow(/architect.json could not be read: .+/);
    });
  });
});
