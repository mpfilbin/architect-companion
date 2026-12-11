import { describe, expect, it } from "vitest";
import { blankTransition, blankWorkPackage } from "../../src/domain/roadmap";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const FILE = "P/roadmap/roadmap.json";
const pack = (name = "Split orders", overrides: object = {}) => ({ ...blankWorkPackage([]), name, ...overrides });
const stage = (name = "Orders split out") => ({ ...blankTransition([]), name });

async function open() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.ports, "P");
  return { env, store, read: () => JSON.parse(env.vault.text(FILE)!) };
}

describe("Loading the roadmap", () => {
  describe("when the project has no roadmap file", () => {
    it("is empty", async () => {
      const { store } = await open();
      expect((await store.loadAll()).roadmap).toEqual({ transitions: [], workPackages: [] });
    });

    it("creates no file", async () => {
      const { env, store } = await open();
      await store.loadAll();
      expect(env.vault.text(FILE)).toBeUndefined();
    });
  });
});

describe("Saving the first work package", () => {
  it("creates the file with it", async () => {
    const { store, read } = await open();
    await store.upsertWorkPackage(pack(), { isNew: true });
    expect(read()).toEqual({ transitions: [], workPackages: [pack()] });
  });
});

describe("Saving a second work package", () => {
  const second = async () => {
    const opened = await open();
    await opened.store.upsertWorkPackage(pack(), { isNew: true });
    return { ...opened, saved: await opened.store.upsertWorkPackage(pack("Migrate data"), { isNew: true }) };
  };

  it("renumbers it when its id is taken", async () => {
    expect((await second()).saved.id).toBe("WP-002");
  });

  it("replaces by id when saved again", async () => {
    const { store, saved, read } = await second();
    await store.upsertWorkPackage({ ...saved, status: "done" });
    expect(read().workPackages.map((i: { id: string; status: string }) => [i.id, i.status])).toEqual([["WP-001", "proposed"], ["WP-002", "done"]]);
  });

  it("deletes one by id", async () => {
    const { store, read } = await second();
    await store.deleteWorkPackage("WP-001");
    expect(read().workPackages.map((i: { id: string }) => i.id)).toEqual(["WP-002"]);
  });
});

describe("Validating a work package", () => {
  const saved = async () => {
    const opened = await open();
    return { ...opened, saved: await opened.store.upsertWorkPackage(pack("  Split  ", { owner: " Ops ", dependsOn: ["WP-001", "WP-002"] }), { isNew: true }) };
  };

  it("trims the name", async () => {
    expect((await saved()).saved.name).toBe("Split");
  });

  it("trims the owner", async () => {
    expect((await saved()).saved.owner).toBe("Ops");
  });

  it("drops a dependency on itself", async () => {
    expect((await saved()).saved.dependsOn).toEqual(["WP-002"]);
  });

  it("requires a name", async () => {
    const { store } = await saved();
    await expect(store.upsertWorkPackage(pack(" "))).rejects.toThrow("Work package name is required");
  });

  it("saves nothing when it is refused", async () => {
    const { store, read } = await saved();
    await store.upsertWorkPackage(pack(" ")).catch(() => undefined);
    expect(read().workPackages).toHaveLength(1);
  });
});

describe("Saving transitions", () => {
  const two = async () => {
    const opened = await open();
    await opened.store.upsertTransition(stage(), { isNew: true });
    return { ...opened, second: await opened.store.upsertTransition({ ...stage("  Data moved  "), timing: " Q3 2027 " }, { isNew: true }) };
  };

  it("renumbers a new one", async () => {
    expect((await two()).second.id).toBe("TR-002");
  });

  it("trims the name", async () => {
    expect((await two()).second.name).toBe("Data moved");
  });

  it("trims the timing", async () => {
    expect((await two()).second.timing).toBe("Q3 2027");
  });

  it("adds them in order", async () => {
    expect((await two()).read().transitions.map((t: { id: string }) => t.id)).toEqual(["TR-001", "TR-002"]);
  });

  it("requires a name", async () => {
    const { store } = await two();
    await expect(store.upsertTransition(stage(" "))).rejects.toThrow("Transition name is required");
  });
});

describe("Moving a transition", () => {
  const three = async () => {
    const opened = await open();
    for (const name of ["One", "Two", "Three"]) await opened.store.upsertTransition(stage(name), { isNew: true });
    return opened;
  };
  const names = (read: () => any) => read().transitions.map((t: { name: string }) => t.name);

  it("moves it earlier", async () => {
    const { store, read } = await three();
    await store.moveTransition("TR-003", 0);
    expect(names(read)).toEqual(["Three", "One", "Two"]);
  });

  it("moves it later", async () => {
    const { store, read } = await three();
    await store.moveTransition("TR-001", 2);
    expect(names(read)).toEqual(["Two", "Three", "One"]);
  });
});

describe("Deleting a transition", () => {
  const deleted = async () => {
    const opened = await open();
    await opened.store.upsertTransition(stage("One"), { isNew: true });
    await opened.store.upsertTransition(stage("Two"), { isNew: true });
    await opened.store.upsertWorkPackage(pack("A", { transitionId: "TR-001" }), { isNew: true });
    await opened.store.upsertWorkPackage(pack("B", { transitionId: "TR-002" }), { isNew: true });
    await opened.store.deleteTransition("TR-001");
    return opened.read();
  };

  it("removes it", async () => {
    expect((await deleted()).transitions.map((t: { id: string }) => t.id)).toEqual(["TR-002"]);
  });

  it("makes its work packages unscheduled", async () => {
    expect((await deleted()).workPackages[0]).toMatchObject({ name: "A", transitionId: "" });
  });

  it("leaves the other work packages alone", async () => {
    expect((await deleted()).workPackages[1]).toMatchObject({ name: "B", transitionId: "TR-002" });
  });
});

describe("Saving over a roadmap file", () => {
  const withUnknowns = async () => {
    const opened = await open();
    await opened.env.vault.seed(FILE, JSON.stringify({ transitions: [{ ...stage(), id: "TR-001", gate: "approved" }], workPackages: [{ ...pack(), id: "WP-001", sprint: 4 }], horizon: "2028" }));
    return opened;
  };

  describe("when the file has fields this version does not know", () => {
    it("keeps them on the file, the transitions and the work packages", async () => {
      const { store, read } = await withUnknowns();
      await store.upsertWorkPackage({ ...pack("Renamed"), id: "WP-001" });
      await store.upsertTransition({ ...stage("Also renamed"), id: "TR-001" });
      expect(read()).toMatchObject({ horizon: "2028", transitions: [{ name: "Also renamed", gate: "approved" }], workPackages: [{ name: "Renamed", sprint: 4 }] });
    });
  });

  describe("when a transition or work package is deleted or moved", () => {
    const changed = async () => {
      const opened = await open();
      await opened.env.vault.seed(FILE, JSON.stringify({ transitions: [{ ...stage("One"), id: "TR-001" }, { ...stage("Two"), id: "TR-002" }], workPackages: [{ ...pack(), id: "WP-001", transitionId: "TR-001" }], horizon: "2028" }));
      return opened;
    };

    it("keeps unknown top-level fields when moving", async () => {
      const { store, read } = await changed();
      await store.moveTransition("TR-002", 0);
      expect(read().horizon).toBe("2028");
    });

    it("keeps them when deleting a transition", async () => {
      const { store, read } = await changed();
      await store.deleteTransition("TR-001");
      expect(read()).toMatchObject({ horizon: "2028", transitions: [{ id: "TR-002" }], workPackages: [{ id: "WP-001", transitionId: "" }] });
    });

    it("keeps them when deleting a work package", async () => {
      const { store, read } = await changed();
      await store.deleteWorkPackage("WP-001");
      expect(read()).toMatchObject({ horizon: "2028", workPackages: [] });
    });
  });

  describe("when the file cannot be read", () => {
    it("refuses to overwrite its work packages", async () => {
      const { env, store } = await open();
      await env.vault.seed(FILE, '{"workPackages": [{"name": "no id"}]}');
      await expect(store.upsertWorkPackage(pack())).rejects.toThrow("roadmap/roadmap.json could not be read");
    });

    it("refuses to overwrite its transitions", async () => {
      const { env, store } = await open();
      await env.vault.seed(FILE, '{"transitions": [{"name": "no id"}]}');
      await expect(store.upsertTransition(stage())).rejects.toThrow("roadmap/roadmap.json could not be read");
    });
  });
});

describe("Editing the roadmap in a project of a newer format", () => {
  const writes: [string, (store: ProjectStore) => Promise<unknown>][] = [
    ["saving a work package", (store) => store.upsertWorkPackage(pack())],
    ["deleting a work package", (store) => store.deleteWorkPackage("WP-001")],
    ["saving a transition", (store) => store.upsertTransition(stage())],
    ["deleting a transition", (store) => store.deleteTransition("TR-001")],
    ["moving a transition", (store) => store.moveTransition("TR-001", 0)],
  ];

  const newer = async () => {
    const opened = await open();
    await opened.env.vault.seed("P/architect.json", JSON.stringify({ ...JSON.parse(opened.env.vault.text("P/architect.json")!), schemaVersion: 3 }));
    return opened;
  };

  it.each(writes)("refuses %s", async (_what, write) => {
    const { store } = await newer();
    await expect(write(store)).rejects.toThrow(NEWER_FORMAT);
  });

  it("writes no roadmap file", async () => {
    const { env, store } = await newer();
    for (const [, write] of writes) await write(store).catch(() => undefined);
    expect(env.vault.text(FILE)).toBeUndefined();
  });
});
