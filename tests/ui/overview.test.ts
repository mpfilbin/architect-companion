// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { summarize } from "../../src/domain/summary";
import { ProjectStore } from "../../src/storage/ProjectStore";
import Overview from "../../src/ui/overview/Overview.svelte";
import { isModuleEnabled } from "../../src/ui/modules";
import { buildTiles } from "../../src/ui/overview/tiles";
import { ProjectState } from "../../src/ui/state";
import { emptySnapshot } from "../support/fixtures";
import { click, render } from "../support/svelte";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("buildTiles", () => {
  it("mirrors the app's tiles and enables only built modules", () => {
    const snapshot = emptySnapshot();
    snapshot.architecture.primaryStyleId = "layered";
    const tiles = buildTiles(summarize("P", snapshot));
    expect(tiles.map((tile) => tile.label)).toEqual([
      "Vision", "Principles", "Architecture", "Roadmap", "Governance", "Risks", "Decisions", "Quality", "Requirements", "Diagrams", "Sketches", "Notes",
    ]);
    expect(tiles[2].detail).toBe("Layered / N-tier");
    for (const tile of tiles) expect(tile.enabled, tile.module).toBe(isModuleEnabled(tile.module));
    expect(tiles[7].detail).toBe("No driving characteristics");
    expect(tiles[3].detail).toBe("Work packages and transitions");
  });

  it("includes a Notes tile", () => {
    const summary = summarize("P", emptySnapshot());
    const tiles = buildTiles({ ...summary, counts: { ...summary.counts, notes: 4 } });
    expect(tiles.at(-1)).toMatchObject({ label: "Notes", module: "notes", count: 4, enabled: true });
  });
});

describe("Overview", () => {
  async function setup() {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "First"\nstatus: accepted\ndate: 2026-01-01\n---\n');
    await env.vault.seed("P/risks/risks.json", "{ broken");
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const host = { app: env.app, plugin: { rememberProject: vi.fn(async () => {}) }, setProject: vi.fn(), persist: vi.fn() };
    const onnavigate = vi.fn();
    const target = render(Overview, { host, project, onnavigate });
    return { env, project, host, target, onnavigate };
  }

  it("shows the name, health issues, tiles, recent decisions and problems", async () => {
    const { target } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("Payments");
    expect(target.textContent).toContain("No architecture style chosen");
    expect(target.textContent).toContain("risks/risks.json could not be read");
    expect(target.querySelectorAll(".ac-tile")).toHaveLength(12);
    expect(target.textContent).toContain("0001");
    expect(target.textContent).toContain("First");
  });

  it("navigates from the Decisions tile and a recent decision", async () => {
    const { target, onnavigate } = await setup();
    const decisionsTile = [...target.querySelectorAll<HTMLButtonElement>(".ac-tile")].find((tile) => tile.textContent?.includes("Decisions"))!;
    click(decisionsTile);
    expect(onnavigate).toHaveBeenCalledWith("decisions");
    click(target.querySelector<HTMLButtonElement>(".ac-recent-adr")!);
    expect(onnavigate).toHaveBeenCalledWith("decisions", "0001-a.md");
  });

  it("opens the Stakeholders tab from a stakeholder issue, and the Vision module from its tile", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P", "Payments");
    await env.vault.seed("P/stakeholders/stakeholders.json", JSON.stringify({ items: [{ id: "STK-001", name: "CFO", influence: "high", interest: "low" }] }));
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const onnavigate = vi.fn();
    const target = render(Overview, { host: { app: env.app, plugin: { rememberProject: vi.fn(async () => {}) }, setProject: vi.fn(), persist: vi.fn() }, project, onnavigate });
    const issue = [...target.querySelectorAll<HTMLButtonElement>(".ac-link")].find((b) => b.textContent?.includes("no concerns recorded"))!;
    click(issue);
    expect(onnavigate).toHaveBeenLastCalledWith("vision", null, "stakeholders");
    const tile = [...target.querySelectorAll<HTMLButtonElement>(".ac-tile")].find((t) => t.textContent?.includes("Vision"))!;
    expect(tile.textContent).toContain("stakeholders · vision not written");
    click(tile);
    expect(onnavigate).toHaveBeenLastCalledWith("vision");
  });

  it("navigates from the Architecture tile and the architecture health issue", async () => {
    const { target, onnavigate } = await setup();
    const tile = [...target.querySelectorAll<HTMLButtonElement>(".ac-tile")].find((t) => t.textContent?.includes("Architecture"))!;
    expect(tile.disabled).toBe(false);
    click(tile);
    expect(onnavigate).toHaveBeenCalledWith("architecture");
    const issue = [...target.querySelectorAll<HTMLButtonElement>(".ac-link")].find((b) => b.textContent?.includes("No architecture style chosen"))!;
    click(issue);
    expect(onnavigate).toHaveBeenLastCalledWith("architecture");
  });

  it("edits project details", async () => {
    const { target, env, host } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-edit-details")!);
    expect(modals).toHaveLength(1);
    settingNamed("Name").texts[0].change("Ledger");
    await settingNamed("Save").buttons[0].click();
    expect(JSON.parse(env.vault.text("P/architect.json")!).name).toBe("Ledger");
    expect(host.plugin.rememberProject).toHaveBeenCalledWith("P", "Ledger");
    await vi.waitFor(() => expect(target.querySelector("h2")?.textContent).toBe("Ledger"));
  });

  it("opens the Export report modal", async () => {
    const { target, host } = await setup();
    (host.plugin as any).kroki = { enabled: false };
    click(target.querySelector<HTMLButtonElement>(".ac-export-report")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Export report");
  });
});
