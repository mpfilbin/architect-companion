// @vitest-environment jsdom
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { AbstractInputSuggest, inputSuggests, modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { characteristicById } from "../../../src/domain/catalog";
import { newQualityItem } from "../../../src/domain/quality";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import QualityModule from "../../../src/ui/quality/QualityModule.svelte";
import { ObsidianDialogs } from "../../../src/infrastructure/obsidian/ObsidianDialogs";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { flushSync } from "svelte";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/quality/characteristics.json";

async function setup(items = [newQualityItem("performance", "q1")], tab: string | null = null, collapsedTradeoffs: string[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ items, tradeoffs: [] }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), new RecordingNotifier());
  await project.reload();
  const onroute = vi.fn();
  const plugin = { settings: { collapsedTradeoffs }, saveSettings: vi.fn(async () => {}) };
  const host = { app: env.app, plugin, setProject: vi.fn(), persist: vi.fn() };
  const target = render(QualityModule, { host, project, item: null, tab, onroute, onopenadr: vi.fn() }, uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new ObsidianDialogs(env.app), settings: plugin as never }));
  return { env, target, onroute, plugin };
}
type World = Awaited<ReturnType<typeof setup>>;

const savedItems = (env: World["env"]): { id: string; catalogId: string }[] => JSON.parse(env.vault.text(FILE)!).items;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));


describe("Adding a characteristic through the Obsidian dialogs", () => {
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

