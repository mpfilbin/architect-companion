import { beforeEach, describe, expect, it } from "vitest";
import { blankAdr } from "../../src/domain/adr";
import { newQualityItem } from "../../src/domain/quality";
import { blankRequirement } from "../../src/domain/requirements";
import { blankWorkPackage } from "../../src/domain/roadmap";
import type { ArchitectureRisk } from "../../src/domain/types";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

let env: ReturnType<typeof makeApp>;
let store: ProjectStore;

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const read = (path: string) => JSON.parse(env.vault.text(path)!);

beforeEach(async () => {
  env = makeApp();
  await seedProject(env.vault, "P");
  store = await ProjectStore.open(env.app, "P");
});

const risk = (id: string, name = "Lock-in"): ArchitectureRisk => ({
  id, name, description: "", category: "technical", admPhase: "G", initialEffect: "marginal",
  initialFrequency: "occasional", mitigation: "", residualEffect: "marginal", residualFrequency: "occasional",
  owner: "", status: "identified", adrIds: [], notes: "",
});

describe("requirements", () => {
  it("creates the file when missing, then replaces by id", async () => {
    const item = { ...blankRequirement("functional", []), statement: "Export CSV" };
    await store.upsertRequirement(item);
    expect(read("P/requirements/requirements.json").items).toHaveLength(1);
    await store.upsertRequirement({ ...item, statement: "Export CSV daily" });
    const items = read("P/requirements/requirements.json").items;
    expect(items).toHaveLength(1);
    expect(items[0].statement).toBe("Export CSV daily");
    expect(env.vault.text("P/requirements/requirements.json")!.endsWith("}\n")).toBe(true);
  });

  it("requires a statement", async () => {
    await expect(store.upsertRequirement(blankRequirement("functional", []))).rejects.toThrow(
      "Requirement statement is required",
    );
  });

  it("keeps an item someone else edited on disk in the meantime", async () => {
    const a = { ...blankRequirement("functional", []), statement: "A" };
    await store.upsertRequirement(a);
    const b = { ...blankRequirement("functional", [a]), id: "REQ-099", statement: "B (external)" };
    env.vault.onBeforeProcess = () => {
      env.vault.poke("P/requirements/requirements.json", json({ items: [a, b] }));
      env.vault.onBeforeProcess = null;
    };
    await store.upsertRequirement({ ...a, statement: "A edited" });
    expect(read("P/requirements/requirements.json").items.map((i: { statement: string }) => i.statement)).toEqual([
      "A edited",
      "B (external)",
    ]);
  });

  it("deletes by id", async () => {
    const a = { ...blankRequirement("functional", []), statement: "A" };
    await store.upsertRequirement(a);
    await store.deleteRequirement(a.id);
    expect(read("P/requirements/requirements.json").items).toEqual([]);
  });

  it("refuses to save over an unparseable file and leaves it untouched", async () => {
    await env.vault.seed("P/requirements/requirements.json", "{ broken");
    await store.loadAll();
    await expect(store.upsertRequirement({ ...blankRequirement("functional", []), statement: "A" })).rejects.toThrow(
      "requirements/requirements.json could not be read; fix or remove it before saving",
    );
    expect(env.vault.text("P/requirements/requirements.json")).toBe("{ broken");
  });

  it("refuses when the file became unparseable after the last load", async () => {
    await store.upsertRequirement({ ...blankRequirement("functional", []), statement: "A" });
    env.vault.poke("P/requirements/requirements.json", "{ broken");
    await expect(store.upsertRequirement({ ...blankRequirement("functional", []), statement: "B" })).rejects.toThrow(
      "could not be read",
    );
    expect(env.vault.text("P/requirements/requirements.json")).toBe("{ broken");
  });
});

describe("quality", () => {
  it("upserts and deletes items without touching trade-offs", async () => {
    await env.vault.seed("P/quality/characteristics.json", json({ items: [], tradeoffs: [
      { id: "t1", leftId: "performance", rightId: "security", decision: "Lean fast", adrFileName: "" },
    ] }));
    const item = newQualityItem("performance", "q1");
    await store.upsertQualityItem(item);
    await store.upsertQualityItem({ ...item, driving: true });
    let doc = read("P/quality/characteristics.json");
    expect(doc.items).toHaveLength(1);
    expect(doc.items[0].driving).toBe(true);
    expect(doc.tradeoffs).toHaveLength(1);
    await store.deleteQualityItem("q1");
    doc = read("P/quality/characteristics.json");
    expect(doc.items).toEqual([]);
    expect(doc.tradeoffs).toHaveLength(1);
  });

  it("moves a characteristic in the ranking without touching the others or the trade-offs", async () => {
    const tradeoffs = [{ id: "t1", leftId: "performance", rightId: "security", decision: "Lean fast", adrFileName: "" }];
    const items = ["performance", "security", "cost"].map((catalogId, i) => newQualityItem(catalogId, `q${i}`));
    await env.vault.seed("P/quality/characteristics.json", json({ items, tradeoffs }));
    await store.moveQualityItem("q2", 0);
    let doc = read("P/quality/characteristics.json");
    expect(doc.items.map((i: { id: string }) => i.id)).toEqual(["q2", "q0", "q1"]);
    expect(doc.items[0]).toEqual(items[2]);
    expect(doc.tradeoffs).toEqual(tradeoffs);
    await store.moveQualityItem("q2", 2);
    doc = read("P/quality/characteristics.json");
    expect(doc.items.map((i: { id: string }) => i.id)).toEqual(["q0", "q1", "q2"]);
  });

  it("keeps the order when moving an unknown id", async () => {
    const items = ["performance", "security"].map((catalogId, i) => newQualityItem(catalogId, `q${i}`));
    await env.vault.seed("P/quality/characteristics.json", json({ items, tradeoffs: [] }));
    await store.moveQualityItem("nope", 0);
    expect(read("P/quality/characteristics.json").items.map((i: { id: string }) => i.id)).toEqual(["q0", "q1"]);
  });

  it("applies queued moves in order", async () => {
    const items = ["performance", "security", "cost"].map((catalogId, i) => newQualityItem(catalogId, `q${i}`));
    await env.vault.seed("P/quality/characteristics.json", json({ items, tradeoffs: [] }));
    await Promise.all([store.moveQualityItem("q0", 1), store.moveQualityItem("q0", 2)]);
    expect(read("P/quality/characteristics.json").items.map((i: { id: string }) => i.id)).toEqual(["q1", "q2", "q0"]);
  });

  it("upserts trade-offs by their pair, keeping the existing id", async () => {
    const first = await store.upsertTradeoff({ id: "new-1", leftId: "cost", rightId: "availability", decision: "a", adrFileName: "" });
    expect(first.id).toBe("new-1");
    const second = await store.upsertTradeoff({ id: "new-2", leftId: "cost", rightId: "availability", decision: "b", adrFileName: "0001-x.md" });
    expect(second).toEqual({ id: "new-1", leftId: "cost", rightId: "availability", decision: "b", adrFileName: "0001-x.md" });
    expect(read("P/quality/characteristics.json").tradeoffs).toHaveLength(1);
  });
});

describe("risks", () => {
  it("upserts, requires a name, and deletes", async () => {
    await store.upsertRisk(risk("RSK-001"));
    await store.upsertRisk(risk("RSK-002", "Key person"));
    expect(read("P/risks/risks.json").items.map((r: { id: string }) => r.id)).toEqual(["RSK-001", "RSK-002"]);
    await expect(store.upsertRisk(risk("RSK-003", "  "))).rejects.toThrow("Risk name is required");
    await store.deleteRisk("RSK-001");
    expect(read("P/risks/risks.json").items.map((r: { id: string }) => r.id)).toEqual(["RSK-002"]);
  });
});

describe("serialized writes", () => {
  it("gives two concurrent new decisions different numbers", async () => {
    const [a, b] = await Promise.all([
      store.saveAdr({ ...blankAdr("2026-01-01"), title: "Use Kafka" }),
      store.saveAdr({ ...blankAdr("2026-01-01"), title: "Use Postgres" }),
    ]);
    expect(new Set([a.id, b.id]).size).toBe(2);
  });

  it("keeps the queue going after a failed write", async () => {
    await expect(store.upsertRisk(risk("RSK-001", ""))).rejects.toThrow();
    await expect(store.upsertRisk(risk("RSK-001"))).resolves.toMatchObject({ id: "RSK-001" });
  });

  it("touches architect.json on item saves", async () => {
    const before = read("P/architect.json").updated;
    await store.upsertRisk(risk("RSK-001"));
    expect(read("P/architect.json").updated).not.toBe(before);
  });
});

describe("new items saved from the same snapshot", () => {
  it("gives the second new requirement the next free number, keeping its prefix", async () => {
    await store.upsertRequirement({ ...blankRequirement("functional", []), id: "REQ-004", statement: "Existing" });
    const snapshot = read("P/requirements/requirements.json").items;
    const first = { ...blankRequirement("business-constraint", snapshot), statement: "A" };
    const second = { ...blankRequirement("business-constraint", snapshot), statement: "B" };
    expect([first.id, second.id]).toEqual(["CON-005", "CON-005"]);
    const savedFirst = await store.upsertRequirement(first, { isNew: true });
    const savedSecond = await store.upsertRequirement(second, { isNew: true });
    expect(savedFirst.id).toBe("CON-005");
    expect(savedSecond).toMatchObject({ id: "CON-006", statement: "B" });
    expect(read("P/requirements/requirements.json").items.map((i: { id: string; statement: string }) => [i.id, i.statement])).toEqual([
      ["REQ-004", "Existing"],
      ["CON-005", "A"],
      ["CON-006", "B"],
    ]);
  });

  it("renumbers when the id appeared on disk after the editor opened", async () => {
    const mine = { ...blankRequirement("functional", []), statement: "Mine" };
    await env.vault.seed("P/requirements/requirements.json", json({ items: [{ ...mine, statement: "Synced" }] }));
    const saved = await store.upsertRequirement(mine, { isNew: true });
    expect(saved.id).toBe("REQ-002");
    expect(read("P/requirements/requirements.json").items.map((i: { statement: string }) => i.statement)).toEqual(["Synced", "Mine"]);
  });

  it("still replaces by id when the item is not new", async () => {
    const a = { ...blankRequirement("functional", []), statement: "A" };
    await store.upsertRequirement(a, { isNew: true });
    await store.upsertRequirement({ ...a, statement: "A edited" });
    expect(read("P/requirements/requirements.json").items).toHaveLength(1);
  });

  it("gives the second new risk the next free number", async () => {
    const savedFirst = await store.upsertRisk(risk("RSK-001", "First"), { isNew: true });
    const savedSecond = await store.upsertRisk(risk("RSK-001", "Second"), { isNew: true });
    expect(savedFirst.id).toBe("RSK-001");
    expect(savedSecond).toMatchObject({ id: "RSK-002", name: "Second" });
    expect(read("P/risks/risks.json").items.map((r: { id: string; name: string }) => [r.id, r.name])).toEqual([
      ["RSK-001", "First"],
      ["RSK-002", "Second"],
    ]);
  });
});

describe("architect.json touch is best-effort", () => {
  it("resolves the save when updating architect.json fails, so a retry can't duplicate the item", async () => {
    env.vault.poke("P/architect.json", "{ broken");
    await expect(store.upsertRisk(risk("RSK-001"), { isNew: true })).resolves.toMatchObject({ id: "RSK-001" });
    expect(read("P/risks/risks.json").items).toHaveLength(1);
    await expect(store.saveAdr({ ...blankAdr("2026-01-01"), title: "Use Kafka" })).resolves.toMatchObject({ id: "0001" });
  });
});

describe("files the normalizer would drop entries from", () => {
  const cases: [string, string, string][] = [
    ["a root that is not an object", "P/requirements/requirements.json", json([{ id: "REQ-001", statement: "A" }])],
    ["items that is not a list", "P/requirements/requirements.json", json({ items: { id: "REQ-001" } })],
    ["an entry without an id", "P/requirements/requirements.json", json({ items: [{ id: "REQ-001", statement: "A" }, { statement: "no id" }] })],
  ];

  for (const [label, path, content] of cases) {
    it(`refuses to save over ${label}, leaves it untouched and reports it`, async () => {
      await env.vault.seed(path, content);
      await store.loadAll();
      expect(store.problems().map((p) => p.file)).toContain("requirements/requirements.json");
      await expect(store.upsertRequirement({ ...blankRequirement("functional", []), id: "REQ-009", statement: "B" }, { isNew: true })).rejects.toThrow(
        "requirements/requirements.json could not be read; fix or remove it before saving",
      );
      expect(env.vault.text(path)).toBe(content);
    });
  }

  it("refuses when an id-less entry appears after the last load", async () => {
    await store.upsertRisk(risk("RSK-001"));
    const content = json({ items: [risk("RSK-001"), { name: "no id" }] });
    env.vault.poke("P/risks/risks.json", content);
    await expect(store.upsertRisk(risk("RSK-001", "Edited"))).rejects.toThrow("risks/risks.json could not be read");
    expect(env.vault.text("P/risks/risks.json")).toBe(content);
  });

  it("checks both collections in the quality file", async () => {
    const content = json({ items: [], tradeoffs: [{ leftId: "cost", rightId: "availability" }] });
    await env.vault.seed("P/quality/characteristics.json", content);
    await store.loadAll();
    expect(store.problems().map((p) => p.file)).toContain("quality/characteristics.json");
    await expect(store.upsertQualityItem(newQualityItem("performance", "q1"))).rejects.toThrow("could not be read");
    expect(env.vault.text("P/quality/characteristics.json")).toBe(content);
  });

  it("accepts a file with no collection key", async () => {
    await env.vault.seed("P/risks/risks.json", json({}));
    await store.loadAll();
    expect(store.problems()).toEqual([]);
    await expect(store.upsertRisk(risk("RSK-001"))).resolves.toMatchObject({ id: "RSK-001" });
  });
});

describe("the vision file", () => {
  const VISION = "P/vision/vision.json";
  const cases: [string, string][] = [
    ["a root that is not an object", json(["important", "stuff"])],
    ["a list that is not a list", json({ vision: "V", goals: { a: 1 } })],
    ["entries that are not text", json({ vision: "V", drivers: [{ text: "Faster" }, "Cheaper"] })],
  ];

  for (const [label, content] of cases) {
    it(`refuses to save over ${label}, leaves it untouched and reports it`, async () => {
      await env.vault.seed(VISION, content);
      const snapshot = await store.loadAll();
      expect(store.problems().map((p) => p.file)).toContain("vision/vision.json");
      expect(snapshot.vision.vision).toBe(label === "a root that is not an object" ? "" : "V");
      await expect(store.saveVision({ ...snapshot.vision, vision: "Replaced" })).rejects.toThrow("vision/vision.json could not be read; fix or remove it before saving");
      expect(env.vault.text(VISION)).toBe(content);
    });
  }

  it("still saves text lists, and the single-text form an earlier version wrote", async () => {
    await env.vault.seed(VISION, json({ vision: "V", goals: "One\nTwo", drivers: ["Faster"] }));
    const snapshot = await store.loadAll();
    expect(store.problems()).toEqual([]);
    expect(snapshot.vision.goals).toEqual(["One", "Two"]);
    await store.saveVision({ ...snapshot.vision, vision: "V2" });
    expect(read(VISION)).toMatchObject({ vision: "V2", goals: ["One", "Two"], drivers: ["Faster"] });
  });
});

describe("a project that is gone", () => {
  it("is not brought back by a late save, whether it was deleted or renamed", async () => {
    await store.upsertRequirement({ ...blankRequirement("functional", []), statement: "Keep" });
    await env.vault.delete(env.vault.getFolderByPath("P")!);
    for (const attempt of [
      () => store.upsertRequirement({ ...blankRequirement("functional", []), id: "REQ-009", statement: "Late" }),
      () => store.saveAdr({ ...blankAdr("2026-01-01"), title: "Late" }),
      () => store.createDiagram("Late", "mermaid", "graph TD\n"),
      () => store.createNote("Late", "x", ""),
    ]) {
      await expect(attempt()).rejects.toThrow("not an Architect Companion project");
    }
    expect(env.vault.getAbstractFileByPath("P")).toBeNull();
  });

  it("does not recreate a project folder that was renamed", async () => {
    await env.vault.seed("P/requirements/requirements.json", json({ items: [] }));
    await env.vault.rename(env.vault.getFolderByPath("P")!, "Q");
    await expect(store.upsertRequirement({ ...blankRequirement("functional", []), statement: "Late" })).rejects.toThrow("not an Architect Companion project");
    expect(env.vault.getAbstractFileByPath("P")).toBeNull();
    expect(JSON.parse(env.vault.text("Q/requirements/requirements.json")!)).toEqual({ items: [] });
  });
});

describe("decisions that change under an open editor", () => {
  it("does not bring a deleted decision back when the editor saves", async () => {
    const saved = await store.saveAdr({ ...blankAdr("2026-01-01"), title: "Use Postgres" });
    await store.deleteAdr(saved.fileName);
    await expect(store.saveAdr({ ...saved, context: "edited" })).rejects.toThrow("no longer exists");
    expect(env.vault.getAbstractFileByPath(`P/decisions/${saved.fileName}`)).toBeNull();
  });

  it("numbers a decision whose file name carries no number when it is saved, so links to it are unambiguous", async () => {
    await env.vault.seed("P/decisions/adr-001-use-x.md", "---\ntitle: Use X\n---\n\n## Decision\n\nX.\n");
    await env.vault.seed("P/decisions/0004-other.md", "---\nid: \"0004\"\ntitle: Other\n---\n");
    const [first] = (await store.listAdrs()).filter((adr) => adr.fileName === "adr-001-use-x.md");
    expect(first.id).toBe("");
    const saved = await store.saveAdr({ ...first, context: "Why" });
    expect(saved.id).toBe("0005");
    expect(env.vault.text("P/decisions/adr-001-use-x.md")).toContain('id: "0005"');
  });
});


describe("ids of deleted items", () => {
  const META = "P/architect.json";

  it("are not given to the next new item, so a stale link cannot attach to it", async () => {
    const one = await store.upsertRequirement({ ...blankRequirement("functional", []), statement: "One" }, { isNew: true });
    const two = await store.upsertRequirement({ ...blankRequirement("functional", [one]), statement: "Two" }, { isNew: true });
    await store.deleteRequirement(two.id);
    const three = await store.upsertRequirement({ ...blankRequirement("functional", [one]), statement: "Three" }, { isNew: true });
    expect(three.id).not.toBe(two.id);
    expect(read(META).retiredIds).toEqual([two.id]);
  });

  it("are skipped for every kind of numbered item", async () => {
    const wp = await store.upsertWorkPackage({ ...blankWorkPackage([]), name: "A" }, { isNew: true });
    await store.deleteWorkPackage(wp.id);
    expect((await store.upsertWorkPackage({ ...blankWorkPackage([]), name: "B" }, { isNew: true })).id).not.toBe(wp.id);
    const risk1 = await store.upsertRisk(risk("RSK-001"), { isNew: true });
    await store.deleteRisk(risk1.id);
    expect((await store.upsertRisk(risk("RSK-001", "Other"), { isNew: true })).id).not.toBe("RSK-001");
  });

  it("are not reused for decisions either", async () => {
    const first = await store.saveAdr({ ...blankAdr("2026-01-01"), title: "First" });
    const second = await store.saveAdr({ ...blankAdr("2026-01-01"), title: "Second" });
    await store.deleteAdr(second.fileName);
    const third = await store.saveAdr({ ...blankAdr("2026-01-01"), title: "Third" });
    expect([first.id, second.id, third.id]).toEqual(["0001", "0002", "0003"]);
  });

  it("add nothing to architect.json when nothing numbered was deleted, and survive other edits to it", async () => {
    await store.upsertRequirement({ ...blankRequirement("functional", []), statement: "One" }, { isNew: true });
    expect(read(META)).not.toHaveProperty("retiredIds");
    const made = await store.upsertRequirement({ ...blankRequirement("functional", []), statement: "Two" }, { isNew: true });
    await store.deleteRequirement(made.id);
    await store.updateMeta("Renamed", "d");
    expect(read(META).retiredIds).toEqual([made.id]);
  });
});

describe("duplicate ids in a data file", () => {
  it("make the file unreadable instead of letting a delete remove every entry that shares one", async () => {
    await env.vault.seed("P/risks/risks.json", json({ items: [risk("RSK-001"), risk("RSK-001", "Another")] }));
    store = await ProjectStore.open(env.app, "P");
    await store.loadAll();
    expect(store.problems().map((problem) => problem.message)).toEqual([
      'risks/risks.json could not be read: "items" has more than one entry with the id RSK-001',
    ]);
    await expect(store.deleteRisk("RSK-001")).rejects.toThrow("could not be read");
    expect(read("P/risks/risks.json").items).toHaveLength(2);
  });
});

describe("architect.json", () => {
  const META = "P/architect.json";

  it("keeps a schemaVersion, name and unknown field changed on disk, even when the cached read is stale", async () => {
    env.vault.holdStale(META);
    env.vault.poke(META, json({ schemaVersion: 2, name: "Renamed elsewhere", description: "d", created: "c", updated: "u", extra: { kept: true } }));
    await store.upsertRequirement({ ...blankRequirement("functional", []), statement: "One" }, { isNew: true });
    expect(read(META)).toMatchObject({ schemaVersion: 2, name: "Renamed elsewhere", extra: { kept: true } });
    expect(read(META).updated).not.toBe("u");
  });

  it("is stamped with the highest format even when the cached read is stale", async () => {
    env.vault.holdStale(META);
    env.vault.poke(META, json({ schemaVersion: 2, name: "P", description: "", created: "c", updated: "u" }));
    await store.upsertBlock({
      id: "b1", name: "Billing", kind: "Business capability", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "business", change: "",
    });
    expect(read(META).schemaVersion).toBe(2);
    expect(read(META).name).toBe("P");
  });
});

describe("a decision that supersedes one that has vanished", () => {
  it("is saved once, and does not bring the deleted decision back", async () => {
    const first = await store.saveAdr({ ...blankAdr("2026-01-01"), title: "First" });
    await env.vault.delete(env.vault.getFileByPath(`P/decisions/${first.fileName}`)!);
    const second = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "Second", supersedes: first.id });
    expect(second.fileName).toBeTruthy();
    expect(env.vault.getFileByPath(`P/decisions/${first.fileName}`)).toBeNull();
    expect((await store.listAdrs()).map((adr) => adr.title)).toEqual(["Second"]);
  });
});

describe("a project file saved with a byte order mark", () => {
  it("is read and saved like any other", async () => {
    await env.vault.seed("P/architect.json", `\ufeff${json({ schemaVersion: 1, name: "P", description: "", created: "c", updated: "u" })}`);
    await env.vault.seed("P/risks/risks.json", `\ufeff${json({ items: [risk("RSK-001")] })}`);
    store = await ProjectStore.open(env.app, "P");
    expect((await store.loadAll()).risks.items.map((item) => item.id)).toEqual(["RSK-001"]);
    expect(store.problems()).toEqual([]);
    await store.upsertRisk(risk("RSK-002", "Second"), { isNew: false });
    expect(read("P/risks/risks.json").items).toHaveLength(2);
  });

  it("names the parse error when architect.json is not JSON", async () => {
    await env.vault.seed("P/architect.json", "{ nope");
    await expect(ProjectStore.open(env.app, "P")).rejects.toThrow(/architect.json could not be read: .+/);
  });
});
