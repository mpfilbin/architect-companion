// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn, settingNamed, type App } from "obsidian";
import { newBlock } from "../../src/domain/architecture";
import { CHARACTERISTICS } from "../../src/domain/catalog";
import { blankTransition } from "../../src/domain/roadmap";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { BlockModal } from "../../src/infrastructure/obsidian/BlockModal";
import { NewDiagramModal } from "../../src/infrastructure/obsidian/NewDiagramModal";
import DecisionEditor from "../../src/ui/decisions/DecisionEditor.svelte";
import ChangeEditor from "../../src/ui/governance/ChangeEditor.svelte";
import ReviewEditor from "../../src/ui/governance/ReviewEditor.svelte";
import { EditDetailsModal } from "../../src/infrastructure/obsidian/EditDetailsModal";
import { InitProjectModal } from "../../src/infrastructure/obsidian/InitProjectModal";
import { NewFolderModal } from "../../src/infrastructure/obsidian/NewFolderModal";
import { NewProjectModal } from "../../src/infrastructure/obsidian/NewProjectModal";
import { navigationContext } from "../../src/ui/navigation";
import { uiPortsContext } from "../../src/ui/ports";
import { RecordingFileOpener } from "../support/doubles/RecordingFileOpener";
import { RecordingNotifier } from "../support/doubles/RecordingNotifier";
import { StubDialogs } from "../support/doubles/StubDialogs";
import { NewNoteModal } from "../../src/infrastructure/obsidian/NewNoteModal";
import PrincipleEditor from "../../src/principles/screens/PrincipleEditor.svelte";
import { AddCharacteristicModal } from "../../src/infrastructure/obsidian/AddCharacteristicModal";
import RequirementEditor from "../../src/ui/requirements/RequirementEditor.svelte";
import RiskEditor from "../../src/ui/risks/RiskEditor.svelte";
import { TransitionModal } from "../../src/infrastructure/obsidian/TransitionModal";
import WorkPackageEditor from "../../src/ui/roadmap/WorkPackageEditor.svelte";
import { NewSketchModal } from "../../src/infrastructure/obsidian/NewSketchModal";
import { StencilGroupModal } from "../../src/infrastructure/obsidian/StencilGroupModal";
import { StencilNameModal } from "../../src/infrastructure/obsidian/StencilNameModal";
import { ProjectState } from "../../src/ui/state";
import { ArchitectCompanionSettingTab } from "../../src/infrastructure/obsidian/SettingsTab";
import StakeholderEditor from "../../src/ui/vision/StakeholderEditor.svelte";
import { render } from "../support/svelte";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

/** What a field shows: whether it is marked red, and what a screen reader is told. */
const state = (el: Element) => [el.classList.contains("ac-invalid"), el.getAttribute("aria-invalid")];
const RED = [true, "true"];
const PLAIN = [false, "false"];

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

async function project() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const state = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: undefined as never };
  return { env, state, host };
}

describe("The required fields in the editors", () => {
  const editors: { label: string; component: unknown; props: (id: string) => Record<string, unknown>; fields: string[] }[] = [
    { label: "work package name", component: WorkPackageEditor, props: (id) => ({ id }), fields: ["input[name=name]"] },
    { label: "stakeholder name", component: StakeholderEditor, props: (id) => ({ id }), fields: ["input[name=name]"] },
    { label: "requirement statement", component: RequirementEditor, props: (id) => ({ id }), fields: ["textarea[name=statement]"] },
    { label: "risk name", component: RiskEditor, props: (id) => ({ id }), fields: ["input[name=name]"] },
    { label: "change request name", component: ChangeEditor, props: (id) => ({ id }), fields: ["input[name=name]"] },
    { label: "review name", component: ReviewEditor, props: (id) => ({ id }), fields: ["input[name=name]"] },
    { label: "principle name and statement", component: PrincipleEditor, props: (id) => ({ id }), fields: ["input[name=name]", "textarea[name=statement]"] },
    { label: "decision title", component: DecisionEditor, props: () => ({ fileName: "" }), fields: ["input[name=title]"] },
  ];

  const opened = async (component: unknown, extra: Record<string, unknown>) => {
    const { state: current, host } = await project();
    return render(component as never, { host, project: current, onclose: vi.fn(), onsaved: vi.fn(), ...extra }, uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs(), files: new RecordingFileOpener() }, navigationContext(vi.fn())));
  };
  const fieldRows = editors.flatMap(({ label, component, props, fields }) => fields.map((selector) => [label, selector, component, props] as const));

  describe.each(editors)("the $label", ({ component, props }) => {
    it("shows no message under the field", async () => {
      expect((await opened(component, props(""))).querySelector(".ac-required")).toBeNull();
    });

    it("does not say it is required in words", async () => {
      expect((await opened(component, props(""))).textContent).not.toMatch(/is required/);
    });
  });

  describe.each(fieldRows)("the %s (%s)", (_label, selector, component, props) => {
    const field = async () => (await opened(component, props(""))).querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;

    it("is red while empty", async () => {
      expect(state(await field())).toEqual(RED);
    });

    it("is plain once it has a value", async () => {
      const el = await field();
      type(el, "Something");
      expect(state(el)).toEqual(PLAIN);
    });

    it("is red again when only blanks are left", async () => {
      const el = await field();
      type(el, "Something");
      type(el, "   ");
      expect(state(el)).toEqual(RED);
    });

    it("is plain when filled again", async () => {
      const el = await field();
      type(el, "   ");
      type(el, "Something else");
      expect(state(el)).toEqual(PLAIN);
    });
  });

  describe("an optional field", () => {
    it.each(["input[name=owner]", "textarea[name=rationale]", "textarea[name=notes]"])("%s never turns red", async (selector) => {
      const target = await opened(PrincipleEditor, { id: "" });
      expect(target.querySelector(selector)!.classList.contains("ac-invalid")).toBe(false);
    });
  });

  describe("an existing item that already has its values", () => {
    const existing = async () => {
      const { env, state: current, host } = await project();
      await env.vault.seed("P/principles/principles.json", JSON.stringify({ items: [{ id: "PRN-001", name: "Buy before build", statement: "Prefer products." }] }));
      await current.reload();
      return render(PrincipleEditor, { host, project: current, id: "PRN-001", onclose: vi.fn(), onsaved: vi.fn() }, uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs(), files: new RecordingFileOpener() }, navigationContext(vi.fn())));
    };

    it.each(["input[name=name]", "textarea[name=statement]"])("shows %s plain", async (selector) => {
      expect(state((await existing()).querySelector(selector)!)).toEqual(PLAIN);
    });
  });
});

describe("The required fields in the dialogs", () => {
  const app = (): App => makeApp().app;
  const input = (name: string) => settingNamed(name).texts[0].inputEl as HTMLInputElement;
  const typeInto = (name: string, value: string) => settingNamed(name).texts[0].change(value);

  /** Dialogs with a Name field, and whether it starts empty. */
  const named: [string, () => unknown, boolean][] = [
    ["new project", () => new NewProjectModal(app(), vi.fn(), vi.fn()).open(), true],
    ["new folder", () => new NewFolderModal(app(), [], vi.fn()).open(), true],
    ["new diagram", () => new NewDiagramModal(app(), vi.fn()).open(), true],
    ["new sketch", () => new NewSketchModal(app(), vi.fn()).open(), true],
    ["new note", () => new NewNoteModal(app(), vi.fn()).open(), true],
    ["project details, which start filled in", () => new EditDetailsModal(app(), { name: "Ledger", description: "" }, vi.fn()).open(), false],
    ["initialize project, which starts filled in", () => new InitProjectModal(app(), "Systems/Billing", vi.fn(), vi.fn()).open(), false],
    ["building block", () => new BlockModal(app(), { mode: "add", block: newBlock({ name: "", kind: "Tier", responsibility: "" }, "b1"), kinds: ["Tier"], others: [], onsubmit: vi.fn() }).open(), true],
    ["transition", () => new TransitionModal(app(), { mode: "add", transition: blankTransition([]), onsubmit: vi.fn() }).open(), true],
    ["stencil name", () => new StencilNameModal(app(), { title: "Save", label: "Name", value: "", submitText: "Save", onsubmit: vi.fn() }).open(), true],
    ["stencil group", () => new StencilGroupModal(app(), { title: "Add", groups: [], defaultGroup: "Shapes", askName: true, submitText: "Add", onsubmit: vi.fn() }).open(), true],
  ];

  describe.each(named)("the %s dialog's Name", (_label, open, startsEmpty) => {
    it(startsEmpty ? "starts red" : "starts plain", () => {
      open();
      expect(state(input("Name"))).toEqual(startsEmpty ? RED : PLAIN);
    });

    it("is plain when filled", () => {
      open();
      typeInto("Name", "Payments");
      expect(state(input("Name"))).toEqual(PLAIN);
    });

    it("is red when cleared", () => {
      open();
      typeInto("Name", "Payments");
      typeInto("Name", "");
      expect(state(input("Name"))).toEqual(RED);
    });

    it("is red when only blanks", () => {
      open();
      typeInto("Name", "  ");
      expect(state(input("Name"))).toEqual(RED);
    });

    it("is plain when filled again", () => {
      open();
      typeInto("Name", "  ");
      typeInto("Name", "Orders");
      expect(state(input("Name"))).toEqual(PLAIN);
    });
  });

  describe("the project details dialog", () => {
    it("is red when the name starts empty", () => {
      new EditDetailsModal(app(), { name: "", description: "" }, vi.fn()).open();
      expect(state(input("Name"))).toEqual(RED);
    });

    it("is plain when the name is prefilled", () => {
      new EditDetailsModal(app(), { name: "Ledger", description: "" }, vi.fn()).open();
      expect(state(input("Name"))).toEqual(PLAIN);
    });
  });

  describe("the stencil rename dialog", () => {
    it("is plain with a prefilled name", () => {
      new StencilNameModal(app(), { title: "Rename", label: "Name", value: "Box", submitText: "Rename", onsubmit: vi.fn() }).open();
      expect(state(input("Name"))).toEqual(PLAIN);
    });
  });

  describe("an optional field", () => {
    it("never turns red for a project's description", () => {
      new NewProjectModal(app(), vi.fn(), vi.fn()).open();
      expect(settingNamed("Description").textAreas[0].inputEl.classList.contains("ac-invalid")).toBe(false);
    });

    it("never turns red for a stencil group", () => {
      new StencilGroupModal(app(), { title: "Add", groups: [], defaultGroup: "Shapes", askName: true, submitText: "Add", onsubmit: vi.fn() }).open();
      expect(input("Group").classList.contains("ac-invalid")).toBe(false);
    });
  });

  describe("the characteristic search", () => {
    const open = () => {
      new AddCharacteristicModal(app(), CHARACTERISTICS.slice(0, 3), vi.fn()).open();
      return settingNamed("Characteristic").searches[0];
    };

    it("starts red", () => {
      expect(state(open().inputEl)).toEqual(RED);
    });

    it("stays red for part of a name", () => {
      const search = open();
      search.change(CHARACTERISTICS[0].name.slice(0, 3));
      expect(state(search.inputEl)).toEqual(RED);
    });

    it("is plain for a whole name", () => {
      const search = open();
      search.change(CHARACTERISTICS[0].name);
      expect(state(search.inputEl)).toEqual(PLAIN);
    });

    it("is red again once cleared", async () => {
      const search = open();
      search.change(CHARACTERISTICS[0].name);
      search.clearButtonEl.click();
      await vi.waitFor(() => expect(state(search.inputEl)).toEqual(RED));
    });
  });
});

describe("The fields that must hold a valid value, not just some value", () => {
  const app = (): App => makeApp().app;
  const input = (name: string) => settingNamed(name).texts[0].inputEl as HTMLInputElement;
  const typeInto = (name: string, value: string) => settingNamed(name).texts[0].change(value);

  describe("a folder name", () => {
    const open = () => new NewFolderModal(app(), [], vi.fn()).open();

    it.each([
      ["a character a folder cannot have", "a/b"],
      ["a colon", "a:b"],
      ["a question mark", "a?"],
      ["a hash", "#tag"],
      ["a leading dot", ".hidden"],
      ["a trailing dot", "trailing."],
      ["the reserved name", "exports"],
      ["only blanks", "  "],
    ])("is red for %s", (_why, bad) => {
      open();
      typeInto("Name", bad);
      expect(state(input("Name"))).toEqual(RED);
    });

    it.each(["Payments", "Release 2.0", "Q2 plan"])("is plain for %s", (good) => {
      open();
      typeInto("Name", good);
      expect(state(input("Name"))).toEqual(PLAIN);
    });
  });

  describe("a new folder's parent", () => {
    it("starts inside the folder it was asked for", () => {
      new NewFolderModal(app(), ["Payments", "Payments/Cards"], vi.fn(async () => true), true, "Payments/Cards").open();
      expect(settingNamed("Inside").dropdowns[0].value).toBe("Payments/Cards");
    });

    it("starts at the top level when that folder is gone", () => {
      new NewFolderModal(app(), ["Payments"], vi.fn(), true, "Gone").open();
      expect(settingNamed("Inside").dropdowns[0].value).toBe("");
    });

    it("lets the reserved name through inside a folder", () => {
      new NewFolderModal(app(), ["Payments", "Payments/Cards"], vi.fn(async () => true), true, "Payments/Cards").open();
      typeInto("Name", "exports");
      expect(state(input("Name"))).toEqual(PLAIN);
    });

    it("creates the folder inside the parent", () => {
      const onsubmit = vi.fn(async () => true);
      new NewFolderModal(app(), ["Payments", "Payments/Cards"], onsubmit, true, "Payments/Cards").open();
      typeInto("Name", "Refunds");
      void settingNamed("Create").buttons[0].click();
      expect(onsubmit).toHaveBeenCalledWith("Payments/Cards", "Refunds");
    });
  });

  describe("the reserved folder name", () => {
    const reserved = () => {
      new NewFolderModal(app(), ["Payments"], vi.fn()).open();
      typeInto("Name", "exports");
    };

    it("is red at the top level", () => {
      reserved();
      expect(state(input("Name"))).toEqual(RED);
    });

    it("is plain once the parent changes to a folder", () => {
      reserved();
      settingNamed("Inside").dropdowns[0].change("Payments");
      expect(state(input("Name"))).toEqual(PLAIN);
    });

    it("is red again when the parent returns to the top level", () => {
      reserved();
      settingNamed("Inside").dropdowns[0].change("Payments");
      settingNamed("Inside").dropdowns[0].change("");
      expect(state(input("Name"))).toEqual(RED);
    });
  });

  describe("a note name", () => {
    const open = () => new NewNoteModal(app(), vi.fn()).open();

    it.each([
      ["empty", ""],
      ["nothing left after the characters a file name cannot have", "/:*"],
      ["only characters a file name cannot have, again", "?#^"],
      ["starting with a dot", ".draft"],
    ])("is red when %s", (_why, bad) => {
      open();
      typeInto("Name", bad);
      expect(state(input("Name"))).toEqual(RED);
    });

    it.each(["Platform sync", "a/b"])("is plain for %s", (good) => {
      open();
      typeInto("Name", good);
      expect(state(input("Name"))).toEqual(PLAIN);
    });
  });

  describe("a stencil name", () => {
    const open = () => new StencilNameModal(app(), { title: "Save", label: "Name", value: "", submitText: "Save", onsubmit: vi.fn() }).open();

    it("is red when longer than 80 characters", () => {
      open();
      typeInto("Name", "x".repeat(81));
      expect(state(input("Name"))).toEqual(RED);
    });

    it("is plain at 80 characters", () => {
      open();
      typeInto("Name", "x".repeat(80));
      expect(state(input("Name"))).toEqual(PLAIN);
    });
  });

  describe("a stencil group", () => {
    const open = () => new StencilGroupModal(app(), { title: "Add", groups: ["Cloud"], defaultGroup: "", askName: false, submitText: "Add", onsubmit: vi.fn() }).open();

    it("is required", () => {
      open();
      expect(state(input("Group"))).toEqual(RED);
    });

    it("is valid once an existing group is chosen", () => {
      open();
      settingNamed("Existing group").dropdowns[0].change("Cloud");
      expect(state(input("Group"))).toEqual(PLAIN);
    });

    it("is red again for a blank", () => {
      open();
      settingNamed("Existing group").dropdowns[0].change("Cloud");
      typeInto("Group", " ");
      expect(state(input("Group"))).toEqual(RED);
    });
  });

  describe("in the settings", () => {
    function open() {
      const plugin: any = {
        settings: { recentProjects: [], stencilFolder: "Stencils", tldrawLicenseKey: "", kroki: { enabled: false, url: "https://kroki.io" } },
        saveSettings: vi.fn(async () => {}),
        clearRecentProjects: vi.fn(async () => {}),
      };
      new ArchitectCompanionSettingTab(makeApp().app as never, plugin).display();
    }

    describe("the Kroki server", () => {
      it("is plain at the start", () => {
        open();
        expect(state(input("Kroki server"))).toEqual(PLAIN);
      });

      it.each(["not a url", "ftp://kroki.io", "kroki.io"])("is red for %s", (bad) => {
        open();
        typeInto("Kroki server", bad);
        expect(state(input("Kroki server"))).toEqual(RED);
      });

      it.each(["", "http://localhost:8000", "https://kroki.example.com/path/"])("accepts %j", (good) => {
        open();
        typeInto("Kroki server", good);
        expect(state(input("Kroki server"))).toEqual(PLAIN);
      });
    });

    describe("the stencil folder", () => {
      it("is plain at the start", () => {
        open();
        expect(state(input("Stencil folder"))).toEqual(PLAIN);
      });

      it.each([
        ["blank", ""],
        ["absolute", "/Stencils"],
        ["hidden", ".hidden"],
        ["holding a hidden part", "a/.b"],
        ["holding a backslash", "a\\b"],
        ["holding an empty part", "a//b"],
      ])("is red when %s", (_why, bad) => {
        open();
        typeInto("Stencil folder", bad);
        expect(state(input("Stencil folder"))).toEqual(RED);
      });

      it.each(["Stencils", "Design/Stencils", "Stencils/"])("accepts %s", (good) => {
        open();
        typeInto("Stencil folder", good);
        expect(state(input("Stencil folder"))).toEqual(PLAIN);
      });
    });

    describe("the optional license key", () => {
      it("is never red", () => {
        open();
        expect(input("tldraw license key").classList.contains("ac-invalid")).toBe(false);
      });
    });
  });
});
