import { beforeEach, describe, expect, it } from "vitest";
import { blankAdr } from "../../src/domain/adr";
import { newQualityItem } from "../../src/domain/quality";
import { blankRequirement } from "../../src/domain/requirements";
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
