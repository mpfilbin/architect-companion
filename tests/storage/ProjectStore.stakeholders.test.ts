import { beforeEach, describe, expect, it } from "vitest";
import { blankStakeholder } from "../../src/domain/stakeholders";
import { blankVision } from "../../src/domain/vision";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const STAKEHOLDERS = "P/stakeholders/stakeholders.json";
const VISION = "P/vision/vision.json";
let env: ReturnType<typeof makeApp>;
let store: ProjectStore;

const read = (path: string) => JSON.parse(env.vault.text(path)!);
const stakeholder = (name = "CFO") => ({ ...blankStakeholder([]), name });

beforeEach(async () => {
  env = makeApp();
  await seedProject(env.vault, "P");
  store = await ProjectStore.open(env.app, "P");
});

describe("stakeholders", () => {
  it("loads none from a project without the file, and creates it on the first save", async () => {
    expect((await store.loadAll()).stakeholders).toEqual({ items: [] });
    expect(env.vault.text(STAKEHOLDERS)).toBeUndefined();
    await store.upsertStakeholder(stakeholder(), { isNew: true });
    expect(read(STAKEHOLDERS).items).toEqual([stakeholder()]);
  });

  it("replaces by id, renumbers a new one whose id is taken, and deletes", async () => {
    await store.upsertStakeholder(stakeholder(), { isNew: true });
    const second = await store.upsertStakeholder(stakeholder("Ops"), { isNew: true });
    expect(second.id).toBe("STK-002");
    await store.upsertStakeholder({ ...second, influence: "high" });
    expect(read(STAKEHOLDERS).items.map((i: { id: string; influence: string }) => [i.id, i.influence])).toEqual([["STK-001", "medium"], ["STK-002", "high"]]);
    await store.deleteStakeholder("STK-001");
    expect(read(STAKEHOLDERS).items.map((i: { id: string }) => i.id)).toEqual(["STK-002"]);
  });

  it("requires a name, keeps unknown fields and refuses a file it cannot read", async () => {
    await expect(store.upsertStakeholder({ ...stakeholder(), name: " " })).rejects.toThrow("Stakeholder name is required");
    expect(env.vault.text(STAKEHOLDERS)).toBeUndefined();
    await env.vault.seed(STAKEHOLDERS, JSON.stringify({ items: [{ ...stakeholder(), engagement: "monthly" }], cadence: 1 }));
    await store.upsertStakeholder(stakeholder("Renamed"));
    expect(read(STAKEHOLDERS)).toMatchObject({ cadence: 1, items: [{ name: "Renamed", engagement: "monthly" }] });
    await env.vault.seed(STAKEHOLDERS, '{"items": [{"name": "no id"}]}');
    await expect(store.upsertStakeholder(stakeholder())).rejects.toThrow("stakeholders/stakeholders.json could not be read");
  });
});

describe("vision", () => {
  it("is blank until saved, and the first save creates the file", async () => {
    expect((await store.loadAll()).vision).toEqual(blankVision());
    expect(env.vault.text(VISION)).toBeUndefined();
    const saved = await store.saveVision({ ...blankVision(), vision: "One ledger", status: "approved", approvedBy: "Board", approvedOn: "2026-03-01" });
    expect(saved.vision).toBe("One ledger");
    expect(read(VISION)).toEqual({ vision: "One ledger", drivers: [], goals: [], inScope: [], outOfScope: [], status: "approved", approvedBy: "Board", approvedOn: "2026-03-01" });
    expect((await store.loadAll()).vision.status).toBe("approved");
  });

  it("saves lists without blank entries, and reads text an earlier form saved as entries", async () => {
    await store.saveVision({ ...blankVision(), goals: ["Close in a day", "  ", " Retire two systems "] });
    expect(read(VISION).goals).toEqual(["Close in a day", "Retire two systems"]);
    await env.vault.seed(VISION, JSON.stringify({ vision: "V", drivers: "Ageing tools\nRegulation" }));
    expect((await store.loadAll()).vision.drivers).toEqual(["Ageing tools", "Regulation"]);
    await store.saveVision({ ...(await store.loadAll()).vision, vision: "W" });
    expect(read(VISION).drivers).toEqual(["Ageing tools", "Regulation"]);
  });

  it("keeps unknown fields, and leaves a newer project alone", async () => {
    await env.vault.seed(VISION, JSON.stringify({ vision: "Old", horizon: "2030" }));
    await store.saveVision({ ...blankVision(), vision: "New" });
    expect(read(VISION)).toMatchObject({ vision: "New", horizon: "2030" });
    const meta = read("P/architect.json");
    await env.vault.seed("P/architect.json", JSON.stringify({ ...meta, schemaVersion: 2 }));
    await expect(store.saveVision(blankVision())).rejects.toThrow(NEWER_FORMAT);
    await expect(store.upsertStakeholder(stakeholder())).rejects.toThrow(NEWER_FORMAT);
  });
});
