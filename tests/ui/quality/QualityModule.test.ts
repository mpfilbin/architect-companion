// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AbstractInputSuggest, inputSuggests, modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { characteristicById } from "../../../src/domain/catalog";
import { newQualityItem } from "../../../src/domain/quality";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import QualityModule from "../../../src/ui/quality/QualityModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { flushSync } from "svelte";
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

  /** Opens the add dialog, with its search box and the dropdown under it. */
  async function openAddDialog(items?: ReturnType<typeof newQualityItem>[]) {
    const env = await setup(items);
    click(env.target.querySelector<HTMLButtonElement>(".ac-add")!);
    const search = settingNamed("Characteristic").searches[0];
    document.body.replaceChildren(search.containerEl); // so it can really take focus
    const toggle = search.containerEl.querySelector<HTMLButtonElement>(".ac-characteristic-toggle")!;
    return {
      ...env,
      search,
      toggle,
      suggest: inputSuggests.at(-1) as InstanceType<typeof AbstractInputSuggest> & { shown(): string[]; choose(text: string): void },
      add: settingNamed("Add").buttons[0],
      description: () => modals.at(-1)!.contentEl.querySelector(".ac-characteristic-description")!,
    };
  }
  const names = (rows: string[]) => rows.map((row) => row.split(" | ")[0]);
  const saved = (env: { vault: { text(path: string): string | undefined } }) =>
    JSON.parse(env.vault.text("P/quality/characteristics.json")!).items.map((i: { catalogId: string }) => i.catalogId);

  it("starts with an empty, focused search box, the list closed and nothing to add", async () => {
    const { search, suggest, toggle, add, description } = await openAddDialog();
    expect(search.getValue()).toBe("");
    expect(search.placeholder).toBe("Type to search");
    expect(add.disabled).toBe(true);
    expect(description().textContent).toBe("");
    expect(description().getAttribute("aria-live")).toBe("polite");
    await vi.waitFor(() => expect(document.activeElement).toBe(search.inputEl));
    expect(suggest.isOpen).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens the whole list from the dropdown button, alphabetically, and closes it from there too", async () => {
    const { search, suggest, toggle } = await openAddDialog();
    expect(search.containerEl.classList.contains("ac-characteristic-search")).toBe(true);
    expect(toggle.type).toBe("button");
    expect(toggle.getAttribute("aria-label")).toBe("Show all characteristics");
    click(toggle);
    const rows = suggest.shown();
    expect(names(rows)).toEqual([...names(rows)].sort((a, b) => a.localeCompare(b)));
    expect(rows[0]).toMatch(/^Abstraction \| /);
    expect(rows).toContain("Security | Cross-cutting");
    expect(names(rows)).not.toContain("Performance");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const press = new MouseEvent("mousedown", { cancelable: true });
    toggle.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true); // or the box would blur and close the list before the click
    click(toggle);
    expect(suggest.isOpen).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("lists everything from the button even when the box already holds a choice", async () => {
    const { search, suggest, toggle } = await openAddDialog();
    search.inputEl.focus();
    search.change("secu");
    suggest.choose("Security");
    click(toggle);
    expect(suggest.shown().length).toBeGreaterThan(30);
    suggest.choose("Extensibility");
    expect(search.getValue()).toBe("Extensibility");
  });

  it("does not open just because the box gains focus", async () => {
    const { search, suggest } = await openAddDialog();
    search.inputEl.focus();
    expect(suggest.isOpen).toBe(false);
    search.change("secu");
    expect(suggest.isOpen).toBe(true);
    search.inputEl.blur();
    search.inputEl.focus();
    expect(suggest.isOpen).toBe(false);
    search.change("secur");
    expect(suggest.isOpen).toBe(true);
  });

  it("filters the dropdown as you type, and says when nothing matches", async () => {
    const { search, suggest, add, description } = await openAddDialog();
    search.change("secu");
    expect(names(suggest.shown())[0]).toBe("Security");
    expect(suggest.shown().every((row) => row.toLowerCase().includes("secu"))).toBe(true);
    expect(add.disabled).toBe(true); // a partial name chooses nothing
    search.change("zzz");
    expect(suggest.shown()).toEqual([]);
    expect(description().textContent).toBe('No characteristic matches "zzz".');
    search.change("secu");
    expect(description().textContent).toBe("");
  });

  it("picks from the dropdown: fills the box, describes the choice, and moves on to Add", async () => {
    const { env, search, suggest, add, description } = await openAddDialog();
    const addFocus = vi.spyOn(add.buttonEl, "focus");
    search.change("exten");
    suggest.choose("Extensibility");
    const extensibility = characteristicById("extensibility")!;
    expect(search.getValue()).toBe("Extensibility");
    expect(suggest.isOpen).toBe(false);
    expect(description().textContent).toBe(`${extensibility.category}. ${extensibility.definition}`);
    expect(add.disabled).toBe(false);
    expect(addFocus).toHaveBeenCalled();
    await add.click();
    await vi.waitFor(() => expect(saved(env)).toEqual(["performance", "extensibility"]));
    expect(modals.at(-1)!.isOpen).toBe(false);
  });

  it("accepts a full name typed in any case, and drops the choice when the text changes", async () => {
    const { env, search, add, description } = await openAddDialog();
    search.change("  security ");
    expect(add.disabled).toBe(false);
    expect(description().textContent).toContain(characteristicById("security")!.definition);
    search.change("securit");
    expect(add.disabled).toBe(true);
    expect(description().textContent).toBe("");
    search.change("Security");
    await add.click();
    await vi.waitFor(() => expect(saved(env)).toEqual(["performance", "security"]));
  });

  it("cannot add a characteristic the project already has", async () => {
    const { search, suggest, add } = await openAddDialog();
    search.change("Performance");
    expect(names(suggest.shown())).not.toContain("Performance");
    expect(add.disabled).toBe(true);
    await add.click();
    expect(modals.at(-1)!.isOpen).toBe(true);
  });

  it("empties the box and leaves the list closed after the clear button", async () => {
    const { search, suggest, add, description } = await openAddDialog();
    search.change("secu");
    suggest.choose("Security");
    search.clearButtonEl.click();
    expect(search.getValue()).toBe("");
    expect(add.disabled).toBe(true);
    expect(description().textContent).toBe("");
    expect(suggest.isOpen).toBe(false);
    search.change("secu");
    search.clearButtonEl.click(); // with the list open
    expect(suggest.isOpen).toBe(false);
  });

  it("keeps the list closed, and the box and button in step, once the clear button has finished", async () => {
    const { search, suggest, add } = await openAddDialog();
    search.change("secu");
    suggest.choose("Security");
    expect((search.inputEl as HTMLInputElement).classList.contains("ac-invalid")).toBe(false);
    search.clearButtonEl.click();
    await new Promise((resolve) => window.setTimeout(resolve, 5));
    expect(suggest.isOpen).toBe(false);
    expect(add.disabled).toBe(true);
    expect((search.inputEl as HTMLInputElement).classList.contains("ac-invalid")).toBe(true);
  });

  it("closes the dropdown with the dialog", async () => {
    const { search, suggest } = await openAddDialog();
    search.change("secu");
    modals.at(-1)!.close();
    expect(suggest.isOpen).toBe(false);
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

  describe("ranking", () => {
    const three = () => ["performance", "security", "cost"].map((id, i) => newQualityItem(id, `q${i}`));
    const rows = (target: HTMLElement) => [...target.querySelectorAll<HTMLLIElement>("li.ac-quality-item")];
    const order = (target: HTMLElement) => rows(target).map((row) => row.querySelector(".ac-quality-name")?.textContent);
    const saved = (env: Awaited<ReturnType<typeof setup>>["env"]) =>
      JSON.parse(env.vault.text("P/quality/characteristics.json")!).items.map((i: { id: string }) => i.id);
    /** jsdom has no layout, so give each row a 40px box stacked from the top. */
    const layout = (target: HTMLElement) =>
      rows(target).forEach((row, i) => {
        row.getBoundingClientRect = () => ({ top: i * 40, height: 40 }) as DOMRect;
      });
    const fire = (el: Element, type: string, clientY = 0) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY });
      el.dispatchEvent(event);
      flushSync();
      return event;
    };
    const key = (el: Element, init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
      el.dispatchEvent(event);
      flushSync();
      return event;
    };

    it("numbers the rows from 1, to the left of the name", async () => {
      const { target } = await setup(three());
      const row = rows(target)[1].querySelector(".ac-quality-row")!;
      expect([...row.children].slice(0, 2).map((el) => el.className.split(" ").pop())).toEqual(["ac-quality-rank", "ac-quality-name"]);
      expect(rows(target).map((r) => r.querySelector(".ac-quality-rank")?.textContent)).toEqual(["1", "2", "3"]);
    });

    it("gives every row a draggable box and a labelled handle", async () => {
      const { target } = await setup(three());
      expect(rows(target).every((row) => row.draggable)).toBe(true);
      expect(rows(target)[1].querySelector(".ac-drag-handle")?.getAttribute("aria-label")).toBe("Reorder Security, rank 2 of 3");
    });

    it("drops a row below another, and saves the new order", async () => {
      const { env, target } = await setup(three());
      layout(target);
      fire(rows(target)[0], "dragstart");
      fire(rows(target)[2], "dragover", 110);
      expect(rows(target)[2].classList.contains("ac-drop-end")).toBe(true);
      fire(rows(target)[2], "drop", 110);
      await vi.waitFor(() => expect(saved(env)).toEqual(["q1", "q2", "q0"]));
      await vi.waitFor(() => expect(order(target)).toEqual(["Security", "Cost", "Performance"]));
      expect(target.querySelector(".ac-drop-end, .ac-drop-before, .is-dragging")).toBeNull();
    });

    it("drops a row above another when the pointer is in its upper half", async () => {
      const { env, target } = await setup(three());
      layout(target);
      fire(rows(target)[2], "dragstart");
      fire(rows(target)[0], "dragover", 5);
      expect(rows(target)[0].classList.contains("ac-drop-before")).toBe(true);
      expect(rows(target)[2].classList.contains("is-dragging")).toBe(true);
      fire(rows(target)[0], "drop", 5);
      await vi.waitFor(() => expect(saved(env)).toEqual(["q2", "q0", "q1"]));
    });

    it("shows no drop line and saves nothing when the row would stay where it is", async () => {
      const { env, target } = await setup(three());
      layout(target);
      const before = env.vault.text("P/quality/characteristics.json");
      fire(rows(target)[1], "dragstart");
      fire(rows(target)[1], "dragover", 50);
      fire(rows(target)[2], "dragover", 85);
      expect(target.querySelector(".ac-drop-before, .ac-drop-end")).toBeNull();
      fire(rows(target)[2], "drop", 85);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(env.vault.text("P/quality/characteristics.json")).toBe(before);
    });

    it("clears the drag state when the drag ends without a drop", async () => {
      const { target } = await setup(three());
      layout(target);
      fire(rows(target)[0], "dragstart");
      fire(rows(target)[2], "dragover", 110);
      fire(rows(target)[0], "dragend");
      expect(target.querySelector(".ac-drop-before, .ac-drop-end, .is-dragging")).toBeNull();
    });

    it("ignores drags that did not start on a row", async () => {
      const { target } = await setup(three());
      layout(target);
      expect(fire(rows(target)[1], "dragover", 50).defaultPrevented).toBe(false);
      expect(fire(rows(target)[1], "drop", 50).defaultPrevented).toBe(false);
    });

    it("moves a row with Alt+Down, keeps the focus on its handle and announces the new rank", async () => {
      const { env, target } = await setup(three());
      const handle = rows(target)[0].querySelector<HTMLButtonElement>(".ac-drag-handle")!;
      handle.focus();
      expect(key(handle, { key: "ArrowDown", altKey: true }).defaultPrevented).toBe(true);
      await vi.waitFor(() => expect(saved(env)).toEqual(["q1", "q0", "q2"]));
      await vi.waitFor(() => expect(target.querySelector("[aria-live=polite]:not(.ac-characteristic-description)")?.textContent).toBe("Performance moved to rank 2 of 3"));
      await vi.waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Reorder Performance, rank 2 of 3"));
    });

    it("moves a row up with Alt+Up", async () => {
      const { env, target } = await setup(three());
      key(rows(target)[2].querySelector(".ac-drag-handle")!, { key: "ArrowUp", altKey: true });
      await vi.waitFor(() => expect(saved(env)).toEqual(["q0", "q2", "q1"]));
    });

    it("leaves plain arrows alone, and does nothing past either end", async () => {
      const { env, target } = await setup(three());
      const before = env.vault.text("P/quality/characteristics.json");
      expect(key(rows(target)[0].querySelector(".ac-drag-handle")!, { key: "ArrowDown" }).defaultPrevented).toBe(false);
      key(rows(target)[0].querySelector(".ac-drag-handle")!, { key: "ArrowUp", altKey: true });
      key(rows(target)[2].querySelector(".ac-drag-handle")!, { key: "ArrowDown", altKey: true });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(env.vault.text("P/quality/characteristics.json")).toBe(before);
    });
  });
});
