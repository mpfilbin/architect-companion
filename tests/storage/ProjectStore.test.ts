// tests/storage/ProjectStore.test.ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectStore } from "../../src/storage/ProjectStore";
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
      `${JSON.stringify({ primaryStyleId: "", rationale: "", integrationPattern: "", blocks: [] }, null, 2)}\n`,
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

  it("counts Excalidraw drawings in the sketch count, but not other files", async () => {
    await seedProject(env.vault, "P");
    await env.vault.seed("P/sketches/board.tldr", "{}");
    await env.vault.seed("P/sketches/context-map.excalidraw.md", "---\nexcalidraw-plugin: parsed\n---\n");
    await env.vault.seed("P/sketches/notes.md", "# not a sketch\n");
    const store = await ProjectStore.open(env.app, "P");
    const snapshot = await store.loadAll();
    expect(snapshot.sketchCount).toBe(2);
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
