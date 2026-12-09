// tests/storage/ProjectStore.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { blankAdr } from "../../src/domain/adr";
import { makeApp, seedProject } from "../support/vault";

let env: ReturnType<typeof makeApp>;
beforeEach(() => {
  env = makeApp();
});

describe("ProjectStore.create", () => {
  it("writes the app's scaffold in a slugged folder", async () => {
    await env.vault.createFolder("Work");
    const store = await ProjectStore.create(env.app, "Work", "  Payments Platform ", " Money ");
    expect(store.root).toBe("Work/payments-platform");
    const meta = JSON.parse(env.vault.text("Work/payments-platform/architect.json")!);
    expect(meta).toMatchObject({ schemaVersion: 1, name: "Payments Platform", description: "Money" });
    expect(env.vault.text("Work/payments-platform/architecture/system.json")).toBe(
      `${JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: [] }, null, 2)}\n`,
    );
    expect(env.vault.text("Work/payments-platform/quality/characteristics.json")).toBe(`${JSON.stringify({ items: [], tradeoffs: [] }, null, 2)}\n`);
    expect(env.vault.text("Work/payments-platform/requirements/requirements.json")).toBe(`${JSON.stringify({ items: [] }, null, 2)}\n`);
    expect(env.vault.text("Work/payments-platform/risks/risks.json")).toBe(`${JSON.stringify({ items: [] }, null, 2)}\n`);
    for (const folder of ["decisions", "diagrams", "sketches"]) {
      expect(env.vault.getFolderByPath(`Work/payments-platform/${folder}`), folder).not.toBeNull();
    }
  });

  it("creates at the vault root when the parent is /", async () => {
    const store = await ProjectStore.create(env.app, "/", "Alpha", "");
    expect(store.root).toBe("alpha");
  });

  it("refuses an empty name or an existing folder", async () => {
    await expect(ProjectStore.create(env.app, "/", "  ", "")).rejects.toThrow("Project name is required");
    await env.vault.createFolder("alpha");
    await expect(ProjectStore.create(env.app, "/", "Alpha", "")).rejects.toThrow(
      "A folder with that name already exists in the chosen location",
    );
  });
});

describe("ProjectStore.initialize", () => {
  it("adds the scaffold to an existing folder without overwriting module files", async () => {
    await env.vault.seed("Existing/risks/risks.json", '{"items":[{"id":"K1"}]}');
    const store = await ProjectStore.initialize(env.app, "Existing", "Existing", "");
    expect(store.root).toBe("Existing");
    expect(env.vault.text("Existing/risks/risks.json")).toBe('{"items":[{"id":"K1"}]}');
    expect(env.vault.text("Existing/architect.json")).toContain('"name": "Existing"');
  });

  it("refuses a project folder or a missing folder", async () => {
    await seedProject(env.vault, "P");
    await expect(ProjectStore.initialize(env.app, "P", "P", "")).rejects.toThrow(
      "This folder is already an Architect Companion project",
    );
    await expect(ProjectStore.initialize(env.app, "Nope", "Nope", "")).rejects.toThrow("Choose a folder");
  });
});

describe("ProjectStore.open and loadAll", () => {
  it("refuses folders without architect.json", async () => {
    await env.vault.createFolder("Plain");
    await expect(ProjectStore.open(env.app, "Plain")).rejects.toThrow("This folder is not an Architect Companion project");
  });

  it("does not list a README or an index in the decisions folder as a decision", async () => {
    await seedProject(env.vault, "P");
    await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "A"\n---\n');
    for (const stray of ["README.md", "readme.md", "Index.md", "template.md", "_notes.md"]) await env.vault.seed(`P/decisions/${stray}`, "# About these decisions\n");
    const store = await ProjectStore.open(env.app, "P");
    expect((await store.loadAll()).adrs.map((adr) => adr.fileName)).toEqual(["0001-a.md"]);
  });

  it("loads every module, counts diagrams and sketches, and tolerates missing files", async () => {
    await seedProject(env.vault, "P");
    await env.vault.seed("P/diagrams/context.mmd", "graph TD");
    await env.vault.seed("P/diagrams/context.svg", "<svg/>");
    await env.vault.seed("P/sketches/board.tldr", "{}");
    await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "A"\n---\n');
    await env.vault.seed("P/decisions/0002-b.md", '---\nid: "0002"\ntitle: "B"\n---\n');
    await env.vault.seed("P/decisions/nested/0003-c.md", "ignored");
    const store = await ProjectStore.open(env.app, "P");
    const snapshot = await store.loadAll();
    expect(snapshot.meta.name).toBe("Payments");
    expect(snapshot.adrs.map((adr) => adr.id)).toEqual(["0002", "0001"]);
    expect(snapshot.diagramCount).toBe(1);
    expect(snapshot.sketchCount).toBe(1);
    expect(snapshot.requirements).toEqual({ items: [] });
    expect(store.problems()).toEqual([]);
  });

  it("counts only .tldr files as sketches", async () => {
    await seedProject(env.vault, "P");
    await env.vault.seed("P/sketches/board.tldr", "{}");
    await env.vault.seed("P/sketches/context-map.excalidraw.md", "---\nexcalidraw-plugin: parsed\n---\n");
    await env.vault.seed("P/sketches/notes.md", "# not a sketch\n");
    const store = await ProjectStore.open(env.app, "P");
    const snapshot = await store.loadAll();
    expect(snapshot.sketchCount).toBe(1);
  });

  it("reports unreadable JSON and ADR frontmatter as problems", async () => {
    await seedProject(env.vault, "P");
    await env.vault.seed("P/risks/risks.json", "{ broken");
    await env.vault.seed("P/decisions/0001-a.md", "---\ntitle: [x\n---\n");
    const store = await ProjectStore.open(env.app, "P");
    const snapshot = await store.loadAll();
    expect(snapshot.risks).toEqual({ items: [] });
    expect(store.problems().map((problem) => problem.file).sort()).toEqual(["decisions/0001-a.md", "risks/risks.json"]);
  });
});

describe("ADRs", () => {
  async function openSeeded() {
    await seedProject(env.vault, "P");
    return ProjectStore.open(env.app, "P");
  }

  it("does not rewrite a superseded decision whose frontmatter could not be parsed", async () => {
    const store = await openSeeded();
    const broken = "---\nid: \"0001\"\ntitle: [x\n---\n\nbody\n";
    await env.vault.seed("P/decisions/0001-a.md", broken);
    await store.loadAll();
    const saved = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "New", supersedes: "0001" });
    expect(saved.supersedes).toBe("0001");
    expect(env.vault.text("P/decisions/0001-a.md")).toBe(broken);
  });

  it("creates a numbered ADR and touches architect.json", async () => {
    const store = await openSeeded();
    const before = JSON.parse(env.vault.text("P/architect.json")!).updated;
    const saved = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "Use Kafka", tags: [" events ", ""] });
    expect(saved).toMatchObject({ id: "0001", fileName: "0001-use-kafka.md", tags: ["events"] });
    expect(env.vault.text("P/decisions/0001-use-kafka.md")).toContain('title: "Use Kafka"');
    expect(JSON.parse(env.vault.text("P/architect.json")!).updated).not.toBe(before);
  });

  it("requires a title", async () => {
    const store = await openSeeded();
    await expect(store.saveAdr(blankAdr("2026-02-01"))).rejects.toThrow("Decision title is required");
  });

  it("updates in place and marks the superseded decision", async () => {
    const store = await openSeeded();
    const first = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "Old" });
    const second = await store.saveAdr({ ...blankAdr("2026-02-02"), title: "New", supersedes: first.id });
    expect((await store.readAdr(first.fileName)).status).toBe("superseded");
    expect((await store.readAdr(first.fileName)).supersededBy).toBe(second.id);
    const edited = await store.saveAdr({ ...second, decision: "Go" });
    expect(edited.fileName).toBe(second.fileName);
    expect((await store.readAdr(second.fileName)).decision).toBe("Go");
  });

  describe("undoing a supersede", () => {
    async function superseding() {
      const store = await openSeeded();
      const first = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "Old", status: "accepted" });
      const second = await store.saveAdr({ ...blankAdr("2026-02-02"), title: "New", supersedes: first.id });
      expect((await store.readAdr(first.fileName)).status).toBe("superseded");
      return { store, first, second };
    }

    it("puts the old decision back, as accepted, when the new one no longer supersedes it", async () => {
      const { store, first, second } = await superseding();
      await store.saveAdr({ ...second, supersedes: "" });
      const back = await store.readAdr(first.fileName);
      expect([back.status, back.supersededBy]).toEqual(["accepted", ""]);
    });

    it("moves the supersede when the new decision names another one", async () => {
      const { store, first, second } = await superseding();
      const other = await store.saveAdr({ ...blankAdr("2026-02-03"), title: "Other", status: "accepted" });
      await store.saveAdr({ ...second, supersedes: other.id });
      expect((await store.readAdr(first.fileName)).status).toBe("accepted");
      const taken = await store.readAdr(other.fileName);
      expect([taken.status, taken.supersededBy]).toEqual(["superseded", second.id]);
    });

    it("puts the old decision back when the new one is deleted", async () => {
      const { store, first, second } = await superseding();
      await store.deleteAdr(second.fileName);
      const back = await store.readAdr(first.fileName);
      expect([back.status, back.supersededBy]).toEqual(["accepted", ""]);
    });

    it("leaves a decision alone that something else superseded, and one saved with the same link", async () => {
      const { store, first, second } = await superseding();
      await store.saveAdr({ ...second, decision: "Go" });
      expect((await store.readAdr(first.fileName)).status).toBe("superseded");
      const third = await store.saveAdr({ ...blankAdr("2026-02-04"), title: "Third" });
      await store.saveAdr({ ...third, supersedes: first.id });
      // `first` is already superseded (by `second`), so the third does not take it over...
      expect((await store.readAdr(first.fileName)).supersededBy).toBe(second.id);
      // ...and dropping the third's claim does not undo the second's.
      await store.saveAdr({ ...third, supersedes: "" });
      expect((await store.readAdr(first.fileName)).status).toBe("superseded");
    });
  });

  it("returns exactly what a re-read gives", async () => {
    const store = await openSeeded();
    const saved = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "T", context: "  C  " });
    expect(saved).toEqual(await store.readAdr(saved.fileName));
  });

  it("deletes through the file manager and reports missing files", async () => {
    const store = await openSeeded();
    const saved = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "T" });
    await store.deleteAdr(saved.fileName);
    expect(env.vault.getFileByPath(`P/decisions/${saved.fileName}`)).toBeNull();
    await expect(store.readAdr(saved.fileName)).rejects.toThrow("That decision no longer exists");
    await expect(store.deleteAdr(saved.fileName)).rejects.toThrow("That decision no longer exists");
  });

  it("rejects unsafe file names", async () => {
    const store = await openSeeded();
    await expect(store.readAdr("../architect.json")).rejects.toThrow("Decision file name is not valid");
    expect(store.adrFile("../x.md")).toBeNull();
  });
});

describe("updateMeta", () => {
  it("renames the project", async () => {
    await seedProject(env.vault, "P");
    const store = await ProjectStore.open(env.app, "P");
    const meta = await store.updateMeta(" Renamed ", " D ");
    expect(meta).toMatchObject({ name: "Renamed", description: "D" });
    await expect(store.updateMeta(" ", "")).rejects.toThrow("Project name is required");
  });

  it("never overwrites an architect.json it could not parse", async () => {
    await seedProject(env.vault, "P");
    const store = await ProjectStore.open(env.app, "P");
    await env.vault.seed("P/architect.json", "{ broken");
    await expect(store.updateMeta("X", "")).rejects.toThrow("architect.json could not be read");
    expect(env.vault.text("P/architect.json")).toBe("{ broken");
  });
});

describe("watch", () => {
  afterEach(() => vi.useRealTimers());

  it("debounces changes under the root and ignores others", async () => {
    vi.useFakeTimers();
    await seedProject(env.vault, "P");
    await env.vault.seed("Other/x.md", "x");
    const store = await ProjectStore.open(env.app, "P");
    const onChange = vi.fn();
    const stop = store.watch(onChange, 300);
    await env.vault.seed("P/decisions/0001-a.md", "a");
    await env.vault.seed("P/decisions/0001-a.md", "b");
    await env.vault.seed("Other/x.md", "y");
    await env.vault.seed("PX/y.md", "y");
    vi.advanceTimersByTime(299);
    expect(onChange).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onChange).toHaveBeenCalledTimes(1);
    stop();
    expect(env.vault.listenerCount()).toBe(0);
  });

  it("notices renames out of the project", async () => {
    vi.useFakeTimers();
    await seedProject(env.vault, "P");
    const store = await ProjectStore.open(env.app, "P");
    const onChange = vi.fn();
    store.watch(onChange, 10);
    env.vault.emit("rename", { path: "Elsewhere/a.md" }, "P/decisions/a.md");
    vi.advanceTimersByTime(10);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe("data a newer version stored", () => {
  const read = (path: string) => JSON.parse(env.vault.text(path)!);
  const seed = (path: string, value: unknown) => env.vault.seed(path, `${JSON.stringify(value, null, 2)}\n`);

  async function open(schemaVersion = 1) {
    await seedProject(env.vault, "P");
    await seed("P/architect.json", { ...read("P/architect.json"), schemaVersion, method: "togaf" });
    await seed("P/architecture/system.json", { primaryStyleId: "", integrationPattern: "", phases: ["baseline"], blocks: [{ id: "b1", name: "API", kind: "Layer", responsibility: "", technology: "", dependsOn: [], lifecycle: "retire" }, { id: "b2", name: "DB", kind: "Layer", responsibility: "", technology: "", dependsOn: ["b1"], lifecycle: "new" }] });
    await seed("P/quality/characteristics.json", { items: [{ id: "q1", catalogId: "security", name: "Security", scenario: { measure: "m", artifact: "gateway" }, principleIds: ["p1"] }, { id: "q2", catalogId: "cost", name: "Cost", weight: 2 }], tradeoffs: [{ id: "t1", leftId: "security", rightId: "cost", decision: "", adrFileName: "", reviewed: "2027" }] });
    await seed("P/requirements/requirements.json", { items: [{ id: "REQ-001", statement: "Old", stakeholderIds: ["s1"] }], baseline: 3 });
    await seed("P/risks/risks.json", { items: [{ id: "RSK-001", name: "Risk", workPackage: "wp1" }] });
    const store = await ProjectStore.open(env.app, "P");
    return { store, snapshot: await store.loadAll() };
  }

  it("survives edits to every structured document, including drafts that never saw it", async () => {
    const { store, snapshot } = await open();
    // Built afresh, as a form or dialog may do, without the unknown fields.
    await store.upsertBlock({ id: "b1", name: "Gateway", kind: "Layer", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" });
    await store.upsertQualityItem({ ...snapshot.quality.items[0], notes: "edited" });
    await store.moveQualityItem("q2", 0);
    await store.upsertTradeoff({ id: "other", leftId: "security", rightId: "cost", decision: "lean", adrFileName: "" });
    await store.upsertRequirement({ ...snapshot.requirements.items[0], statement: "New" });
    await store.upsertRisk({ ...snapshot.risks.items[0], name: "Renamed" });
    await store.updateMeta("Renamed", "");

    expect(read("P/architect.json")).toMatchObject({ name: "Renamed", method: "togaf" });
    const architecture = read("P/architecture/system.json");
    expect(architecture.phases).toEqual(["baseline"]);
    expect(architecture.blocks.map((b: any) => [b.name, b.lifecycle])).toEqual([["Gateway", "retire"], ["DB", "new"]]);
    const quality = read("P/quality/characteristics.json");
    expect(quality.items.map((i: any) => i.id)).toEqual(["q2", "q1"]);
    expect(quality.items[0].weight).toBe(2);
    expect(quality.items[1]).toMatchObject({ notes: "edited", principleIds: ["p1"], scenario: { measure: "m", artifact: "gateway" } });
    expect(quality.tradeoffs).toEqual([expect.objectContaining({ id: "t1", decision: "lean", reviewed: "2027" })]);
    expect(read("P/requirements/requirements.json")).toMatchObject({ baseline: 3, items: [{ statement: "New", stakeholderIds: ["s1"] }] });
    expect(read("P/risks/risks.json").items[0]).toMatchObject({ name: "Renamed", workPackage: "wp1" });
  });

  it("goes with the item when the item is deleted", async () => {
    const { store } = await open();
    await store.removeBlock("b1");
    expect(read("P/architecture/system.json").blocks).toEqual([expect.objectContaining({ id: "b2", lifecycle: "new", dependsOn: [] })]);
  });

  it("is not edited at all when the project's format is newer, and the project says so", async () => {
    const { store, snapshot } = await open(3);
    expect(store.problems()).toEqual([{ file: "architect.json", message: NEWER_FORMAT }]);
    const before = ["architect.json", "architecture/system.json", "quality/characteristics.json", "requirements/requirements.json", "risks/risks.json"].map((f) => env.vault.text(`P/${f}`));
    await expect(store.upsertBlock(snapshot.architecture.blocks[0])).rejects.toThrow(NEWER_FORMAT);
    await expect(store.upsertQualityItem(snapshot.quality.items[0])).rejects.toThrow(NEWER_FORMAT);
    await expect(store.upsertRequirement(snapshot.requirements.items[0])).rejects.toThrow(NEWER_FORMAT);
    await expect(store.deleteRisk("RSK-001")).rejects.toThrow(NEWER_FORMAT);
    await expect(store.updateMeta("Renamed", "")).rejects.toThrow(NEWER_FORMAT);
    await expect(store.saveAdr({ ...blankAdr(), title: "Choose" })).rejects.toThrow(NEWER_FORMAT);
    await env.vault.seed("P/decisions/0001-a.md", "# a\n");
    await expect(store.deleteAdr("0001-a.md")).rejects.toThrow(NEWER_FORMAT);
    expect(env.vault.text("P/decisions/0001-a.md")).toBe("# a\n");
    expect(["architect.json", "architecture/system.json", "quality/characteristics.json", "requirements/requirements.json", "risks/risks.json"].map((f) => env.vault.text(`P/${f}`))).toEqual(before);
  });

  it("does not overwrite architect.json if it stops parsing between the read and the write", async () => {
    const { store } = await open();
    env.vault.onBeforeProcess = () => env.vault.poke("P/architect.json", '{"schemaVersion": 2, "na');
    await expect(store.updateMeta("Renamed", "")).rejects.toThrow("architect.json could not be read; fix or remove it before saving");
    expect(env.vault.text("P/architect.json")).toBe('{"schemaVersion": 2, "na');
  });

  it("can be edited again once the format is one this version knows", async () => {
    const { store } = await open(3);
    await seed("P/architect.json", { ...read("P/architect.json"), schemaVersion: 1 });
    await store.loadAll();
    expect(store.problems()).toEqual([]);
    await store.updateMeta("Renamed", "");
    expect(read("P/architect.json").name).toBe("Renamed");
  });
});
