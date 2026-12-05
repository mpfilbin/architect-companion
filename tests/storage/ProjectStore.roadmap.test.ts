import { beforeEach, describe, expect, it } from "vitest";
import { blankTransition, blankWorkPackage } from "../../src/domain/roadmap";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

const FILE = "P/roadmap/roadmap.json";
let env: ReturnType<typeof makeApp>;
let store: ProjectStore;

const read = () => JSON.parse(env.vault.text(FILE)!);
const pack = (name = "Split orders", overrides: object = {}) => ({ ...blankWorkPackage([]), name, ...overrides });
const stage = (name = "Orders split out") => ({ ...blankTransition([]), name });

beforeEach(async () => {
  env = makeApp();
  await seedProject(env.vault, "P");
  store = await ProjectStore.open(env.app, "P");
});

describe("work packages", () => {
  it("loads none from a project without the file, and creates it on the first save", async () => {
    expect((await store.loadAll()).roadmap).toEqual({ transitions: [], workPackages: [] });
    expect(env.vault.text(FILE)).toBeUndefined();
    await store.upsertWorkPackage(pack(), { isNew: true });
    expect(read()).toEqual({ transitions: [], workPackages: [pack()] });
  });

  it("replaces by id, renumbers a new one whose id is taken, and deletes", async () => {
    await store.upsertWorkPackage(pack(), { isNew: true });
    const second = await store.upsertWorkPackage(pack("Migrate data"), { isNew: true });
    expect(second.id).toBe("WP-002");
    await store.upsertWorkPackage({ ...second, status: "done" });
    expect(read().workPackages.map((i: { id: string; status: string }) => [i.id, i.status])).toEqual([["WP-001", "proposed"], ["WP-002", "done"]]);
    await store.deleteWorkPackage("WP-001");
    expect(read().workPackages.map((i: { id: string }) => i.id)).toEqual(["WP-002"]);
  });

  it("trims the name and owner, drops a dependency on itself, and requires a name", async () => {
    const saved = await store.upsertWorkPackage(pack("  Split  ", { owner: " Ops ", dependsOn: ["WP-001", "WP-002"] }), { isNew: true });
    expect(saved).toMatchObject({ name: "Split", owner: "Ops", dependsOn: ["WP-002"] });
    await expect(store.upsertWorkPackage(pack(" "))).rejects.toThrow("Work package name is required");
    expect(read().workPackages).toHaveLength(1);
  });
});

describe("transitions", () => {
  it("adds in order, renumbers, trims, and requires a name", async () => {
    await store.upsertTransition(stage(), { isNew: true });
    const second = await store.upsertTransition({ ...stage("  Data moved  "), timing: " Q3 2027 " }, { isNew: true });
    expect(second).toMatchObject({ id: "TR-002", name: "Data moved", timing: "Q3 2027" });
    expect(read().transitions.map((t: { id: string }) => t.id)).toEqual(["TR-001", "TR-002"]);
    await expect(store.upsertTransition(stage(" "))).rejects.toThrow("Transition name is required");
  });

  it("moves a transition earlier or later", async () => {
    for (const name of ["One", "Two", "Three"]) await store.upsertTransition(stage(name), { isNew: true });
    await store.moveTransition("TR-003", 0);
    expect(read().transitions.map((t: { name: string }) => t.name)).toEqual(["Three", "One", "Two"]);
    await store.moveTransition("TR-003", 2);
    expect(read().transitions.map((t: { name: string }) => t.name)).toEqual(["One", "Two", "Three"]);
  });

  it("makes its work packages unscheduled when it is deleted, leaving the others alone", async () => {
    await store.upsertTransition(stage("One"), { isNew: true });
    await store.upsertTransition(stage("Two"), { isNew: true });
    await store.upsertWorkPackage(pack("A", { transitionId: "TR-001" }), { isNew: true });
    await store.upsertWorkPackage(pack("B", { transitionId: "TR-002" }), { isNew: true });
    await store.deleteTransition("TR-001");
    expect(read().transitions.map((t: { id: string }) => t.id)).toEqual(["TR-002"]);
    expect(read().workPackages.map((p: { name: string; transitionId: string }) => [p.name, p.transitionId])).toEqual([["A", ""], ["B", "TR-002"]]);
  });
});

describe("the roadmap file", () => {
  it("keeps unknown fields at every level, and refuses a file it cannot read", async () => {
    await env.vault.seed(FILE, JSON.stringify({ transitions: [{ ...stage(), id: "TR-001", gate: "approved" }], workPackages: [{ ...pack(), id: "WP-001", sprint: 4 }], horizon: "2028" }));
    await store.upsertWorkPackage({ ...pack("Renamed"), id: "WP-001" });
    await store.upsertTransition({ ...stage("Also renamed"), id: "TR-001" });
    expect(read()).toMatchObject({ horizon: "2028", transitions: [{ name: "Also renamed", gate: "approved" }], workPackages: [{ name: "Renamed", sprint: 4 }] });
    await env.vault.seed(FILE, '{"workPackages": [{"name": "no id"}]}');
    await expect(store.upsertWorkPackage(pack())).rejects.toThrow("roadmap/roadmap.json could not be read");
    await env.vault.seed(FILE, '{"transitions": [{"name": "no id"}]}');
    await expect(store.upsertTransition(stage())).rejects.toThrow("roadmap/roadmap.json could not be read");
  });

  it("keeps unknown top-level fields when a transition or work package is deleted or moved", async () => {
    await env.vault.seed(FILE, JSON.stringify({ transitions: [{ ...stage("One"), id: "TR-001" }, { ...stage("Two"), id: "TR-002" }], workPackages: [{ ...pack(), id: "WP-001", transitionId: "TR-001" }], horizon: "2028" }));
    await store.moveTransition("TR-002", 0);
    expect(read().horizon).toBe("2028");
    await store.deleteTransition("TR-001");
    expect(read()).toMatchObject({ horizon: "2028", transitions: [{ id: "TR-002" }], workPackages: [{ id: "WP-001", transitionId: "" }] });
    await store.deleteWorkPackage("WP-001");
    expect(read()).toMatchObject({ horizon: "2028", workPackages: [] });
  });

  it("is left alone by a project from a newer version", async () => {
    await env.vault.seed("P/architect.json", JSON.stringify({ ...JSON.parse(env.vault.text("P/architect.json")!), schemaVersion: 2 }));
    for (const write of [
      () => store.upsertWorkPackage(pack()),
      () => store.deleteWorkPackage("WP-001"),
      () => store.upsertTransition(stage()),
      () => store.deleteTransition("TR-001"),
      () => store.moveTransition("TR-001", 0),
    ]) await expect(write()).rejects.toThrow(NEWER_FORMAT);
    expect(env.vault.text(FILE)).toBeUndefined();
  });
});
