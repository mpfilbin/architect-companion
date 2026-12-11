import { afterEach, describe, expect, it, vi } from "vitest";
import { NEWER_FORMAT, ProjectStore } from "../../src/storage/ProjectStore";
import { blankAdr } from "../../src/domain/adr";
import { makeApp, seedProject } from "../support/vault";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const adrFile = (id: string, title: string) => `---\nid: "${id}"\ntitle: "${title}"\n---\n`;

describe("Creating a project", () => {
  const created = async () => {
    const env = makeApp();
    await env.vault.createFolder("Work");
    const store = await ProjectStore.create(env.ports, "Work", "  Payments Platform ", " Money ");
    return { env, store };
  };
  const text = async (path: string) => (await created()).env.vault.text(`Work/payments-platform/${path}`);

  it("puts it in a slugged folder", async () => {
    expect((await created()).store.root).toBe("Work/payments-platform");
  });

  it("writes architect.json with the trimmed name and description", async () => {
    expect(JSON.parse((await text("architect.json"))!)).toMatchObject({ schemaVersion: 1, name: "Payments Platform", description: "Money" });
  });

  it.each([
    ["architecture/system.json", { primaryStyleId: "", integrationPattern: "", blocks: [] }],
    ["quality/characteristics.json", { items: [], tradeoffs: [] }],
    ["requirements/requirements.json", { items: [] }],
    ["risks/risks.json", { items: [] }],
  ])("scaffolds %s", async (path, content) => {
    expect(await text(path)).toBe(json(content));
  });

  it.each(["decisions", "diagrams", "sketches"])("scaffolds the %s folder", async (folder) => {
    expect((await created()).env.vault.getFolderByPath(`Work/payments-platform/${folder}`)).not.toBeNull();
  });

  describe("when the parent is /", () => {
    it("creates it at the vault root", async () => {
      const store = await ProjectStore.create(makeApp().ports, "/", "Alpha", "");
      expect(store.root).toBe("alpha");
    });
  });

  describe("when the name is empty", () => {
    it("refuses", async () => {
      await expect(ProjectStore.create(makeApp().ports, "/", "  ", "")).rejects.toThrow("Project name is required");
    });
  });

  describe("when the folder exists", () => {
    it("refuses", async () => {
      const env = makeApp();
      await env.vault.createFolder("alpha");
      await expect(ProjectStore.create(env.ports, "/", "Alpha", "")).rejects.toThrow("A folder with that name already exists in the chosen location");
    });
  });
});

describe("Initializing a project in an existing folder", () => {
  describe("when the folder has module files", () => {
    const initialized = async () => {
      const env = makeApp();
      await env.vault.seed("Existing/risks/risks.json", '{"items":[{"id":"K1"}]}');
      return { env, store: await ProjectStore.initialize(env.ports, "Existing", "Existing", "") };
    };

    it("uses the folder as the root", async () => {
      expect((await initialized()).store.root).toBe("Existing");
    });

    it("does not overwrite a module file", async () => {
      expect((await initialized()).env.vault.text("Existing/risks/risks.json")).toBe('{"items":[{"id":"K1"}]}');
    });

    it("adds architect.json", async () => {
      expect((await initialized()).env.vault.text("Existing/architect.json")).toContain('"name": "Existing"');
    });
  });

  describe("when the folder is already a project", () => {
    it("refuses", async () => {
      const env = makeApp();
      await seedProject(env.vault, "P");
      await expect(ProjectStore.initialize(env.ports, "P", "P", "")).rejects.toThrow("This folder is already an Architect Companion project");
    });
  });

  describe("when the folder is missing", () => {
    it("asks for a folder", async () => {
      await expect(ProjectStore.initialize(makeApp().ports, "Nope", "Nope", "")).rejects.toThrow("Choose a folder");
    });
  });
});

describe("Opening a project", () => {
  describe("when the folder has no architect.json", () => {
    it("refuses", async () => {
      const env = makeApp();
      await env.vault.createFolder("Plain");
      await expect(ProjectStore.open(env.ports, "Plain")).rejects.toThrow("This folder is not an Architect Companion project");
    });
  });
});

describe("Loading a project", () => {
  describe("when the decisions folder has strays", () => {
    it("does not list a README or an index as a decision", async () => {
      const env = makeApp();
      await seedProject(env.vault, "P");
      await env.vault.seed("P/decisions/0001-a.md", adrFile("0001", "A"));
      for (const stray of ["README.md", "readme.md", "Index.md", "template.md", "_notes.md"]) await env.vault.seed(`P/decisions/${stray}`, "# About these decisions\n");
      const store = await ProjectStore.open(env.ports, "P");
      expect((await store.loadAll()).adrs.map((adr) => adr.fileName)).toEqual(["0001-a.md"]);
    });
  });

  describe("when the project has files in every module", () => {
    const loaded = async () => {
      const env = makeApp();
      await seedProject(env.vault, "P");
      await env.vault.seed("P/diagrams/context.mmd", "graph TD");
      await env.vault.seed("P/diagrams/context.svg", "<svg/>");
      await env.vault.seed("P/sketches/board.tldr", "{}");
      await env.vault.seed("P/decisions/0001-a.md", adrFile("0001", "A"));
      await env.vault.seed("P/decisions/0002-b.md", adrFile("0002", "B"));
      await env.vault.seed("P/decisions/nested/0003-c.md", "ignored");
      const store = await ProjectStore.open(env.ports, "P");
      return { store, snapshot: await store.loadAll() };
    };

    it("reads the project's name", async () => {
      expect((await loaded()).snapshot.meta.name).toBe("Payments");
    });

    it("lists decisions newest first, skipping nested folders", async () => {
      expect((await loaded()).snapshot.adrs.map((adr) => adr.id)).toEqual(["0002", "0001"]);
    });

    it("counts diagram files only", async () => {
      expect((await loaded()).snapshot.diagramCount).toBe(1);
    });

    it("counts sketches", async () => {
      expect((await loaded()).snapshot.sketchCount).toBe(1);
    });

    it("tolerates missing files", async () => {
      expect((await loaded()).snapshot.requirements).toEqual({ items: [] });
    });

    it("reports no problem", async () => {
      const { store } = await loaded();
      expect(store.problems()).toEqual([]);
    });
  });

  describe("when the sketches folder has other files", () => {
    it("counts only .tldr files as sketches", async () => {
      const env = makeApp();
      await seedProject(env.vault, "P");
      await env.vault.seed("P/sketches/board.tldr", "{}");
      await env.vault.seed("P/sketches/context-map.excalidraw.md", "---\nexcalidraw-plugin: parsed\n---\n");
      await env.vault.seed("P/sketches/notes.md", "# not a sketch\n");
      const store = await ProjectStore.open(env.ports, "P");
      expect((await store.loadAll()).sketchCount).toBe(1);
    });
  });

  describe("when JSON and decision frontmatter cannot be read", () => {
    const loaded = async () => {
      const env = makeApp();
      await seedProject(env.vault, "P");
      await env.vault.seed("P/risks/risks.json", "{ broken");
      await env.vault.seed("P/decisions/0001-a.md", "---\ntitle: [x\n---\n");
      const store = await ProjectStore.open(env.ports, "P");
      return { store, snapshot: await store.loadAll() };
    };

    it("loads the unreadable module as empty", async () => {
      expect((await loaded()).snapshot.risks).toEqual({ items: [] });
    });

    it("reports each unreadable file as a problem", async () => {
      expect((await loaded()).store.problems().map((problem) => problem.file).sort()).toEqual(["decisions/0001-a.md", "risks/risks.json"]);
    });
  });
});

describe("Saving a decision", () => {
  async function openSeeded() {
    const env = makeApp();
    await seedProject(env.vault, "P");
    return { env, store: await ProjectStore.open(env.ports, "P") };
  }

  describe("when it is new", () => {
    const saved = async () => {
      const { env, store } = await openSeeded();
      const before = JSON.parse(env.vault.text("P/architect.json")!).updated;
      return { env, before, saved: await store.saveAdr({ ...blankAdr("2026-02-01"), title: "Use Kafka", tags: [" events ", ""] }) };
    };

    it("numbers it, names its file after the title and trims its tags", async () => {
      expect((await saved()).saved).toMatchObject({ id: "0001", fileName: "0001-use-kafka.md", tags: ["events"] });
    });

    it("writes the file", async () => {
      expect((await saved()).env.vault.text("P/decisions/0001-use-kafka.md")).toContain('title: "Use Kafka"');
    });

    it("touches architect.json", async () => {
      const { env, before } = await saved();
      expect(JSON.parse(env.vault.text("P/architect.json")!).updated).not.toBe(before);
    });

    it("returns exactly what a re-read gives", async () => {
      const { store } = await openSeeded();
      const result = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "T", context: "  C  " });
      expect(result).toEqual(await store.readAdr(result.fileName));
    });
  });

  describe("when it has no title", () => {
    it("is refused", async () => {
      const { store } = await openSeeded();
      await expect(store.saveAdr(blankAdr("2026-02-01"))).rejects.toThrow("Decision title is required");
    });
  });

  describe("when it supersedes a decision whose frontmatter could not be parsed", () => {
    const superseding = async () => {
      const { env, store } = await openSeeded();
      const broken = '---\nid: "0001"\ntitle: [x\n---\n\nbody\n';
      await env.vault.seed("P/decisions/0001-a.md", broken);
      await store.loadAll();
      return { env, broken, saved: await store.saveAdr({ ...blankAdr("2026-02-01"), title: "New", supersedes: "0001" }) };
    };

    it("keeps the link", async () => {
      expect((await superseding()).saved.supersedes).toBe("0001");
    });

    it("does not rewrite the unparsed decision", async () => {
      const { env, broken } = await superseding();
      expect(env.vault.text("P/decisions/0001-a.md")).toBe(broken);
    });
  });

  describe("when a decision supersedes another", () => {
    const superseding = async () => {
      const { store } = await openSeeded();
      const first = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "Old" });
      const second = await store.saveAdr({ ...blankAdr("2026-02-02"), title: "New", supersedes: first.id });
      return { store, first, second };
    };

    it("marks the old one superseded", async () => {
      const { store, first } = await superseding();
      expect((await store.readAdr(first.fileName)).status).toBe("superseded");
    });

    it("records which decision superseded it", async () => {
      const { store, first, second } = await superseding();
      expect((await store.readAdr(first.fileName)).supersededBy).toBe(second.id);
    });

    it("updates the new decision in place when edited", async () => {
      const { store, second } = await superseding();
      expect((await store.saveAdr({ ...second, decision: "Go" })).fileName).toBe(second.fileName);
    });

    it("saves the edit", async () => {
      const { store, second } = await superseding();
      await store.saveAdr({ ...second, decision: "Go" });
      expect((await store.readAdr(second.fileName)).decision).toBe("Go");
    });
  });

  describe("when a supersede is undone", () => {
    async function superseding() {
      const { store } = await openSeeded();
      const first = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "Old", status: "accepted" });
      const second = await store.saveAdr({ ...blankAdr("2026-02-02"), title: "New", supersedes: first.id });
      return { store, first, second };
    }
    const state = async (store: ProjectStore, fileName: string) => {
      const adr = await store.readAdr(fileName);
      return [adr.status, adr.supersededBy];
    };

    describe("and the new decision no longer supersedes it", () => {
      it("puts the old decision back, as accepted", async () => {
        const { store, first, second } = await superseding();
        await store.saveAdr({ ...second, supersedes: "" });
        expect(await state(store, first.fileName)).toEqual(["accepted", ""]);
      });
    });

    describe("and the new decision names another one", () => {
      const moved = async () => {
        const loaded = await superseding();
        const other = await loaded.store.saveAdr({ ...blankAdr("2026-02-03"), title: "Other", status: "accepted" });
        await loaded.store.saveAdr({ ...loaded.second, supersedes: other.id });
        return { ...loaded, other };
      };

      it("puts the first back as accepted", async () => {
        const { store, first } = await moved();
        expect((await store.readAdr(first.fileName)).status).toBe("accepted");
      });

      it("supersedes the other", async () => {
        const { store, other, second } = await moved();
        expect(await state(store, other.fileName)).toEqual(["superseded", second.id]);
      });
    });

    describe("and the new decision is deleted", () => {
      it("puts the old decision back, as accepted", async () => {
        const { store, first, second } = await superseding();
        await store.deleteAdr(second.fileName);
        expect(await state(store, first.fileName)).toEqual(["accepted", ""]);
      });
    });

    describe("and the decision is saved with the same link", () => {
      it("leaves the old one superseded", async () => {
        const { store, first, second } = await superseding();
        await store.saveAdr({ ...second, decision: "Go" });
        expect((await store.readAdr(first.fileName)).status).toBe("superseded");
      });
    });

    describe("and a third decision claims one that something else superseded", () => {
      const claimed = async () => {
        const loaded = await superseding();
        const third = await loaded.store.saveAdr({ ...blankAdr("2026-02-04"), title: "Third" });
        await loaded.store.saveAdr({ ...third, supersedes: loaded.first.id });
        return { ...loaded, third };
      };

      it("does not take it over", async () => {
        const { store, first, second } = await claimed();
        expect((await store.readAdr(first.fileName)).supersededBy).toBe(second.id);
      });

      it("does not undo the second's claim when the third drops its own", async () => {
        const { store, first, third } = await claimed();
        await store.saveAdr({ ...third, supersedes: "" });
        expect((await store.readAdr(first.fileName)).status).toBe("superseded");
      });
    });
  });
});

describe("Deleting a decision", () => {
  const deleted = async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const store = await ProjectStore.open(env.ports, "P");
    const saved = await store.saveAdr({ ...blankAdr("2026-02-01"), title: "T" });
    await store.deleteAdr(saved.fileName);
    return { env, store, saved };
  };

  it("removes the file", async () => {
    const { env, saved } = await deleted();
    expect(env.vault.getFileByPath(`P/decisions/${saved.fileName}`)).toBeNull();
  });

  it("can no longer be read", async () => {
    const { store, saved } = await deleted();
    await expect(store.readAdr(saved.fileName)).rejects.toThrow("That decision no longer exists");
  });

  it("can no longer be deleted", async () => {
    const { store, saved } = await deleted();
    await expect(store.deleteAdr(saved.fileName)).rejects.toThrow("That decision no longer exists");
  });
});

describe("Reaching a decision by file name", () => {
  const opened = async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    return ProjectStore.open(env.ports, "P");
  };

  it("refuses to read an unsafe name", async () => {
    await expect((await opened()).readAdr("../architect.json")).rejects.toThrow("Decision file name is not valid");
  });

  it("finds no file for an unsafe name", async () => {
    expect((await opened()).adrFile("../x.md")).toBeNull();
  });
});

describe("Updating the project's details", () => {
  const opened = async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    return { env, store: await ProjectStore.open(env.ports, "P") };
  };

  it("renames the project, trimming the name and description", async () => {
    const { store } = await opened();
    expect(await store.updateMeta(" Renamed ", " D ")).toMatchObject({ name: "Renamed", description: "D" });
  });

  it("requires a name", async () => {
    const { store } = await opened();
    await expect(store.updateMeta(" ", "")).rejects.toThrow("Project name is required");
  });

  describe("when architect.json could not be parsed", () => {
    const broken = async () => {
      const loaded = await opened();
      await loaded.env.vault.seed("P/architect.json", "{ broken");
      return loaded;
    };

    it("refuses to overwrite it", async () => {
      const { store } = await broken();
      await expect(store.updateMeta("X", "")).rejects.toThrow("architect.json could not be read");
    });

    it("leaves it as it was", async () => {
      const { env, store } = await broken();
      await store.updateMeta("X", "").catch(() => undefined);
      expect(env.vault.text("P/architect.json")).toBe("{ broken");
    });
  });
});

describe("Watching a project", () => {
  afterEach(() => vi.useRealTimers());

  describe("when files change under the root and elsewhere", () => {
    const watched = async () => {
      vi.useFakeTimers();
      const env = makeApp();
      await seedProject(env.vault, "P");
      await env.vault.seed("Other/x.md", "x");
      const store = await ProjectStore.open(env.ports, "P");
      const onChange = vi.fn();
      const stop = store.watch(onChange, 300);
      await env.vault.seed("P/decisions/0001-a.md", "a");
      await env.vault.seed("P/decisions/0001-a.md", "b");
      await env.vault.seed("Other/x.md", "y");
      await env.vault.seed("PX/y.md", "y");
      return { env, onChange, stop };
    };

    it("waits for the debounce", async () => {
      const { onChange } = await watched();
      vi.advanceTimersByTime(299);
      expect(onChange).not.toHaveBeenCalled();
    });

    it("calls back once, after the debounce, for all the changes under the root", async () => {
      const { onChange } = await watched();
      vi.advanceTimersByTime(300);
      expect(onChange).toHaveBeenCalledTimes(1);
    });

    it("stops listening when stopped", async () => {
      const { env, stop } = await watched();
      stop();
      expect(env.vault.listenerCount()).toBe(0);
    });
  });

  describe("when a file is renamed out of the project", () => {
    it("notices", async () => {
      vi.useFakeTimers();
      const env = makeApp();
      await seedProject(env.vault, "P");
      const store = await ProjectStore.open(env.ports, "P");
      const onChange = vi.fn();
      store.watch(onChange, 10);
      env.vault.emit("rename", { path: "Elsewhere/a.md" }, "P/decisions/a.md");
      vi.advanceTimersByTime(10);
      expect(onChange).toHaveBeenCalledTimes(1);
    });
  });
});

describe("Editing data a newer version stored", () => {
  const FILES = ["architect.json", "architecture/system.json", "quality/characteristics.json", "requirements/requirements.json", "risks/risks.json"];

  async function open(schemaVersion = 1) {
    const env = makeApp();
    const read = (path: string) => JSON.parse(env.vault.text(path)!);
    const seed = (path: string, value: unknown) => env.vault.seed(path, json(value));
    await seedProject(env.vault, "P");
    await seed("P/architect.json", { ...read("P/architect.json"), schemaVersion, method: "togaf" });
    await seed("P/architecture/system.json", { primaryStyleId: "", integrationPattern: "", phases: ["baseline"], blocks: [{ id: "b1", name: "API", kind: "Layer", responsibility: "", technology: "", dependsOn: [], lifecycle: "retire" }, { id: "b2", name: "DB", kind: "Layer", responsibility: "", technology: "", dependsOn: ["b1"], lifecycle: "new" }] });
    await seed("P/quality/characteristics.json", { items: [{ id: "q1", catalogId: "security", name: "Security", scenario: { measure: "m", artifact: "gateway" }, principleIds: ["p1"] }, { id: "q2", catalogId: "cost", name: "Cost", weight: 2 }], tradeoffs: [{ id: "t1", leftId: "security", rightId: "cost", decision: "", adrFileName: "", reviewed: "2027" }] });
    await seed("P/requirements/requirements.json", { items: [{ id: "REQ-001", statement: "Old", stakeholderIds: ["s1"] }], baseline: 3 });
    await seed("P/risks/risks.json", { items: [{ id: "RSK-001", name: "Risk", workPackage: "wp1" }] });
    const store = await ProjectStore.open(env.ports, "P");
    return { env, read, seed, store, snapshot: await store.loadAll() };
  }

  describe("when every structured document is edited, including by drafts that never saw the unknown fields", () => {
    const edited = async () => {
      const loaded = await open();
      const { store, snapshot } = loaded;
      // Built afresh, as a form or dialog may do, without the unknown fields.
      await store.upsertBlock({ id: "b1", name: "Gateway", kind: "Layer", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" });
      await store.upsertQualityItem({ ...snapshot.quality.items[0], notes: "edited" });
      await store.moveQualityItem("q2", 0);
      await store.upsertTradeoff({ id: "other", leftId: "security", rightId: "cost", decision: "lean", adrFileName: "" });
      await store.upsertRequirement({ ...snapshot.requirements.items[0], statement: "New" });
      await store.upsertRisk({ ...snapshot.risks.items[0], name: "Renamed" });
      await store.updateMeta("Renamed", "");
      return loaded.read;
    };

    it("keeps the project's unknown fields", async () => {
      expect((await edited())("P/architect.json")).toMatchObject({ name: "Renamed", method: "togaf" });
    });

    it("keeps the architecture's unknown fields", async () => {
      expect((await edited())("P/architecture/system.json").phases).toEqual(["baseline"]);
    });

    it("keeps each block's unknown fields", async () => {
      expect((await edited())("P/architecture/system.json").blocks.map((b: any) => [b.name, b.lifecycle])).toEqual([["Gateway", "retire"], ["DB", "new"]]);
    });

    it("keeps the moved quality item's unknown fields", async () => {
      expect((await edited())("P/quality/characteristics.json").items.map((i: any) => [i.id, i.weight])).toEqual([["q2", 2], ["q1", undefined]]);
    });

    it("keeps the edited quality item's unknown fields", async () => {
      expect((await edited())("P/quality/characteristics.json").items[1]).toMatchObject({ notes: "edited", principleIds: ["p1"], scenario: { measure: "m", artifact: "gateway" } });
    });

    it("keeps the trade-off's unknown fields", async () => {
      expect((await edited())("P/quality/characteristics.json").tradeoffs).toEqual([expect.objectContaining({ id: "t1", decision: "lean", reviewed: "2027" })]);
    });

    it("keeps the requirements' unknown fields", async () => {
      expect((await edited())("P/requirements/requirements.json")).toMatchObject({ baseline: 3, items: [{ statement: "New", stakeholderIds: ["s1"] }] });
    });

    it("keeps the risk's unknown fields", async () => {
      expect((await edited())("P/risks/risks.json").items[0]).toMatchObject({ name: "Renamed", workPackage: "wp1" });
    });
  });

  describe("when an item is deleted", () => {
    it("takes its unknown fields with it", async () => {
      const { store, read } = await open();
      await store.removeBlock("b1");
      expect(read("P/architecture/system.json").blocks).toEqual([expect.objectContaining({ id: "b2", lifecycle: "new", dependsOn: [] })]);
    });
  });

  describe("when the project's format is newer", () => {
    it("says so as a problem", async () => {
      const { store } = await open(3);
      expect(store.problems()).toEqual([{ file: "architect.json", message: NEWER_FORMAT }]);
    });

    it("refuses to save a block", async () => {
      const { store, snapshot } = await open(3);
      await expect(store.upsertBlock(snapshot.architecture.blocks[0])).rejects.toThrow(NEWER_FORMAT);
    });

    it("refuses to save a quality item", async () => {
      const { store, snapshot } = await open(3);
      await expect(store.upsertQualityItem(snapshot.quality.items[0])).rejects.toThrow(NEWER_FORMAT);
    });

    it("refuses to save a requirement", async () => {
      const { store, snapshot } = await open(3);
      await expect(store.upsertRequirement(snapshot.requirements.items[0])).rejects.toThrow(NEWER_FORMAT);
    });

    it("refuses to delete a risk", async () => {
      const { store } = await open(3);
      await expect(store.deleteRisk("RSK-001")).rejects.toThrow(NEWER_FORMAT);
    });

    it("refuses to update the project's details", async () => {
      const { store } = await open(3);
      await expect(store.updateMeta("Renamed", "")).rejects.toThrow(NEWER_FORMAT);
    });

    it("refuses to save a decision", async () => {
      const { store } = await open(3);
      await expect(store.saveAdr({ ...blankAdr(), title: "Choose" })).rejects.toThrow(NEWER_FORMAT);
    });

    it("refuses to delete a decision, leaving it in place", async () => {
      const { env, store } = await open(3);
      await env.vault.seed("P/decisions/0001-a.md", "# a\n");
      await expect(store.deleteAdr("0001-a.md")).rejects.toThrow(NEWER_FORMAT);
    });

    it("leaves every file as it was", async () => {
      const { env, store, snapshot } = await open(3);
      const texts = () => FILES.map((f) => env.vault.text(`P/${f}`));
      const before = texts();
      await store.upsertBlock(snapshot.architecture.blocks[0]).catch(() => undefined);
      await store.upsertQualityItem(snapshot.quality.items[0]).catch(() => undefined);
      await store.upsertRequirement(snapshot.requirements.items[0]).catch(() => undefined);
      await store.deleteRisk("RSK-001").catch(() => undefined);
      await store.updateMeta("Renamed", "").catch(() => undefined);
      await store.saveAdr({ ...blankAdr(), title: "Choose" }).catch(() => undefined);
      expect(texts()).toEqual(before);
    });
  });

  describe("when architect.json stops parsing between the read and the write", () => {
    const racing = async () => {
      const loaded = await open();
      loaded.env.vault.onBeforeProcess = () => loaded.env.vault.poke("P/architect.json", '{"schemaVersion": 2, "na');
      return { ...loaded, result: loaded.store.updateMeta("Renamed", "") };
    };

    it("refuses to overwrite it", async () => {
      await expect((await racing()).result).rejects.toThrow("architect.json could not be read; fix or remove it before saving");
    });

    it("leaves it as it was", async () => {
      const { env, result } = await racing();
      await result.catch(() => undefined);
      expect(env.vault.text("P/architect.json")).toBe('{"schemaVersion": 2, "na');
    });
  });

  describe("when the format becomes one this version knows", () => {
    const reopened = async () => {
      const loaded = await open(3);
      await loaded.seed("P/architect.json", { ...loaded.read("P/architect.json"), schemaVersion: 1 });
      await loaded.store.loadAll();
      return loaded;
    };

    it("has no problem", async () => {
      expect((await reopened()).store.problems()).toEqual([]);
    });

    it("can be edited again", async () => {
      const { store, read } = await reopened();
      await store.updateMeta("Renamed", "");
      expect(read("P/architect.json").name).toBe("Renamed");
    });
  });
});
