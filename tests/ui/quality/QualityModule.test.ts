// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { characteristicById } from "../../../src/domain/catalog";
import { newQualityItem } from "../../../src/domain/quality";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import QualityModule from "../../../src/ui/quality/QualityModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(items = [newQualityItem("performance", "q1")], tab: string | null = null, collapsedTradeoffs: string[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/quality/characteristics.json", `${JSON.stringify({ items, tradeoffs: [] }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onroute = vi.fn();
  const plugin = { settings: { collapsedTradeoffs }, saveSettings: vi.fn(async () => {}) };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn() };
  const target = render(QualityModule, { host, project, item: null, tab, onroute, onopenadr: vi.fn() });
  return { env, target, onroute, plugin };
}

describe("QualityModule", () => {
  it("lists items and opens the editor", async () => {
    const { target, onroute } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("Quality attributes");
    expect(target.textContent).toContain("Choose up to three drivers");
    const row = target.querySelector(".ac-quality-row")!;
    expect(row.querySelector(".ac-quality-name")?.textContent).toBe("Performance");
    expect(row.querySelector(".ac-quality-category")?.textContent).toBe("Operational");
    expect(row.querySelector(".ac-quality-priority")?.textContent).toBe("medium");
    expect(row.querySelector(".ac-quality-driving .ac-badge")).toBeNull();
    click(target.querySelector<HTMLButtonElement>(".ac-quality-row")!);
    expect(onroute).toHaveBeenCalledWith("q1", null);
  });

  it("shows the measure in the middle and the Driving badge beside the category and priority", async () => {
    const item = { ...newQualityItem("performance", "q1"), driving: true };
    item.scenario = { ...item.scenario, measure: "p95 under 100ms" };
    const { target } = await setup([item]);
    const row = target.querySelector(".ac-quality-row")!;
    expect(row.querySelector(".ac-quality-measure")?.textContent).toBe("p95 under 100ms");
    expect(row.querySelector(".ac-quality-badges .ac-quality-driving .ac-badge-blue")?.textContent).toBe("Driving");
  });

  it("warns when more than three characteristics are driving", async () => {
    const ids = ["performance", "security", "cost", "privacy"];
    const { target } = await setup(ids.map((id, i) => ({ ...newQualityItem(id, `q${i}`), driving: true })));
    expect(target.textContent).toContain("4 driving");
    expect(target.textContent).toContain(
      "4 characteristics are marked driving. An architecture can only optimize a few. Keep the top three.",
    );
  });

  it("lists the catalog alphabetically in the picker, with the first entry selected", async () => {
    const { target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    const dropdown = settingNamed("Characteristic").dropdowns[0];
    const ids = [...dropdown.options.keys()];
    const names = ids.map((id) => characteristicById(id)!.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names[0]).toBe("Abstraction");
    expect(dropdown.getValue()).toBe(ids[0]);
    expect(ids[0]).toBe("abstraction");
    expect(ids).toContain("extensibility");
    expect(ids).not.toContain("performance");
  });

  it("describes the selected characteristic in the dialog, and updates it when the selection changes", async () => {
    const { target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    const description = () => modals.at(-1)!.contentEl.querySelector(".ac-characteristic-description")!;
    const abstraction = characteristicById("abstraction")!;
    expect(description().textContent).toBe(`${abstraction.category}. ${abstraction.definition}`);
    expect(description().getAttribute("aria-live")).toBe("polite");
    settingNamed("Characteristic").dropdowns[0].change("extensibility");
    const extensibility = characteristicById("extensibility")!;
    expect(description().textContent).toBe(`${extensibility.category}. ${extensibility.definition}`);
    expect(description().textContent).toContain("Structural.");
  });

  it("adds a characteristic from the catalog", async () => {
    const { env, target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(modals).toHaveLength(1);
    const dropdown = settingNamed("Characteristic").dropdowns[0];
    expect(dropdown.options.has("performance")).toBe(false);
    dropdown.change("security");
    await settingNamed("Add").buttons[0].click();
    await vi.waitFor(() =>
      expect(JSON.parse(env.vault.text("P/quality/characteristics.json")!).items.map((i: { catalogId: string }) => i.catalogId)).toEqual([
        "performance",
        "security",
      ]),
    );
  });

  it("opens on the Attributes tab, without the trade-offs", async () => {
    const { target } = await setup();
    const tabs = [...target.querySelectorAll<HTMLButtonElement>(".ac-tab")];
    expect(tabs.map((t) => t.textContent?.trim())).toEqual(["Attributes", "Trade-offs"]);
    expect(tabs[0].classList.contains("is-active")).toBe(true);
    expect(target.querySelector(".ac-quality-row")).not.toBeNull();
    expect(target.textContent).not.toContain("Performance vs Security");
  });

  it("falls back to the Attributes tab for an unknown tab", async () => {
    const { target } = await setup(undefined, "nonsense");
    expect(target.querySelector(".ac-quality-row")).not.toBeNull();
  });

  it("switches tabs through the route", async () => {
    const { target, onroute } = await setup();
    click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
    expect(onroute).toHaveBeenCalledWith(null, "tradeoffs");
  });

  it("shows relevant tensions on the Trade-offs tab, without the list", async () => {
    const { target } = await setup(undefined, "tradeoffs");
    expect(target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Trade-offs");
    expect(target.textContent).toContain("Performance vs Security");
    expect(target.textContent).toContain("One side is not in this project yet.");
    expect(target.querySelector(".ac-quality-row")).toBeNull();
  });

  it("shows the empty states", async () => {
    const { target } = await setup([]);
    expect(target.textContent).toContain("No characteristics yet");
    const trade = await setup([], "tradeoffs");
    expect(trade.target.textContent).toContain("Add characteristics to see known tensions.");
  });

  it("keeps the tab when opening a characteristic", async () => {
    const { target, onroute } = await setup(undefined, "attributes");
    click(target.querySelector<HTMLButtonElement>(".ac-quality-row")!);
    expect(onroute).toHaveBeenCalledWith("q1", "attributes");
  });

  describe("collapsing trade-offs", () => {
    const KEY = "P::performance::security";
    const card = (target: HTMLElement) => target.querySelector<HTMLDetailsElement>("details.ac-tradeoff")!;
    const toggle = (details: HTMLDetailsElement, open: boolean) => {
      details.open = open;
      details.dispatchEvent(new Event("toggle"));
    };

    it("starts expanded, with only the pair as the summary text", async () => {
      const { target } = await setup(undefined, "tradeoffs");
      expect(card(target).open).toBe(true);
      expect(card(target).querySelector("summary")?.textContent).toBe("Performance vs Security");
    });

    it("remembers a collapsed card in the settings and saves them", async () => {
      const { target, plugin } = await setup(undefined, "tradeoffs");
      toggle(card(target), false);
      expect(plugin.settings.collapsedTradeoffs).toEqual([KEY]);
      expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    });

    it("forgets the card again when it is expanded", async () => {
      const { target, plugin } = await setup(undefined, "tradeoffs", [KEY]);
      toggle(card(target), true);
      expect(plugin.settings.collapsedTradeoffs).toEqual([]);
      expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    });

    it("opens a remembered card collapsed", async () => {
      const { target } = await setup(undefined, "tradeoffs", [KEY]);
      expect(card(target).open).toBe(false);
    });

    it("does not save when the toggle matches what is remembered", async () => {
      const { target, plugin } = await setup(undefined, "tradeoffs");
      toggle(card(target), true);
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });

    it("keeps the fields in the page while collapsed", async () => {
      const { target } = await setup(undefined, "tradeoffs", [KEY]);
      expect(card(target).querySelector("textarea")).not.toBeNull();
    });
  });
});
