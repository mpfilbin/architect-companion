// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { summarize } from "../../src/domain/summary";
import { ProjectStore } from "../../src/storage/ProjectStore";
import Overview from "../../src/ui/overview/Overview.svelte";
import { isModuleEnabled } from "../../src/ui/modules";
import { buildTiles } from "../../src/ui/overview/tiles";
import { uiPortsContext } from "../../src/ui/ports";
import type { SettingsStore } from "../../src/plugin-contract";
import { RecordingReportExporter } from "../support/doubles/RecordingReportExporter";
import { StubDialogs } from "../support/doubles/StubDialogs";
import { ProjectState } from "../../src/ui/state";
import { emptySnapshot } from "../support/fixtures";
import { click, render } from "../support/svelte";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("Building the overview tiles", () => {
  const tiles = () => {
    const snapshot = emptySnapshot();
    snapshot.architecture.primaryStyleId = "layered";
    return buildTiles(summarize("P", snapshot));
  };

  it("mirrors the app's tiles", () => {
    expect(tiles().map((tile) => tile.label)).toEqual([
      "Vision", "Principles", "Architecture", "Roadmap", "Governance", "Risks", "Decisions", "Quality", "Requirements", "Diagrams", "Sketches", "Notes",
    ]);
  });

  it("enables only built modules", () => {
    expect(tiles().filter((tile) => tile.enabled !== isModuleEnabled(tile.module)).map((tile) => tile.module)).toEqual([]);
  });

  it("names the primary style on the Architecture tile", () => {
    expect(tiles()[2].detail).toBe("Layered / N-tier");
  });

  it("says there are no driving characteristics on the Quality tile", () => {
    expect(tiles()[7].detail).toBe("No driving characteristics");
  });

  it("describes the Roadmap tile", () => {
    expect(tiles()[3].detail).toBe("Work packages and transitions");
  });

  it("counts the notes on the Notes tile", () => {
    const summary = summarize("P", emptySnapshot());
    expect(buildTiles({ ...summary, counts: { ...summary.counts, notes: 4 } }).at(-1)).toMatchObject({ label: "Notes", module: "notes", count: 4, enabled: true });
  });
});

describe("The overview", () => {
  const DECISION = '---\nid: "0001"\ntitle: "First"\nstatus: accepted\ndate: 2026-01-01\n---\n';

  async function setup(files: Record<string, string> = { "P/decisions/0001-a.md": DECISION, "P/risks/risks.json": "{ broken" }) {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    for (const [path, text] of Object.entries(files)) await env.vault.seed(path, text);
    const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
    await project.reload();
    const dialogs = new StubDialogs();
    const reports = new RecordingReportExporter();
    const rememberProject = vi.fn(async () => {});
    const settings = { settings: {}, saveSettings: async () => {}, rememberProject, forgetProject: async () => {}, clearRecentProjects: async () => {} } as SettingsStore;
    const onnavigate = vi.fn();
    const target = render(Overview, { project, onnavigate }, uiPortsContext({ notifier: env.notifier, dialogs, settings, reports }));
    return { env, project, dialogs, reports, rememberProject, target, onnavigate };
  }
  const tile = (target: HTMLElement, label: string) => [...target.querySelectorAll<HTMLButtonElement>(".ac-tile")].find((t) => t.textContent?.includes(label))!;
  const issue = (target: HTMLElement, text: string) => [...target.querySelectorAll<HTMLButtonElement>(".ac-link")].find((b) => b.textContent?.includes(text))!;

  describe("when it opens", () => {
    it("shows the project's name", async () => {
      expect((await setup()).target.querySelector("h2")?.textContent).toBe("Payments");
    });

    it("lists a health issue", async () => {
      expect((await setup()).target.textContent).toContain("No architecture style chosen");
    });

    it("lists a file that could not be read", async () => {
      expect((await setup()).target.textContent).toContain("risks/risks.json could not be read");
    });

    it("shows a tile for every module", async () => {
      expect((await setup()).target.querySelectorAll(".ac-tile")).toHaveLength(12);
    });

    it("shows the recent decision's id", async () => {
      expect((await setup()).target.textContent).toContain("0001");
    });

    it("shows the recent decision's title", async () => {
      expect((await setup()).target.textContent).toContain("First");
    });
  });

  describe("when the Decisions tile is clicked", () => {
    it("opens the Decisions module", async () => {
      const { target, onnavigate } = await setup();
      click(tile(target, "Decisions"));
      expect(onnavigate).toHaveBeenCalledWith("decisions");
    });
  });

  describe("when a recent decision is clicked", () => {
    it("opens that decision", async () => {
      const { target, onnavigate } = await setup();
      click(target.querySelector<HTMLButtonElement>(".ac-recent-adr")!);
      expect(onnavigate).toHaveBeenCalledWith("decisions", "0001-a.md");
    });
  });

  describe("when the Architecture tile is clicked", () => {
    it("is enabled", async () => {
      expect(tile((await setup()).target, "Architecture").disabled).toBe(false);
    });

    it("opens the Architecture module", async () => {
      const { target, onnavigate } = await setup();
      click(tile(target, "Architecture"));
      expect(onnavigate).toHaveBeenCalledWith("architecture");
    });
  });

  describe("when the architecture health issue is clicked", () => {
    it("opens the Architecture module", async () => {
      const { target, onnavigate } = await setup();
      click(issue(target, "No architecture style chosen"));
      expect(onnavigate).toHaveBeenLastCalledWith("architecture");
    });
  });

  describe("when a stakeholder has no concerns recorded", () => {
    const files = { "P/stakeholders/stakeholders.json": JSON.stringify({ items: [{ id: "STK-001", name: "CFO", influence: "high", interest: "low" }] }) };

    it("opens the Stakeholders tab from the issue", async () => {
      const { target, onnavigate } = await setup(files);
      click(issue(target, "no concerns recorded"));
      expect(onnavigate).toHaveBeenLastCalledWith("vision", null, "stakeholders");
    });

    it("summarises it on the Vision tile", async () => {
      expect(tile((await setup(files)).target, "Vision").textContent).toContain("stakeholders · vision not written");
    });

    it("opens the Vision module from its tile", async () => {
      const { target, onnavigate } = await setup(files);
      click(tile(target, "Vision"));
      expect(onnavigate).toHaveBeenLastCalledWith("vision");
    });
  });

  describe("when Edit details is clicked and the name changed", () => {
    const edited = async () => {
      const loaded = await setup();
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-edit-details")!);
      await loaded.dialogs.detailsForms[0].onsubmit("Ledger", "");
      return loaded;
    };

    it("opens the details dialog on the project's name and description", async () => {
      const loaded = await setup();
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-edit-details")!);
      expect(loaded.dialogs.detailsForms.map((form) => form.current.name)).toEqual(["Payments"]);
    });

    it("writes the new name", async () => {
      expect(JSON.parse((await edited()).env.vault.text("P/architect.json")!).name).toBe("Ledger");
    });

    it("remembers the project under its new name", async () => {
      expect((await edited()).rememberProject).toHaveBeenCalledWith("P", "Ledger");
    });

    it("shows the new name", async () => {
      const { target } = await edited();
      await vi.waitFor(() => expect(target.querySelector("h2")?.textContent).toBe("Ledger"));
    });
  });

  describe("when Export report is clicked", () => {
    it("starts the export", async () => {
      const { target, reports } = await setup();
      click(target.querySelector<HTMLButtonElement>(".ac-export-report")!);
      expect(reports.opened).toBe(1);
    });
  });
});
