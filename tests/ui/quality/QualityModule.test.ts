// @vitest-environment jsdom
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { characteristicById } from "../../../src/domain/catalog";
import { newQualityItem } from "../../../src/domain/quality";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import QualityModule from "../../../src/ui/quality/QualityModule.svelte";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { flushSync } from "svelte";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/quality/characteristics.json";

async function setup(items = [newQualityItem("performance", "q1")], tab: string | null = null, collapsedTradeoffs: string[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ items, tradeoffs: [] }, null, 2)}\n`);
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await project.reload();
  const onroute = vi.fn();
  const plugin = { settings: { collapsedTradeoffs }, saveSettings: vi.fn(async () => {}) };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn() };
  const target = render(QualityModule, { host, project, item: null, tab, onroute, onopenadr: vi.fn() }, uiPortsContext({ notifier, dialogs, settings: plugin as never }));
  return { env, target, onroute, plugin, notifier, dialogs };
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
  const add = async (answer: string | null) => {
    const world = await setup();
    world.dialogs.characteristicAnswer = answer;
    click(world.target.querySelector<HTMLButtonElement>(".ac-add")!);
    await vi.waitFor(() => expect(world.dialogs.characteristicRequests).toHaveLength(1));
    return world;
  };

  it("offers the characteristics the project does not have", async () => {
    expect((await add(null)).dialogs.characteristicRequests[0].map((def) => def.id)).not.toContain("performance");
  });

  it("saves the one the user picks", async () => {
    const { env } = await add("security");
    await vi.waitFor(() => expect(savedItems(env).map((item) => item.catalogId)).toEqual(["performance", "security"]));
  });

  it("saves nothing when the box is dismissed", async () => {
    const { env } = await add(null);
    await settle();
    expect(savedItems(env).map((item) => item.catalogId)).toEqual(["performance"]);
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
