// @vitest-environment jsdom
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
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

const FILE = "P/quality/characteristics.json";

async function setup(items = [newQualityItem("performance", "q1")], tab: string | null = null, collapsedTradeoffs: string[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ items, tradeoffs: [] }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const onroute = vi.fn();
  const plugin = { settings: { collapsedTradeoffs }, saveSettings: vi.fn(async () => {}) };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn() };
  const target = render(QualityModule, { host, project, item: null, tab, onroute, onopenadr: vi.fn() });
  return { env, target, onroute, plugin };
}
type World = Awaited<ReturnType<typeof setup>>;

const savedItems = (env: World["env"]): { id: string; catalogId: string }[] => JSON.parse(env.vault.text(FILE)!).items;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("The quality module's list", () => {
  const row = async (items?: ReturnType<typeof newQualityItem>[]) => (await setup(items)).target.querySelector(".ac-quality-row")!;

  it("is titled Quality attributes", async () => {
    expect((await setup()).target.querySelector("h2")?.textContent).toBe("Quality attributes");
  });

  it("advises choosing up to three drivers", async () => {
    expect((await setup()).target.textContent).toContain("Choose up to three drivers");
  });

  it("names each characteristic", async () => {
    expect((await row()).querySelector(".ac-quality-name")?.textContent).toBe("Performance");
  });

  it("shows its category", async () => {
    expect((await row()).querySelector(".ac-quality-category")?.textContent).toBe("Operational");
  });

  it("shows its priority", async () => {
    expect((await row()).querySelector(".ac-quality-priority")?.textContent).toBe("medium");
  });

  it("shows no Driving badge unless it drives", async () => {
    expect((await row()).querySelector(".ac-quality-driving .ac-badge")).toBeNull();
  });

  it("opens the editor from a row", async () => {
    const { target, onroute } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-quality-row")!);
    expect(onroute).toHaveBeenCalledWith("q1", null);
  });

  describe("when a characteristic drives and has a measure", () => {
    const driving = () => {
      const item = { ...newQualityItem("performance", "q1"), driving: true };
      item.scenario = { ...item.scenario, measure: "p95 under 100ms" };
      return row([item]);
    };

    it("shows the measure", async () => {
      expect((await driving()).querySelector(".ac-quality-measure")?.textContent).toBe("p95 under 100ms");
    });

    it("shows the Driving badge beside the category and priority", async () => {
      expect((await driving()).querySelector(".ac-quality-badges .ac-quality-driving .ac-badge-blue")?.textContent).toBe("Driving");
    });
  });

  describe("when more than three characteristics are driving", () => {
    const four = () => setup(["performance", "security", "cost", "privacy"].map((id, i) => ({ ...newQualityItem(id, `q${i}`), driving: true })));

    it("counts them", async () => {
      expect((await four()).target.textContent).toContain("4 driving");
    });

    it("warns that an architecture can only optimize a few", async () => {
      expect((await four()).target.textContent).toContain("4 characteristics are marked driving. An architecture can only optimize a few. Keep the top three.");
    });
  });
});

describe("Adding a characteristic", () => {
  /** Opens the add dialog, with its search box and the dropdown under it. */
  async function opened(items?: ReturnType<typeof newQualityItem>[]) {
    const env = await setup(items);
    click(env.target.querySelector<HTMLButtonElement>(".ac-add")!);
    const search = settingNamed("Characteristic").searches[0];
    document.body.replaceChildren(search.containerEl); // so it can really take focus
    onTestFinished(() => document.body.replaceChildren());
    const toggle = search.containerEl.querySelector<HTMLButtonElement>(".ac-characteristic-toggle")!;
    return {
      ...env,
      search,
      toggle,
      suggest: inputSuggests.at(-1) as InstanceType<typeof AbstractInputSuggest> & { shown(): string[]; choose(text: string): void },
      add: settingNamed("Add").buttons[0],
      description: () => modals.at(-1)!.contentEl.querySelector(".ac-characteristic-description")!,
      invalid: () => (search.inputEl as HTMLInputElement).classList.contains("ac-invalid"),
    };
  }
  const names = (rows: string[]) => rows.map((row) => row.split(" | ")[0]);
  const savedCatalogIds = (env: World["env"]) => savedItems(env).map((i) => i.catalogId);

  describe("when the dialog opens", () => {
    it("has an empty search box", async () => {
      expect((await opened()).search.getValue()).toBe("");
    });

    it("invites typing", async () => {
      expect((await opened()).search.placeholder).toBe("Type to search");
    });

    it("focuses the search box", async () => {
      const { search } = await opened();
      await vi.waitFor(() => expect(document.activeElement).toBe(search.inputEl));
    });

    it("has nothing to add yet", async () => {
      expect((await opened()).add.disabled).toBe(true);
    });

    it("describes nothing yet", async () => {
      expect((await opened()).description().textContent).toBe("");
    });

    it("announces the description politely", async () => {
      expect((await opened()).description().getAttribute("aria-live")).toBe("polite");
    });

    it("keeps the list closed", async () => {
      expect((await opened()).suggest.isOpen).toBe(false);
    });

    it("says the dropdown button is collapsed", async () => {
      expect((await opened()).toggle.getAttribute("aria-expanded")).toBe("false");
    });

    it("styles the search box as a characteristic search", async () => {
      expect((await opened()).search.containerEl.classList.contains("ac-characteristic-search")).toBe(true);
    });

    it("makes the dropdown a plain button", async () => {
      expect((await opened()).toggle.type).toBe("button");
    });

    it("labels the dropdown button", async () => {
      expect((await opened()).toggle.getAttribute("aria-label")).toBe("Show all characteristics");
    });
  });

  describe("when the dropdown button is pressed", () => {
    const listed = async () => {
      const world = await opened();
      click(world.toggle);
      return { ...world, rows: world.suggest.shown() };
    };

    it("lists every characteristic alphabetically", async () => {
      const { rows } = await listed();
      expect(names(rows)).toEqual([...names(rows)].sort((a, b) => a.localeCompare(b)));
    });

    it("starts with Abstraction", async () => {
      expect((await listed()).rows[0]).toMatch(/^Abstraction \| /);
    });

    it("shows each category beside the name", async () => {
      expect((await listed()).rows).toContain("Security | Cross-cutting");
    });

    it("leaves out what the project already has", async () => {
      expect(names((await listed()).rows)).not.toContain("Performance");
    });

    it("says the button is expanded", async () => {
      expect((await listed()).toggle.getAttribute("aria-expanded")).toBe("true");
    });

    it("keeps the box focused, or it would blur and close the list before the click", async () => {
      const { toggle } = await listed();
      const press = new MouseEvent("mousedown", { cancelable: true });
      toggle.dispatchEvent(press);
      expect(press.defaultPrevented).toBe(true);
    });

    describe("and pressed again", () => {
      it("closes the list", async () => {
        const { toggle, suggest } = await listed();
        click(toggle);
        expect(suggest.isOpen).toBe(false);
      });

      it("says the button is collapsed", async () => {
        const { toggle } = await listed();
        click(toggle);
        expect(toggle.getAttribute("aria-expanded")).toBe("false");
      });
    });

    describe("while the box already holds a choice", () => {
      const holding = async () => {
        const world = await opened();
        world.search.inputEl.focus();
        world.search.change("secu");
        world.suggest.choose("Security");
        click(world.toggle);
        return world;
      };

      it("still lists everything", async () => {
        expect((await holding()).suggest.shown().length).toBeGreaterThan(30);
      });

      it("lets another be chosen", async () => {
        const { suggest, search } = await holding();
        suggest.choose("Extensibility");
        expect(search.getValue()).toBe("Extensibility");
      });
    });
  });

  describe("when the box gains focus", () => {
    it("does not open the list", async () => {
      const { search, suggest } = await opened();
      search.inputEl.focus();
      expect(suggest.isOpen).toBe(false);
    });

    it("opens the list once text is typed", async () => {
      const { search, suggest } = await opened();
      search.inputEl.focus();
      search.change("secu");
      expect(suggest.isOpen).toBe(true);
    });

    it("does not reopen the list when focus returns", async () => {
      const { search, suggest } = await opened();
      search.inputEl.focus();
      search.change("secu");
      search.inputEl.blur();
      search.inputEl.focus();
      expect(suggest.isOpen).toBe(false);
    });

    it("opens the list again when typing resumes", async () => {
      const { search, suggest } = await opened();
      search.inputEl.focus();
      search.change("secu");
      search.inputEl.blur();
      search.inputEl.focus();
      search.change("secur");
      expect(suggest.isOpen).toBe(true);
    });
  });

  describe("when text is typed", () => {
    it("puts the best match first", async () => {
      const { search, suggest } = await opened();
      search.change("secu");
      expect(names(suggest.shown())[0]).toBe("Security");
    });

    it("lists only what matches", async () => {
      const { search, suggest } = await opened();
      search.change("secu");
      expect(suggest.shown().every((row) => row.toLowerCase().includes("secu"))).toBe(true);
    });

    it("chooses nothing from a partial name", async () => {
      const { search, add } = await opened();
      search.change("secu");
      expect(add.disabled).toBe(true);
    });

    describe("and nothing matches", () => {
      const nothing = async () => {
        const world = await opened();
        world.search.change("zzz");
        return world;
      };

      it("lists nothing", async () => {
        expect((await nothing()).suggest.shown()).toEqual([]);
      });

      it("says so", async () => {
        expect((await nothing()).description().textContent).toBe('No characteristic matches "zzz".');
      });

      it("stops saying so once something matches again", async () => {
        const { search, description } = await nothing();
        search.change("secu");
        expect(description().textContent).toBe("");
      });
    });
  });

  describe("when a characteristic is picked from the dropdown", () => {
    const picked = async () => {
      const world = await opened();
      const addFocus = vi.spyOn(world.add.buttonEl, "focus");
      world.search.change("exten");
      world.suggest.choose("Extensibility");
      return { ...world, addFocus };
    };

    it("fills the box", async () => {
      expect((await picked()).search.getValue()).toBe("Extensibility");
    });

    it("closes the list", async () => {
      expect((await picked()).suggest.isOpen).toBe(false);
    });

    it("describes the choice", async () => {
      const extensibility = characteristicById("extensibility")!;
      expect((await picked()).description().textContent).toBe(`${extensibility.category}. ${extensibility.definition}`);
    });

    it("enables Add", async () => {
      expect((await picked()).add.disabled).toBe(false);
    });

    it("moves the focus on to Add", async () => {
      expect((await picked()).addFocus).toHaveBeenCalled();
    });

    describe("and added", () => {
      const added = async () => {
        const world = await picked();
        await world.add.click();
        await vi.waitFor(() => expect(savedCatalogIds(world.env)).toHaveLength(2));
        return world;
      };

      it("saves it after the existing ones", async () => {
        expect(savedCatalogIds((await added()).env)).toEqual(["performance", "extensibility"]);
      });

      it("closes the dialog", async () => {
        await added();
        expect(modals.at(-1)!.isOpen).toBe(false);
      });
    });
  });

  describe("when a full name is typed", () => {
    it("accepts it in any case, ignoring spaces around it", async () => {
      const { search, add } = await opened();
      search.change("  security ");
      expect(add.disabled).toBe(false);
    });

    it("describes it", async () => {
      const { search, description } = await opened();
      search.change("  security ");
      expect(description().textContent).toContain(characteristicById("security")!.definition);
    });

    describe("and then the text changes", () => {
      const edited = async () => {
        const world = await opened();
        world.search.change("  security ");
        world.search.change("securit");
        return world;
      };

      it("drops the choice", async () => {
        expect((await edited()).add.disabled).toBe(true);
      });

      it("drops the description", async () => {
        expect((await edited()).description().textContent).toBe("");
      });
    });

    it("adds it", async () => {
      const { env, search, add } = await opened();
      search.change("Security");
      await add.click();
      await vi.waitFor(() => expect(savedCatalogIds(env)).toEqual(["performance", "security"]));
    });
  });

  describe("when the project already has the characteristic", () => {
    const duplicate = async () => {
      const world = await opened();
      world.search.change("Performance");
      return world;
    };

    it("does not offer it", async () => {
      const { suggest } = await duplicate();
      expect(names(suggest.shown())).not.toContain("Performance");
    });

    it("cannot add it", async () => {
      expect((await duplicate()).add.disabled).toBe(true);
    });

    it("keeps the dialog open when Add is pressed", async () => {
      const { add } = await duplicate();
      await add.click();
      expect(modals.at(-1)!.isOpen).toBe(true);
    });
  });

  describe("when the clear button is pressed", () => {
    const cleared = async () => {
      const world = await opened();
      world.search.change("secu");
      world.suggest.choose("Security");
      world.search.clearButtonEl.click();
      return world;
    };

    it("empties the box", async () => {
      expect((await cleared()).search.getValue()).toBe("");
    });

    it("leaves nothing to add", async () => {
      expect((await cleared()).add.disabled).toBe(true);
    });

    it("drops the description", async () => {
      expect((await cleared()).description().textContent).toBe("");
    });

    it("leaves the list closed", async () => {
      expect((await cleared()).suggest.isOpen).toBe(false);
    });

    it("closes the list when it was open", async () => {
      const { search, suggest } = await cleared();
      search.change("secu");
      search.clearButtonEl.click();
      expect(suggest.isOpen).toBe(false);
    });

    describe("once it has finished", () => {
      const finished = async () => {
        const world = await cleared();
        await new Promise((resolve) => window.setTimeout(resolve, 5));
        return world;
      };

      it("keeps the list closed", async () => {
        expect((await finished()).suggest.isOpen).toBe(false);
      });

      it("keeps Add disabled", async () => {
        expect((await finished()).add.disabled).toBe(true);
      });

      it("marks the empty box invalid", async () => {
        expect((await finished()).invalid()).toBe(true);
      });
    });

    it("does not mark a held choice invalid", async () => {
      const { search, suggest, invalid } = await opened();
      search.change("secu");
      suggest.choose("Security");
      expect(invalid()).toBe(false);
    });
  });

  describe("when the dialog closes", () => {
    it("closes the dropdown with it", async () => {
      const { search, suggest } = await opened();
      search.change("secu");
      modals.at(-1)!.close();
      expect(suggest.isOpen).toBe(false);
    });
  });
});

describe("The quality module's tabs", () => {
  const tabs = (target: HTMLElement) => [...target.querySelectorAll<HTMLButtonElement>(".ac-tab")];

  describe("by default", () => {
    it("has an Attributes tab and a Trade-offs tab", async () => {
      expect(tabs((await setup()).target).map((t) => t.textContent?.trim())).toEqual(["Attributes", "Trade-offs"]);
    });

    it("opens on Attributes", async () => {
      expect(tabs((await setup()).target)[0].classList.contains("is-active")).toBe(true);
    });

    it("lists the characteristics", async () => {
      expect((await setup()).target.querySelector(".ac-quality-row")).not.toBeNull();
    });

    it("leaves out the trade-offs", async () => {
      expect((await setup()).target.textContent).not.toContain("Performance vs Security");
    });

    it("switches tabs through the route", async () => {
      const { target, onroute } = await setup();
      click(tabs(target)[1]);
      expect(onroute).toHaveBeenCalledWith(null, "tradeoffs");
    });

    it("keeps the tab when opening a characteristic", async () => {
      const { target, onroute } = await setup(undefined, "attributes");
      click(target.querySelector<HTMLButtonElement>(".ac-quality-row")!);
      expect(onroute).toHaveBeenCalledWith("q1", "attributes");
    });
  });

  describe("when the tab is not one it knows", () => {
    it("falls back to Attributes", async () => {
      expect((await setup(undefined, "nonsense")).target.querySelector(".ac-quality-row")).not.toBeNull();
    });
  });

  describe("on the Trade-offs tab", () => {
    const tradeoffs = () => setup(undefined, "tradeoffs");

    it("is the active tab", async () => {
      expect((await tradeoffs()).target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Trade-offs");
    });

    it("shows the relevant tensions", async () => {
      expect((await tradeoffs()).target.textContent).toContain("Performance vs Security");
    });

    it("says when one side is not in the project yet", async () => {
      expect((await tradeoffs()).target.textContent).toContain("One side is not in this project yet.");
    });

    it("leaves out the list", async () => {
      expect((await tradeoffs()).target.querySelector(".ac-quality-row")).toBeNull();
    });
  });

  describe("when there are no characteristics", () => {
    it("says so on Attributes", async () => {
      expect((await setup([])).target.textContent).toContain("No characteristics yet");
    });

    it("asks for some on Trade-offs", async () => {
      expect((await setup([], "tradeoffs")).target.textContent).toContain("Add characteristics to see known tensions.");
    });
  });
});

describe("Collapsing trade-offs", () => {
  const KEY = "P::performance::security";
  const card = (target: HTMLElement) => target.querySelector<HTMLDetailsElement>("details.ac-tradeoff")!;
  const toggle = (details: HTMLDetailsElement, open: boolean) => {
    details.open = open;
    details.dispatchEvent(new Event("toggle"));
  };

  describe("by default", () => {
    it("starts expanded", async () => {
      expect(card((await setup(undefined, "tradeoffs")).target).open).toBe(true);
    });

    it("has only the pair as the summary text", async () => {
      expect(card((await setup(undefined, "tradeoffs")).target).querySelector("summary")?.textContent).toBe("Performance vs Security");
    });

    it("does not save when the toggle matches what is remembered", async () => {
      const { target, plugin } = await setup(undefined, "tradeoffs");
      toggle(card(target), true);
      expect(plugin.saveSettings).not.toHaveBeenCalled();
    });
  });

  describe("when a card is collapsed", () => {
    const collapsed = async () => {
      const world = await setup(undefined, "tradeoffs");
      toggle(card(world.target), false);
      return world;
    };

    it("remembers it in the settings", async () => {
      expect((await collapsed()).plugin.settings.collapsedTradeoffs).toEqual([KEY]);
    });

    it("saves the settings once", async () => {
      expect((await collapsed()).plugin.saveSettings).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a remembered card is expanded", () => {
    const expanded = async () => {
      const world = await setup(undefined, "tradeoffs", [KEY]);
      toggle(card(world.target), true);
      return world;
    };

    it("forgets it", async () => {
      expect((await expanded()).plugin.settings.collapsedTradeoffs).toEqual([]);
    });

    it("saves the settings once", async () => {
      expect((await expanded()).plugin.saveSettings).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a card is remembered as collapsed", () => {
    it("opens it collapsed", async () => {
      expect(card((await setup(undefined, "tradeoffs", [KEY])).target).open).toBe(false);
    });

    it("keeps the fields in the page", async () => {
      expect(card((await setup(undefined, "tradeoffs", [KEY])).target).querySelector("textarea")).not.toBeNull();
    });
  });
});

describe("Ranking characteristics", () => {
  const three = () => ["performance", "security", "cost"].map((id, i) => newQualityItem(id, `q${i}`));
  const rows = (target: HTMLElement) => [...target.querySelectorAll<HTMLLIElement>("li.ac-quality-item")];
  const order = (target: HTMLElement) => rows(target).map((row) => row.querySelector(".ac-quality-name")?.textContent);
  const savedIds = (env: World["env"]) => savedItems(env).map((i) => i.id);
  const handleOf = (target: HTMLElement, index: number) => rows(target)[index].querySelector<HTMLButtonElement>(".ac-drag-handle")!;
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
  /** Three ranked rows; jsdom has no layout, so each row gets a 40px box stacked from the top. */
  async function ranked() {
    const world = await setup(three());
    rows(world.target).forEach((row, i) => {
      row.getBoundingClientRect = () => ({ top: i * 40, height: 40 }) as DOMRect;
    });
    return world;
  }

  describe("the rows", () => {
    it("are numbered from 1", async () => {
      const { target } = await setup(three());
      expect(rows(target).map((r) => r.querySelector(".ac-quality-rank")?.textContent)).toEqual(["1", "2", "3"]);
    });

    it("put the number to the left of the name", async () => {
      const { target } = await setup(three());
      const row = rows(target)[1].querySelector(".ac-quality-row")!;
      expect([...row.children].slice(0, 2).map((el) => el.className.split(" ").pop())).toEqual(["ac-quality-rank", "ac-quality-name"]);
    });

    it("are all draggable", async () => {
      const { target } = await setup(three());
      expect(rows(target).every((row) => row.draggable)).toBe(true);
    });

    it("each have a handle labelled with the name and rank", async () => {
      const { target } = await setup(three());
      expect(handleOf(target, 1).getAttribute("aria-label")).toBe("Reorder Security, rank 2 of 3");
    });
  });

  describe("when a row is dragged below another", () => {
    const hovering = async () => {
      const world = await ranked();
      fire(rows(world.target)[0], "dragstart");
      fire(rows(world.target)[2], "dragover", 110);
      return world;
    };

    it("shows the drop line at the end", async () => {
      expect(rows((await hovering()).target)[2].classList.contains("ac-drop-end")).toBe(true);
    });

    describe("and dropped", () => {
      const dropped = async () => {
        const world = await hovering();
        fire(rows(world.target)[2], "drop", 110);
        await vi.waitFor(() => expect(savedIds(world.env)).not.toEqual(["q0", "q1", "q2"]));
        return world;
      };

      it("saves the new order", async () => {
        expect(savedIds((await dropped()).env)).toEqual(["q1", "q2", "q0"]);
      });

      it("shows the new order", async () => {
        const { target } = await dropped();
        await vi.waitFor(() => expect(order(target)).toEqual(["Security", "Cost", "Performance"]));
      });

      it("clears the drag marks", async () => {
        const { target } = await dropped();
        await vi.waitFor(() => expect(order(target)[0]).toBe("Security"));
        expect(target.querySelector(".ac-drop-end, .ac-drop-before, .is-dragging")).toBeNull();
      });
    });
  });

  describe("when a row is dragged above another, in its upper half", () => {
    const hovering = async () => {
      const world = await ranked();
      fire(rows(world.target)[2], "dragstart");
      fire(rows(world.target)[0], "dragover", 5);
      return world;
    };

    it("shows the drop line before it", async () => {
      expect(rows((await hovering()).target)[0].classList.contains("ac-drop-before")).toBe(true);
    });

    it("marks the dragged row", async () => {
      expect(rows((await hovering()).target)[2].classList.contains("is-dragging")).toBe(true);
    });

    it("saves the new order when dropped", async () => {
      const { env, target } = await hovering();
      fire(rows(target)[0], "drop", 5);
      await vi.waitFor(() => expect(savedIds(env)).toEqual(["q2", "q0", "q1"]));
    });
  });

  describe("when a row would stay where it is", () => {
    const hovering = async () => {
      const world = await ranked();
      const before = world.env.vault.text(FILE);
      fire(rows(world.target)[1], "dragstart");
      fire(rows(world.target)[1], "dragover", 50);
      fire(rows(world.target)[2], "dragover", 85);
      return { ...world, before };
    };

    it("shows no drop line", async () => {
      expect((await hovering()).target.querySelector(".ac-drop-before, .ac-drop-end")).toBeNull();
    });

    it("saves nothing when dropped", async () => {
      const { env, target, before } = await hovering();
      fire(rows(target)[2], "drop", 85);
      await settle();
      expect(env.vault.text(FILE)).toBe(before);
    });
  });

  describe("when the drag ends without a drop", () => {
    it("clears the drag state", async () => {
      const { target } = await ranked();
      fire(rows(target)[0], "dragstart");
      fire(rows(target)[2], "dragover", 110);
      fire(rows(target)[0], "dragend");
      expect(target.querySelector(".ac-drop-before, .ac-drop-end, .is-dragging")).toBeNull();
    });
  });

  describe("when a drag did not start on a row", () => {
    it("lets the drag over pass", async () => {
      const { target } = await ranked();
      expect(fire(rows(target)[1], "dragover", 50).defaultPrevented).toBe(false);
    });

    it("lets the drop pass", async () => {
      const { target } = await ranked();
      expect(fire(rows(target)[1], "drop", 50).defaultPrevented).toBe(false);
    });
  });

  describe("when a row is moved down with Alt+Down", () => {
    const moved = async () => {
      const world = await setup(three());
      const handle = handleOf(world.target, 0);
      handle.focus();
      const event = key(handle, { key: "ArrowDown", altKey: true });
      await vi.waitFor(() => expect(savedIds(world.env)).not.toEqual(["q0", "q1", "q2"]));
      return { ...world, event };
    };

    it("takes over the key", async () => {
      expect((await moved()).event.defaultPrevented).toBe(true);
    });

    it("saves the new order", async () => {
      expect(savedIds((await moved()).env)).toEqual(["q1", "q0", "q2"]);
    });

    it("announces the new rank", async () => {
      const { target } = await moved();
      await vi.waitFor(() => expect(target.querySelector("[aria-live=polite]:not(.ac-characteristic-description)")?.textContent).toBe("Performance moved to rank 2 of 3"));
    });

    it("keeps the focus on its handle", async () => {
      await moved();
      await vi.waitFor(() => expect(document.activeElement?.getAttribute("aria-label")).toBe("Reorder Performance, rank 2 of 3"));
    });
  });

  describe("when a row is moved up with Alt+Up", () => {
    it("saves the new order", async () => {
      const { env, target } = await setup(three());
      key(handleOf(target, 2), { key: "ArrowUp", altKey: true });
      await vi.waitFor(() => expect(savedIds(env)).toEqual(["q0", "q2", "q1"]));
    });
  });

  describe("when the arrow keys would do nothing", () => {
    it("leaves plain arrows alone", async () => {
      const { target } = await setup(three());
      expect(key(handleOf(target, 0), { key: "ArrowDown" }).defaultPrevented).toBe(false);
    });

    it("saves nothing when the first row is moved up", async () => {
      const { env, target } = await setup(three());
      const before = env.vault.text(FILE);
      key(handleOf(target, 0), { key: "ArrowUp", altKey: true });
      await settle();
      expect(env.vault.text(FILE)).toBe(before);
    });

    it("saves nothing when the last row is moved down", async () => {
      const { env, target } = await setup(three());
      const before = env.vault.text(FILE);
      key(handleOf(target, 2), { key: "ArrowDown", altKey: true });
      await settle();
      expect(env.vault.text(FILE)).toBe(before);
    });
  });
});
