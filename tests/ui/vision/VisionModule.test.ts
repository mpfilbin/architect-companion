// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { blankStakeholder } from "../../../src/domain/stakeholders";
import { blankVision } from "../../../src/domain/vision";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { navigationContext } from "../../../src/ui/navigation";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import StakeholderEditor from "../../../src/ui/vision/StakeholderEditor.svelte";
import VisionModule from "../../../src/ui/vision/VisionModule.svelte";
import { expectFieldsHelped } from "../../support/field-help";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const STAKEHOLDERS = "P/stakeholders/stakeholders.json";
const VISION = "P/vision/vision.json";
const stakeholder = (overrides: object = {}) => ({ ...blankStakeholder([]), name: "CFO", ...overrides });

async function project(files: { stakeholders?: unknown[]; vision?: object } = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (files.stakeholders) await env.vault.seed(STAKEHOLDERS, JSON.stringify({ items: files.stakeholders }));
  if (files.vision) await env.vault.seed(VISION, JSON.stringify(files.vision));
  await env.vault.seed("P/requirements/requirements.json", JSON.stringify({ items: [{ id: "REQ-001", statement: "Export CSV", type: "functional", priority: "must", source: "", status: "captured", acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "" }] }));
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const state = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const read = (path: string) => JSON.parse(env.vault.text(path)!);
  const context = (extra?: Map<unknown, unknown>) => uiPortsContext({ notifier, dialogs }, extra);
  return { env, state, host, read, notifier, dialogs, context };
}

function typeInto(target: HTMLElement, selector: string, value: string): void {
  const el = target.querySelector<HTMLInputElement>(selector)!;
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

function choose(target: HTMLElement, selector: string, value: string): void {
  const el = target.querySelector<HTMLSelectElement>(selector)!;
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
}

const register = [
  stakeholder({ id: "STK-001", name: "Clerk", role: "User", influence: "low", interest: "high" }),
  stakeholder({ id: "STK-002", name: "CFO", role: "Sponsor", influence: "high", interest: "low", concerns: "Cost" }),
  stakeholder({ id: "STK-003", name: "COO", influence: "high", interest: "low", concerns: "Uptime" }),
];

describe("The vision module", () => {
  const mountModule = async (files = {}, tab: string | null = null, item: string | null = null) => {
    const env = await project(files);
    const onroute = vi.fn();
    const target = render(VisionModule, { host: env.host, project: env.state, item, tab, onroute }, env.context());
    return { ...env, onroute, target };
  };
  const names = (target: HTMLElement) => [...target.querySelectorAll("tbody tr")].map((row) => row.querySelector(".ac-link")!.textContent);
  const cell = (target: HTMLElement, influence: string, interest: string) => target.querySelector<HTMLButtonElement>(`.ac-heat-cell[data-influence=${influence}][data-interest=${interest}]`)!;

  describe("when it opens without a tab", () => {
    it("shows the vision and scope tab", async () => {
      expect((await mountModule()).target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Vision and scope");
    });

    it("offers no add button", async () => {
      expect((await mountModule()).target.querySelector(".ac-add")).toBeNull();
    });

    it("switches to stakeholders with the second tab", async () => {
      const { target, onroute } = await mountModule();
      click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
      expect(onroute).toHaveBeenCalledWith(null, "stakeholders");
    });
  });

  describe("when the stakeholder register is empty", () => {
    it("explains it", async () => {
      expect((await mountModule({}, "stakeholders")).target.textContent).toContain("No stakeholders yet");
    });

    it("starts a new stakeholder", async () => {
      const { target, onroute } = await mountModule({}, "stakeholders");
      click(target.querySelector<HTMLButtonElement>(".ac-add")!);
      expect(onroute).toHaveBeenCalledWith("", "stakeholders");
    });
  });

  describe("when stakeholders are listed", () => {
    const listed = () => mountModule({ stakeholders: register }, "stakeholders");

    it("counts them in the header", async () => {
      expect((await listed()).target.querySelector(".ac-module-header")?.textContent).toContain("3 stakeholders, 2 high influence");
    });

    it("lists the most influential first", async () => {
      expect(names((await listed()).target)).toEqual(["CFO", "COO", "Clerk"]);
    });

    it("opens one from its row", async () => {
      const { target, onroute } = await listed();
      click(target.querySelectorAll<HTMLElement>("tbody tr")[2]);
      expect(onroute).toHaveBeenCalledWith("STK-001", "stakeholders");
    });

    describe("in the grid", () => {
      it("counts the stakeholders in a cell", async () => {
        expect(cell((await listed()).target, "high", "low").textContent?.trim()).toBe("2");
      });

      it("describes the cell for a screen reader", async () => {
        expect(cell((await listed()).target, "high", "low").getAttribute("aria-label")).toBe("Influence High, interest Low: 2 stakeholders");
      });

      it("disables an empty cell", async () => {
        expect(cell((await listed()).target, "medium", "medium").disabled).toBe(true);
      });
    });

    describe("when a cell is chosen", () => {
      it("filters the register to it", async () => {
        const { target } = await listed();
        click(cell(target, "low", "high"));
        expect(names(target)).toEqual(["Clerk"]);
      });

      it("says which cell is the filter", async () => {
        const { target } = await listed();
        click(cell(target, "low", "high"));
        expect(target.querySelector(".ac-project-row")?.textContent).toContain("Low influence and High interest");
      });

      it("switches to another cell", async () => {
        const { target } = await listed();
        click(cell(target, "low", "high"));
        click(cell(target, "high", "low"));
        expect(names(target)).toEqual(["CFO", "COO"]);
      });

      it("shows everyone again when the same cell is chosen twice", async () => {
        const { target } = await listed();
        click(cell(target, "high", "low"));
        click(cell(target, "high", "low"));
        expect(names(target)).toHaveLength(3);
      });

      describe("and the filter is cleared", () => {
        const cleared = async () => {
          const { target } = await listed();
          click(cell(target, "low", "high"));
          click(target.querySelector<HTMLButtonElement>(".ac-clear-filter")!);
          return target;
        };

        it("shows everyone again", async () => {
          expect(names(await cleared())).toHaveLength(3);
        });

        it("drops the filter note", async () => {
          expect((await cleared()).querySelector(".ac-project-row")).toBeNull();
        });
      });
    });

    describe("when the filter no longer matches anybody", () => {
      const emptied = async () => {
        const world = await listed();
        click(cell(world.target, "low", "high"));
        await world.env.vault.seed(STAKEHOLDERS, JSON.stringify({ items: register.filter((item: { name: string }) => item.name !== "Clerk") }));
        await world.state.reload();
        flushSync();
        return world;
      };

      it("shows no rows", async () => {
        expect(names((await emptied()).target)).toEqual([]);
      });

      it("says so, instead of showing an empty table", async () => {
        expect((await emptied()).target.textContent).toContain("No stakeholders match");
      });

      it("drops the message when the filter is cleared", async () => {
        const { target } = await emptied();
        click(target.querySelector<HTMLButtonElement>(".ac-clear-filter")!);
        expect(target.textContent).not.toContain("No stakeholders match");
      });
    });
  });

  describe("when it opens on a stakeholder", () => {
    const opened = () => mountModule({ stakeholders: register }, "stakeholders", "STK-002");

    it("heads the editor with its id", async () => {
      expect((await opened()).target.querySelector("h2")?.textContent).toBe("STK-002");
    });

    it("shows its name", async () => {
      expect((await opened()).target.querySelector<HTMLInputElement>("input[name=name]")!.value).toBe("CFO");
    });
  });
});

describe("The vision and scope tab", () => {
  const mountTab = async (files = {}) => {
    const env = await project(files);
    const target = render(VisionModule, { host: env.host, project: env.state, item: null, tab: "vision", onroute: vi.fn() }, env.context());
    const button = (selector: string) => target.querySelector<HTMLButtonElement>(selector)!;
    return {
      ...env,
      target,
      save: () => button(".ac-save"),
      edit: () => click(button(".ac-edit")),
      /** The form's field labels, in the order it shows them. */
      order: () => [...target.querySelectorAll(".ac-form .ac-field-label")].map((label) => label.childNodes[0].textContent),
    };
  };
  const written = { ...blankVision(), vision: "One ledger for all.", goals: ["Close in a day", "Retire two systems"], inScope: ["Finance"], status: "approved" as const, approvedBy: "The board", approvedOn: "2026-03-01" };
  const editing = async (vision: object = { ...blankVision(), vision: "V" }) => {
    const world = await mountTab({ vision });
    world.edit();
    return world;
  };

  describe("when nothing is written", () => {
    it("opens ready to write, with no Edit button", async () => {
      expect((await mountTab()).target.querySelector(".ac-edit")).toBeNull();
    });

    it("offers Save", async () => {
      expect((await mountTab()).save().textContent).toBe("Save");
    });

    it("gives every field help", async () => {
      expectFieldsHelped((await mountTab()).target, 6);
    });

    it("shows Status first", async () => {
      expect((await mountTab()).order()).toEqual(["Status", "Vision", "Drivers", "Goals", "In scope", "Out of scope"]);
    });
  });

  describe("when it is written", () => {
    const view = async () => (await mountTab({ vision: written })).target.querySelector(".ac-vision-view")!;

    it("opens to read, with no Save", async () => {
      expect((await mountTab({ vision: written })).target.querySelector(".ac-save")).toBeNull();
    });

    it("offers Edit", async () => {
      expect((await mountTab({ vision: written })).target.querySelector(".ac-edit")?.textContent).toBe("Edit");
    });

    it("shows no form", async () => {
      expect((await mountTab({ vision: written })).target.querySelector("input, textarea, select")).toBeNull();
    });

    it("shows the status first", async () => {
      expect((await view()).firstElementChild?.textContent).toContain("Approved");
    });

    it("says who approved it, and when", async () => {
      expect((await view()).firstElementChild?.textContent).toContain("Approved by The board on 2026-03-01");
    });

    it("shows the vision", async () => {
      expect((await view()).textContent).toContain("One ledger for all.");
    });

    it("shows its sections in order", async () => {
      const sections = [...(await view()).querySelectorAll("section")].map((s) => s.querySelector("h3")!.textContent);
      expect(sections).toEqual(["Vision", "Drivers", "Goals", "In scope", "Out of scope"]);
    });

    it("numbers the goals", async () => {
      const goals = [...(await view()).querySelectorAll("section")][2];
      expect([...goals.querySelectorAll("ol li")].map((li) => li.textContent)).toEqual(["Close in a day", "Retire two systems"]);
    });

    it("numbers only the lists", async () => {
      expect((await view()).querySelectorAll("ol")).toHaveLength(2);
    });

    it("shows a change made on disk", async () => {
      const { target, env, state } = await mountTab({ vision: written });
      await env.vault.seed(VISION, JSON.stringify({ ...written, goals: ["Changed elsewhere"] }));
      await state.reload();
      flushSync();
      expect(target.querySelector(".ac-vision-view")!.textContent).toContain("Changed elsewhere");
    });
  });

  describe("when it is saved for the first time", () => {
    const saved = async () => {
      const world = await mountTab();
      typeInto(world.target, "textarea[name=vision]", "One ledger for all.");
      click(world.target.querySelector<HTMLButtonElement>('button[aria-label="Add in-scope item"]')!);
      typeInto(world.target, "input[name=inScope]", "Finance systems");
      click(world.save());
      await vi.waitFor(() => expect(world.notifier.messages).toContain("Vision saved"));
      flushSync();
      return world;
    };

    it("creates the file", async () => {
      expect((await saved()).read(VISION)).toMatchObject({ vision: "One ledger for all.", inScope: ["Finance systems"], goals: [], status: "draft" });
    });

    it("goes back to reading", async () => {
      expect((await saved()).target.querySelector(".ac-save")).toBeNull();
    });

    it("shows what was written", async () => {
      expect((await saved()).target.querySelector(".ac-vision-view li")?.textContent).toBe("Finance systems");
    });
  });

  describe("when Edit is pressed", () => {
    it("replaces the reading view with the form", async () => {
      expect((await editing(written)).target.querySelector(".ac-vision-view")).toBeNull();
    });

    it("shows Status first, then the approval fields", async () => {
      expect((await editing(written)).order()).toEqual(["Status", "Approved by", "Approved on", "Vision", "Drivers", "Goals", "In scope", "Out of scope"]);
    });

    it("gives every field help", async () => {
      expectFieldsHelped((await editing(written)).target, 8);
    });

    describe("and Save is pressed with nothing changed", () => {
      const unchanged = async () => {
        const world = await mountTab({ vision: written });
        const before = world.env.vault.text(VISION);
        world.edit();
        click(world.save());
        await vi.waitFor(() => expect(world.target.querySelector(".ac-vision-view")).not.toBeNull());
        return { ...world, before };
      };

      it("goes back to reading", async () => {
        expect((await unchanged()).target.querySelector(".ac-vision-view")).not.toBeNull();
      });

      it("writes nothing", async () => {
        const { env, before } = await unchanged();
        expect(env.vault.text(VISION)).toBe(before);
      });

      it("says nothing was saved", async () => {
        expect((await unchanged()).notifier.messages).not.toContain("Vision saved");
      });
    });

    describe("and the save fails", () => {
      const failed = async () => {
        const world = await editing(written);
        typeInto(world.target, "textarea[name=vision]", "Changed");
        await world.env.vault.seed(VISION, "{ broken");
        await world.state.reload();
        click(world.save());
        await vi.waitFor(() => expect(world.save().disabled).toBe(false));
        return world;
      };

      it("stays in the form", async () => {
        expect((await failed()).target.querySelector(".ac-vision-view")).toBeNull();
      });

      it("keeps what was typed", async () => {
        expect((await failed()).target.querySelector<HTMLTextAreaElement>("textarea[name=vision]")!.value).toBe("Changed");
      });
    });
  });

  describe("when the vision is approved", () => {
    const approving = async () => {
      const world = await editing();
      choose(world.target, "select[name=status]", "approved");
      return { ...world, by: world.target.querySelector<HTMLInputElement>("input[name=approvedBy]")! };
    };

    it("is not asked who approved it while it is a draft", async () => {
      expect((await editing()).target.querySelector("input[name=approvedBy]")).toBeNull();
    });

    it("makes Approved by required, marking it red", async () => {
      const { by } = await approving();
      expect([by.classList.contains("ac-invalid"), by.getAttribute("aria-invalid")]).toEqual([true, "true"]);
    });

    it("cannot be saved without an approver", async () => {
      expect((await approving()).save().disabled).toBe(true);
    });

    it("cannot be saved with a blank approver", async () => {
      const { target, save } = await approving();
      typeInto(target, "input[name=approvedBy]", "   ");
      expect(save().disabled).toBe(true);
    });

    it("can be saved once there is an approver", async () => {
      const { target, save } = await approving();
      typeInto(target, "input[name=approvedBy]", "The board");
      expect(save().disabled).toBe(false);
    });

    it("clears the red mark once there is an approver", async () => {
      const { target, by } = await approving();
      typeInto(target, "input[name=approvedBy]", "The board");
      expect(by.classList.contains("ac-invalid")).toBe(false);
    });

    it("can be saved again when set back to a draft", async () => {
      const { target, save } = await approving();
      choose(target, "select[name=status]", "draft");
      expect(save().disabled).toBe(false);
    });

    it("shows more fields once approved", async () => {
      const { target } = await approving();
      expectFieldsHelped(target, 8);
    });

    describe("and it is saved with an approver but no date", () => {
      const saved = async () => {
        const world = await approving();
        typeInto(world.target, "input[name=approvedBy]", "The board");
        click(world.save());
        await vi.waitFor(() => expect(world.read(VISION).status).toBe("approved"));
        flushSync();
        return world;
      };

      it("records the approver", async () => {
        expect((await saved()).read(VISION).approvedBy).toBe("The board");
      });

      it("records today's date", async () => {
        expect((await saved()).read(VISION).approvedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      });

      it("shows the date it recorded", async () => {
        const { target, read } = await saved();
        expect(target.querySelector(".ac-vision-status")?.textContent).toContain(`on ${read(VISION).approvedOn}`);
      });
    });

    describe("and a date is entered", () => {
      it("keeps it", async () => {
        const world = await mountTab();
        choose(world.target, "select[name=status]", "approved");
        typeInto(world.target, "input[name=approvedOn]", "2026-03-01");
        click(world.save());
        await vi.waitFor(() => expect(world.read(VISION).approvedOn).toBe("2026-03-01"));
      });
    });
  });

  describe("when an approved vision has no approver", () => {
    const approved = { ...blankVision(), vision: "V", status: "approved" as const, approvedBy: "" };

    it("can go back to reading when nothing has changed", async () => {
      const { target, save } = await editing(approved);
      click(save());
      expect(target.querySelector(".ac-edit")).not.toBeNull();
    });

    it("can be saved while nothing has changed", async () => {
      expect((await editing(approved)).save().disabled).toBe(false);
    });

    it("asks for an approver once it is changed", async () => {
      const { target, save } = await editing(approved);
      typeInto(target, "textarea[name=vision]", "Changed");
      expect(save().disabled).toBe(true);
    });

    it("can be saved once an approver is given", async () => {
      const { target, save } = await editing(approved);
      typeInto(target, "textarea[name=vision]", "Changed");
      typeInto(target, "input[name=approvedBy]", "The board");
      expect(save().disabled).toBe(false);
    });
  });

  describe("when the file changes on disk under unsaved edits", () => {
    const changed = async () => {
      const world = await editing({ ...blankVision(), vision: "Old" });
      click(world.target.querySelector<HTMLButtonElement>('button[aria-label="Add goal"]')!);
      typeInto(world.target, "input[name=goals]", "Mine");
      await world.env.vault.seed(VISION, JSON.stringify({ ...blankVision(), vision: "Changed elsewhere" }));
      await world.state.reload();
      flushSync();
      return world;
    };

    it("offers a reload", async () => {
      expect((await changed()).target.querySelector(".ac-banner")?.textContent).toContain("changed on disk");
    });

    it("shows the disk version on reload", async () => {
      const { target } = await changed();
      click(target.querySelector<HTMLButtonElement>(".ac-reload")!);
      expect(target.querySelector<HTMLTextAreaElement>("textarea[name=vision]")!.value).toBe("Changed elsewhere");
    });

    it("drops the unsaved edits on reload", async () => {
      const { target } = await changed();
      click(target.querySelector<HTMLButtonElement>(".ac-reload")!);
      expect(target.querySelector("input[name=goals]")).toBeNull();
    });
  });
});

describe("The stakeholder editor", () => {
  async function editor(id: string, items: unknown[] = [stakeholder({ id: "STK-001" })], navigate = vi.fn()) {
    const env = await project({ stakeholders: items });
    const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(StakeholderEditor, props, env.context(navigationContext(navigate)));
    return { ...env, props, target, navigate, save: () => target.querySelector<HTMLButtonElement>(".ac-save")! };
  }

  describe("when creating a stakeholder", () => {
    it("is titled New stakeholder", async () => {
      expect((await editor("")).target.querySelector("h2")?.textContent).toBe("New stakeholder");
    });

    it("cannot be saved without a name", async () => {
      expect((await editor("")).save().disabled).toBe(true);
    });

    describe("once it has a name", () => {
      const saved = async () => {
        const world = await editor("");
        typeInto(world.target, "input[name=name]", "Operations");
        choose(world.target, "select[name=influence]", "high");
        click(world.save());
        await vi.waitFor(() => expect(world.props.onsaved).toHaveBeenCalled());
        return world;
      };

      it("reports the new id", async () => {
        expect((await saved()).props.onsaved).toHaveBeenCalledWith("STK-002");
      });

      it("writes it", async () => {
        expect((await saved()).read(STAKEHOLDERS).items[1]).toMatchObject({ id: "STK-002", name: "Operations", influence: "high", interest: "medium" });
      });

      it("says it was saved", async () => {
        expect((await saved()).notifier.messages).toContain("Stakeholder saved");
      });
    });
  });

  describe("when editing one", () => {
    it("gives every field help", async () => {
      expectFieldsHelped((await editor("STK-001")).target, 7);
    });
  });

  describe("a high-influence stakeholder with no concerns", () => {
    it("is not warned about while influence is not high", async () => {
      expect((await editor("STK-001")).target.querySelector(".ac-callout-orange")).toBeNull();
    });

    it("is warned about once influence is high", async () => {
      const { target } = await editor("STK-001");
      choose(target, "select[name=influence]", "high");
      expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("concerns written down");
    });

    it("is not warned about once concerns are written", async () => {
      const { target } = await editor("STK-001");
      choose(target, "select[name=influence]", "high");
      typeInto(target, "textarea[name=concerns]", "Audit trail");
      expect(target.querySelector(".ac-callout-orange")).toBeNull();
    });
  });

  describe("the links", () => {
    const links = [{ kind: "requirement", id: "REQ-009" }, { kind: "goal", id: "G1" }];
    const linked = () => editor("STK-001", [stakeholder({ id: "STK-001", links })]);

    it("marks a missing requirement", async () => {
      expect((await linked()).target.querySelector(".ac-links")?.textContent).toContain("REQ-009 (missing requirement)");
    });

    it("does not show a link it cannot show", async () => {
      expect((await linked()).target.querySelector(".ac-links")?.textContent).not.toContain("G1");
    });

    describe("when a requirement is linked", () => {
      const added = async () => {
        const world = await linked();
        choose(world.target, 'select[aria-label="Link an item"]', "requirement:REQ-001");
        return world;
      };

      it("shows its id and statement", async () => {
        const open = [...(await added()).target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0];
        expect(open.textContent).toBe("REQ-001 Export CSV");
      });

      it("opens it", async () => {
        const { target, navigate } = await added();
        click([...target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0]);
        expect(navigate).toHaveBeenCalledWith("requirements", "REQ-001");
      });

      it("saves it, keeping the links it cannot show", async () => {
        const { save, read } = await added();
        click(save());
        await vi.waitFor(() => expect(read(STAKEHOLDERS).items[0].links).toHaveLength(3));
        expect(read(STAKEHOLDERS).items[0].links).toEqual([...links, { kind: "requirement", id: "REQ-001" }]);
      });
    });
  });

  describe("when it is deleted", () => {
    const asked = async () => {
      const world = await editor("STK-001");
      click(world.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      return world;
    };

    it("asks first", async () => {
      expect((await asked()).dialogs.confirmations[0]).toMatchObject({ title: "Delete this stakeholder?", confirmText: "Delete" });
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked();
        await vi.waitFor(() => expect(world.props.onclose).toHaveBeenCalled());
        return world;
      };

      it("closes", async () => {
        expect((await deleted()).props.onclose).toHaveBeenCalled();
      });

      it("removes it", async () => {
        expect((await deleted()).read(STAKEHOLDERS).items).toEqual([]);
      });
    });

    describe("and declined", () => {
      const declined = async () => {
        const world = await editor("STK-001");
        world.dialogs.confirmAnswer = false;
        click(world.target.querySelector<HTMLButtonElement>(".ac-delete")!);
        await vi.waitFor(() => expect(world.dialogs.confirmations).toHaveLength(1));
        return world;
      };

      it("keeps it", async () => {
        expect((await declined()).read(STAKEHOLDERS).items).toHaveLength(1);
      });

      it("keeps the editor open", async () => {
        expect((await declined()).props.onclose).not.toHaveBeenCalled();
      });
    });
  });
});
