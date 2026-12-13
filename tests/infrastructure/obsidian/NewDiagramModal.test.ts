// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { BLANK_STARTER_ID, DIAGRAM_SYNTAXES, startersFor } from "../../../src/domain/catalog";
import { NewDiagramModal } from "../../../src/infrastructure/obsidian/NewDiagramModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

function opened(options?: ConstructorParameters<typeof NewDiagramModal>[2], result = true) {
  const onsubmit = vi.fn(async () => result);
  new NewDiagramModal(makeApp().app, onsubmit, options).open();
  return onsubmit;
}
const syntax = () => settingNamed("Syntax").dropdowns[0];
const starter = () => settingNamed("Starter").dropdowns[0];
const create = () => settingNamed("Create").buttons[0].click();

describe("The New diagram dialog", () => {
  describe("when it opens", () => {
    it("is titled New diagram", () => {
      opened();
      expect(modals[0].titleEl.textContent).toBe("New diagram");
    });

    it("suggests a name", () => {
      opened();
      expect(settingNamed("Name").texts[0].placeholder).toBe("Checkout flow");
    });

    it("offers every syntax", () => {
      opened();
      expect([...syntax().options.keys()]).toEqual(DIAGRAM_SYNTAXES.map((t) => t.id));
    });

    it("selects PlantUML", () => {
      opened();
      expect(syntax().getValue()).toBe("plantuml");
    });

    it("offers PlantUML's starters", () => {
      opened();
      expect([...starter().options.keys()]).toEqual(startersFor("plantuml").map((s) => s.id));
    });

    it("selects PlantUML's first starter", () => {
      opened();
      expect(starter().getValue()).toBe("logical");
    });
  });

  describe("when the user creates a diagram", () => {
    const created = async () => {
      const onsubmit = opened();
      settingNamed("Name").texts[0].change("Checkout flow");
      starter().change("deployment");
      await create();
      return onsubmit;
    };

    it("submits the name, syntax and starter, in the top-level folder", async () => {
      expect(await created()).toHaveBeenCalledWith("Checkout flow", "plantuml", "deployment", "");
    });

    it("closes", async () => {
      await created();
      expect(modals[0].isOpen).toBe(false);
    });
  });

  describe("when the syntax changes", () => {
    const changed = (to: string) => {
      const onsubmit = opened();
      starter().change(BLANK_STARTER_ID);
      syntax().change(to);
      return onsubmit;
    };

    it("rebuilds the starters", () => {
      changed("mermaid");
      expect([...starter().options.keys()]).toEqual(startersFor("mermaid").map((s) => s.id));
    });

    it("resets to the new syntax's first starter", () => {
      changed("mermaid");
      expect(starter().getValue()).toBe("sequence");
    });

    it("shows that starter in the dropdown", () => {
      changed("mermaid");
      expect(starter().selectEl.value).toBe("sequence");
    });

    it("offers a syntax's only starter and Blank", () => {
      changed("d2");
      expect([...starter().options.keys()]).toEqual(["d2", BLANK_STARTER_ID]);
    });

    it("submits the new syntax with the starter chosen after", async () => {
      const onsubmit = changed("d2");
      starter().change(BLANK_STARTER_ID);
      settingNamed("Name").texts[0].change("Context");
      await create();
      expect(onsubmit).toHaveBeenCalledWith("Context", "d2", BLANK_STARTER_ID, "");
    });
  });

  describe("when Create is clicked while a submit is running", () => {
    const running = () => {
      let finish!: (ok: boolean) => void;
      const onsubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
      new NewDiagramModal(makeApp().app, onsubmit).open();
      const button = settingNamed("Create").buttons[0];
      return { onsubmit, button, first: button.click(), finish: (ok: boolean) => finish(ok) };
    };

    it("ignores it", async () => {
      const { onsubmit, button, first, finish } = running();
      await button.click();
      finish(false);
      await first;
      expect(onsubmit).toHaveBeenCalledTimes(1);
    });

    it("accepts a retry once the first submit has failed", async () => {
      const { onsubmit, button, first, finish } = running();
      finish(false);
      await first;
      const retry = button.click();
      finish(true);
      await retry;
      expect(onsubmit).toHaveBeenCalledTimes(2);
    });

    it("closes when the retry succeeds", async () => {
      const { button, first, finish } = running();
      finish(false);
      await first;
      const retry = button.click();
      finish(true);
      await retry;
      expect(modals[0].isOpen).toBe(false);
    });
  });

  describe("when the submit fails", () => {
    it("stays open", async () => {
      opened(undefined, false);
      await create();
      expect(modals[0].isOpen).toBe(true);
    });
  });

  describe("when there are no folders", () => {
    it("has no Folder field", () => {
      opened();
      expect(() => settingNamed("Folder")).toThrow();
    });
  });

  describe("when there are folders", () => {
    const folders = { folders: ["Payments", "Payments/Refunds"], folder: "Payments" };
    const folder = () => settingNamed("Folder").dropdowns[0];

    it("offers them, after the top level", () => {
      opened(folders);
      expect([...folder().options]).toEqual([["", "Top level"], ["Payments", "Payments"], ["Payments/Refunds", "Payments / Refunds"]]);
    });

    it("preselects the given one", () => {
      opened(folders);
      expect(folder().getValue()).toBe("Payments");
    });

    it("submits the chosen one", async () => {
      const onsubmit = opened(folders);
      folder().change("Payments/Refunds");
      settingNamed("Name").texts[0].change("Flow");
      await create();
      expect(onsubmit).toHaveBeenCalledWith("Flow", "plantuml", "logical", "Payments/Refunds");
    });
  });
});
