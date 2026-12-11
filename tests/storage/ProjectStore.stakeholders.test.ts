import { describe, expect, it } from "vitest";
import { blankStakeholder } from "../../src/domain/stakeholders";
import { blankVision } from "../../src/domain/vision";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const STAKEHOLDERS = "P/stakeholders/stakeholders.json";
const VISION = "P/vision/vision.json";
const stakeholder = (name = "CFO") => ({ ...blankStakeholder([]), name });

async function open() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store, read: (path: string) => JSON.parse(env.vault.text(path)!) };
}

describe("Loading stakeholders", () => {
  describe("when the project has no stakeholders file", () => {
    it("loads none", async () => {
      const { store } = await open();
      expect((await store.loadAll()).stakeholders).toEqual({ items: [] });
    });

    it("creates no file", async () => {
      const { env, store } = await open();
      await store.loadAll();
      expect(env.vault.text(STAKEHOLDERS)).toBeUndefined();
    });
  });
});

describe("Saving the first stakeholder", () => {
  it("creates the file with it", async () => {
    const { store, read } = await open();
    await store.upsertStakeholder(stakeholder(), { isNew: true });
    expect(read(STAKEHOLDERS).items).toEqual([stakeholder()]);
  });
});

describe("Saving a second stakeholder", () => {
  const second = async () => {
    const opened = await open();
    await opened.store.upsertStakeholder(stakeholder(), { isNew: true });
    return { ...opened, saved: await opened.store.upsertStakeholder(stakeholder("Ops"), { isNew: true }) };
  };

  it("renumbers it when its id is taken", async () => {
    expect((await second()).saved.id).toBe("STK-002");
  });

  it("replaces by id when saved again", async () => {
    const { store, saved, read } = await second();
    await store.upsertStakeholder({ ...saved, influence: "high" });
    expect(read(STAKEHOLDERS).items.map((i: { id: string; influence: string }) => [i.id, i.influence])).toEqual([["STK-001", "medium"], ["STK-002", "high"]]);
  });

  it("deletes one by id", async () => {
    const { store, read } = await second();
    await store.deleteStakeholder("STK-001");
    expect(read(STAKEHOLDERS).items.map((i: { id: string }) => i.id)).toEqual(["STK-002"]);
  });
});

describe("Validating a stakeholder", () => {
  it("requires a name", async () => {
    const { store } = await open();
    await expect(store.upsertStakeholder({ ...stakeholder(), name: " " })).rejects.toThrow("Stakeholder name is required");
  });

  it("writes no file when it is refused", async () => {
    const { env, store } = await open();
    await store.upsertStakeholder({ ...stakeholder(), name: " " }).catch(() => undefined);
    expect(env.vault.text(STAKEHOLDERS)).toBeUndefined();
  });
});

describe("Saving over a stakeholders file", () => {
  describe("when the file has fields this version does not know", () => {
    it("keeps them", async () => {
      const { env, store, read } = await open();
      await env.vault.seed(STAKEHOLDERS, JSON.stringify({ items: [{ ...stakeholder(), engagement: "monthly" }], cadence: 1 }));
      await store.upsertStakeholder(stakeholder("Renamed"));
      expect(read(STAKEHOLDERS)).toMatchObject({ cadence: 1, items: [{ name: "Renamed", engagement: "monthly" }] });
    });
  });

  describe("when the file cannot be read", () => {
    it("refuses to overwrite it", async () => {
      const { env, store } = await open();
      await env.vault.seed(STAKEHOLDERS, '{"items": [{"name": "no id"}]}');
      await expect(store.upsertStakeholder(stakeholder())).rejects.toThrow("stakeholders/stakeholders.json could not be read");
    });
  });
});

describe("Loading the vision", () => {
  describe("when none has been saved", () => {
    it("is blank", async () => {
      const { store } = await open();
      expect((await store.loadAll()).vision).toEqual(blankVision());
    });

    it("creates no file", async () => {
      const { env, store } = await open();
      await store.loadAll();
      expect(env.vault.text(VISION)).toBeUndefined();
    });
  });

  describe("when an earlier form saved lists as text", () => {
    it("reads each line as an entry", async () => {
      const { env, store } = await open();
      await env.vault.seed(VISION, JSON.stringify({ vision: "V", drivers: "Ageing tools\nRegulation" }));
      expect((await store.loadAll()).vision.drivers).toEqual(["Ageing tools", "Regulation"]);
    });

    it("saves them as entries", async () => {
      const { env, store, read } = await open();
      await env.vault.seed(VISION, JSON.stringify({ vision: "V", drivers: "Ageing tools\nRegulation" }));
      await store.saveVision({ ...(await store.loadAll()).vision, vision: "W" });
      expect(read(VISION).drivers).toEqual(["Ageing tools", "Regulation"]);
    });
  });
});

describe("Saving the vision", () => {
  const approved = () => ({ ...blankVision(), vision: "One ledger", status: "approved" as const, approvedBy: "Board", approvedOn: "2026-03-01" });

  it("returns what was saved", async () => {
    const { store } = await open();
    expect((await store.saveVision(approved())).vision).toBe("One ledger");
  });

  it("creates the file on the first save", async () => {
    const { store, read } = await open();
    await store.saveVision(approved());
    expect(read(VISION)).toEqual({ vision: "One ledger", drivers: [], goals: [], inScope: [], outOfScope: [], status: "approved", approvedBy: "Board", approvedOn: "2026-03-01" });
  });

  it("loads it back", async () => {
    const { store } = await open();
    await store.saveVision(approved());
    expect((await store.loadAll()).vision.status).toBe("approved");
  });

  it("drops blank list entries and trims the rest", async () => {
    const { store, read } = await open();
    await store.saveVision({ ...blankVision(), goals: ["Close in a day", "  ", " Retire two systems "] });
    expect(read(VISION).goals).toEqual(["Close in a day", "Retire two systems"]);
  });

  it("keeps fields this version does not know", async () => {
    const { env, store, read } = await open();
    await env.vault.seed(VISION, JSON.stringify({ vision: "Old", horizon: "2030" }));
    await store.saveVision({ ...blankVision(), vision: "New" });
    expect(read(VISION)).toMatchObject({ vision: "New", horizon: "2030" });
  });
});

describe("Editing in a project of a newer format", () => {
  const newer = async () => {
    const opened = await open();
    await opened.env.vault.seed("P/architect.json", JSON.stringify({ ...opened.read("P/architect.json"), schemaVersion: 3 }));
    return opened;
  };

  it("refuses to save the vision", async () => {
    const { store } = await newer();
    await expect(store.saveVision(blankVision())).rejects.toThrow(NEWER_FORMAT);
  });

  it("refuses to save a stakeholder", async () => {
    const { store } = await newer();
    await expect(store.upsertStakeholder(stakeholder())).rejects.toThrow(NEWER_FORMAT);
  });
});
