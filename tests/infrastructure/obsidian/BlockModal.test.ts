// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createdSettings, modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { BUSINESS_BLOCK_KINDS, COMMON_BLOCK_KINDS, blockKindGroups, businessKindGroups, newBlock } from "../../../src/domain/architecture";
import { BlockModal } from "../../../src/infrastructure/obsidian/BlockModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const createdNames = () => createdSettings.map((setting) => setting.nameEl.textContent);
const kindDropdown = () => settingNamed("Kind").dropdowns[0];
const domain = () => settingNamed("Domain").dropdowns[0];
const state = () => settingNamed("State").dropdowns[0];
const isHidden = (name: string) => settingNamed(name).settingEl.classList.contains("ac-hidden");
const STYLE_KINDS = ["Tier", "Layer", "__divider__", ...COMMON_BLOCK_KINDS];

type Options = Partial<ConstructorParameters<typeof BlockModal>[1]>;
function open(options: Options = {}) {
  const onsubmit = vi.fn(async () => true);
  const modal = new BlockModal(makeApp().app, {
    mode: "add", block: newBlock({ name: "", kind: "Tier", responsibility: "" }, "b1"), kinds: ["Tier", "Layer"], others: [], onsubmit, ...options,
  });
  modal.open();
  return { onsubmit, modal };
}

const plain = (extra: object = {}) => ({ id: "b1", name: "API", kind: "Gateway", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "", ...extra });

describe("The building block dialog", () => {
  describe("when adding a block", () => {
    it("is titled Add building block", () => {
      open();
      expect(modals[0].titleEl.textContent).toBe("Add building block");
    });

    it("offers the style's kinds, then the common ones", () => {
      open({ block: newBlock({ name: "", kind: "Layer", responsibility: "" }, "b1") });
      expect([...kindDropdown().options.keys()]).toEqual(STYLE_KINDS);
    });

    it("has no Technology field", () => {
      open();
      expect(() => settingNamed("Technology")).toThrow();
    });

    describe("and name, kind and responsibility are filled in", () => {
      const added = async () => {
        const { onsubmit, modal } = open();
        settingNamed("Name").texts[0].change("API");
        kindDropdown().change("Tier");
        settingNamed("Responsibility").textAreas[0].change("Requests");
        await settingNamed("Add").buttons[0].click();
        return { onsubmit, modal };
      };

      it("submits the block, retained and without a domain", async () => {
        expect((await added()).onsubmit).toHaveBeenCalledWith({ id: "b1", name: "API", kind: "Tier", responsibility: "Requests", technology: "", dependsOn: [], state: "retained", domain: "", change: "" });
      });

      it("closes", async () => {
        expect((await added()).modal.isOpen).toBe(false);
      });
    });

    describe("and the save fails", () => {
      it("stays open", async () => {
        const { modal } = open({ onsubmit: async () => false });
        await settingNamed("Add").buttons[0].click();
        expect(modal.isOpen).toBe(true);
      });
    });
  });

  describe("the domain and state", () => {
    it("offers the domains", () => {
      open();
      expect([...domain().options.keys()]).toEqual(["", "business", "application", "data", "technology"]);
    });

    it("offers the states", () => {
      open();
      expect([...state().options.keys()]).toEqual(["retained", "changed", "retired", "new"]);
    });

    it("starts retained", () => {
      open();
      expect(state().getValue()).toBe("retained");
    });

    it("hides What changes while the block is retained", () => {
      open();
      expect(isHidden("What changes")).toBe(true);
    });

    describe("when the state is not retained", () => {
      it("shows What changes", () => {
        open();
        state().change("new");
        expect(isHidden("What changes")).toBe(false);
      });

      it("submits the state, domain and change", async () => {
        const { onsubmit } = open({ block: newBlock({ name: "API", kind: "Tier", responsibility: "" }, "b1") });
        state().change("new");
        domain().change("data");
        settingNamed("What changes").textAreas[0].change("Build the ledger store");
        await settingNamed("Add").buttons[0].click();
        expect(onsubmit).toHaveBeenCalledWith(expect.objectContaining({ state: "new", domain: "data", change: "Build the ledger store" }));
      });

      it("hides What changes again when the block is retained again", () => {
        open();
        state().change("new");
        state().change("retained");
        expect(isHidden("What changes")).toBe(true);
      });
    });
  });

  describe("business blocks", () => {
    const business = (kind: string, domainValue: "" | "business" = "") =>
      open({ mode: "edit", block: { ...newBlock({ name: "Billing", kind, responsibility: "" }, "b1"), domain: domainValue } });
    const kinds = () => [...kindDropdown().options.keys()];

    it("asks for the domain before the kind", () => {
      business("Tier");
      const names = createdNames();
      expect(names.indexOf("Domain")).toBeLessThan(names.indexOf("Kind"));
    });

    describe("when the domain becomes Business", () => {
      it("offers the business kinds", () => {
        business("Tier");
        domain().change("business");
        expect(kinds()).toEqual(BUSINESS_BLOCK_KINDS);
      });

      it("picks the first of them", () => {
        business("Tier");
        domain().change("business");
        expect(kindDropdown().getValue()).toBe("Business capability");
      });

      it("submits the domain and that kind", async () => {
        const { onsubmit } = business("Tier");
        domain().change("business");
        await settingNamed("Save").buttons[0].click();
        expect(onsubmit).toHaveBeenCalledWith(expect.objectContaining({ domain: "business", kind: "Business capability" }));
      });

      it("hides Technology", () => {
        business("Tier");
        domain().change("business");
        expect(isHidden("Technology")).toBe(true);
      });
    });

    describe("when the domain changes back from Business", () => {
      const changedBack = () => {
        business("Tier");
        domain().change("business");
        kindDropdown().change("Role");
        const chosen = kindDropdown().getValue();
        domain().change("application");
        return chosen;
      };

      it("had kept the business kind the user chose", () => {
        expect(changedBack()).toBe("Role");
      });

      it("offers the style's kinds again", () => {
        changedBack();
        expect(kinds()).toEqual(STYLE_KINDS);
      });

      it("returns to the style's first kind", () => {
        changedBack();
        expect(kindDropdown().getValue()).toBe("Tier");
      });

      it("shows Technology again", () => {
        business("Tier");
        domain().change("business");
        domain().change("data");
        expect(isHidden("Technology")).toBe(false);
      });
    });

    describe("when the domain changes to one the kind belongs to", () => {
      it("keeps the kind", () => {
        business("Database");
        domain().change("technology");
        expect(kindDropdown().getValue()).toBe("Database");
      });
    });

    describe("when an existing business block opens", () => {
      it("is on its own kind", () => {
        business("Role", "business");
        expect(kindDropdown().getValue()).toBe("Role");
      });
    });

    describe("when an existing business block has a kind on neither list", () => {
      it("keeps the kind in the list", () => {
        business("Value stream", "business");
        expect(kinds()).toEqual([...BUSINESS_BLOCK_KINDS, "Value stream"]);
      });

      it("stays on it", () => {
        business("Value stream", "business");
        expect(kindDropdown().getValue()).toBe("Value stream");
      });
    });
  });

  describe("when editing a block", () => {
    const other = plain({ id: "b2", name: "Worker", kind: "Service" });
    const edit = (block = plain(), kinds = ["Service"]) => open({ mode: "edit", block, kinds, others: [other] });

    it("is titled Edit building block", () => {
      edit();
      expect(modals[0].titleEl.textContent).toBe("Edit building block");
    });

    it("keeps a kind that is on no list", () => {
      edit();
      expect([...kindDropdown().options.keys()]).toEqual(["Service", "Gateway", "__divider__", ...COMMON_BLOCK_KINDS]);
    });

    it("shows the block's name", () => {
      edit();
      expect(settingNamed("Name").texts[0].getValue()).toBe("API");
    });

    it("submits changes to technology and dependencies", async () => {
      const { onsubmit } = edit();
      settingNamed("Technology").texts[0].change("Node");
      settingNamed("Worker").toggles[0].change(true);
      await settingNamed("Save").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith({ ...plain(), technology: "Node", dependsOn: ["b2"] });
    });

    describe("and the block has no kind", () => {
      const blank = () => edit(plain({ kind: "" }), ["Service", "Gateway"]);

      it("offers the style's kinds", () => {
        blank();
        expect([...kindDropdown().options.keys()]).toEqual(["Service", "Gateway", "__divider__", ...COMMON_BLOCK_KINDS]);
      });

      it("selects the first", () => {
        blank();
        expect(kindDropdown().getValue()).toBe("Service");
      });

      it("submits the first kind", async () => {
        const { onsubmit } = blank();
        await settingNamed("Save").buttons[0].click();
        expect(onsubmit).toHaveBeenCalledWith({ ...plain(), kind: "Service" });
      });
    });
  });

  describe("the Kind list", () => {
    const divider = () => kindDropdown().selectEl.querySelector<HTMLOptionElement>('option[value="__divider__"]')!;

    it("separates the common kinds with a disabled divider", () => {
      open();
      expect(divider().disabled).toBe(true);
    });

    it("draws the divider as a line", () => {
      open();
      expect(divider().textContent).toMatch(/^─+$/);
    });
  });

  describe("the Responsibility box", () => {
    it("is stacked", () => {
      open();
      expect(settingNamed("Responsibility").settingEl.classList.contains("ac-setting-stacked")).toBe(true);
    });

    it("is six rows tall", () => {
      open();
      expect(settingNamed("Responsibility").textAreas[0].inputEl.rows).toBe(6);
    });
  });
});

describe("Grouping a block's kinds", () => {
  describe("for a style", () => {
    it("lists the style's kinds, then the common kinds it does not already have", () => {
      expect(blockKindGroups(["Service", "Database"], "Service")).toEqual({ style: ["Service", "Database"], common: COMMON_BLOCK_KINDS.filter((k) => k !== "Database") });
    });

    it("keeps a current kind that is on neither list", () => {
      expect(blockKindGroups(["Layer"], "Gateway").style).toEqual(["Layer", "Gateway"]);
    });

    it("does not add a current kind that is a common kind", () => {
      expect(blockKindGroups(["Layer"], "Cache").style).toEqual(["Layer"]);
    });

    it("does not add a blank kind", () => {
      expect(blockKindGroups(["Layer"], "").style).toEqual(["Layer"]);
    });
  });

  describe("for a business block", () => {
    it("lists the business kinds and no common kinds", () => {
      expect(businessKindGroups("")).toEqual({ style: BUSINESS_BLOCK_KINDS, common: [] });
    });

    it("keeps a current kind that is on neither list", () => {
      expect(businessKindGroups("Process map")).toEqual({ style: [...BUSINESS_BLOCK_KINDS, "Process map"], common: [] });
    });
  });
});
