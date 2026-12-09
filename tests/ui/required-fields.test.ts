// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn, settingNamed, type App } from "obsidian";
import { newBlock } from "../../src/domain/architecture";
import { CHARACTERISTICS } from "../../src/domain/catalog";
import { blankTransition } from "../../src/domain/roadmap";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { BlockModal } from "../../src/ui/architecture/BlockModal";
import { NewDiagramModal } from "../../src/ui/diagrams/NewDiagramModal";
import DecisionEditor from "../../src/ui/decisions/DecisionEditor.svelte";
import ChangeEditor from "../../src/ui/governance/ChangeEditor.svelte";
import ReviewEditor from "../../src/ui/governance/ReviewEditor.svelte";
import { EditDetailsModal } from "../../src/ui/modals/EditDetailsModal";
import { InitProjectModal } from "../../src/ui/modals/InitProjectModal";
import { NewFolderModal } from "../../src/ui/modals/NewFolderModal";
import { NewProjectModal } from "../../src/ui/modals/NewProjectModal";
import { navigationContext } from "../../src/ui/navigation";
import { NewNoteModal } from "../../src/ui/notes/NewNoteModal";
import PrincipleEditor from "../../src/ui/principles/PrincipleEditor.svelte";
import { AddCharacteristicModal } from "../../src/ui/quality/AddCharacteristicModal";
import RequirementEditor from "../../src/ui/requirements/RequirementEditor.svelte";
import RiskEditor from "../../src/ui/risks/RiskEditor.svelte";
import { TransitionModal } from "../../src/ui/roadmap/TransitionModal";
import WorkPackageEditor from "../../src/ui/roadmap/WorkPackageEditor.svelte";
import { NewSketchModal } from "../../src/ui/sketches/NewSketchModal";
import { StencilGroupModal } from "../../src/ui/sketches/StencilGroupModal";
import { StencilNameModal } from "../../src/ui/sketches/StencilNameModal";
import { ProjectState } from "../../src/ui/state";
import { ArchitectCompanionSettingTab } from "../../src/settings-tab";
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
  const state = new ProjectState(await ProjectStore.open(env.app, "P"));
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: undefined as never };
  return { env, state, host };
}

describe("required fields in the editors", () => {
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

  for (const { label, component, props, fields } of editors) {
    it(`marks the ${label} red while it is empty, and plain once it has a value`, async () => {
      const { state: current, host } = await project();
      const target = render(component as never, { host, project: current, onclose: vi.fn(), onsaved: vi.fn(), ...props("") }, navigationContext(vi.fn()));
      expect(target.querySelector(".ac-required"), "no message under the field").toBeNull();
      expect(target.textContent).not.toMatch(/is required/);
      for (const selector of fields) {
        const field = target.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
        expect(state(field), `${selector} when empty`).toEqual(RED);
        type(field, "Something");
        expect(state(field), `${selector} when filled`).toEqual(PLAIN);
        type(field, "   ");
        expect(state(field), `${selector} when only blanks`).toEqual(RED);
        type(field, "Something else");
        expect(state(field), `${selector} when filled again`).toEqual(PLAIN);
      }
    });
  }

  it("marks only the required field: an optional one never turns red", async () => {
    const { state: current, host } = await project();
    const target = render(PrincipleEditor, { host, project: current, id: "", onclose: vi.fn(), onsaved: vi.fn() }, navigationContext(vi.fn()));
    for (const selector of ["input[name=owner]", "textarea[name=rationale]", "textarea[name=notes]"]) {
      expect(target.querySelector(selector)!.classList.contains("ac-invalid"), selector).toBe(false);
    }
  });

  it("shows the field plain when an existing item already has its value", async () => {
    const { env, state: current, host } = await project();
    await env.vault.seed("P/principles/principles.json", JSON.stringify({ items: [{ id: "PRN-001", name: "Buy before build", statement: "Prefer products." }] }));
    await current.reload();
    const target = render(PrincipleEditor, { host, project: current, id: "PRN-001", onclose: vi.fn(), onsaved: vi.fn() }, navigationContext(vi.fn()));
    expect(state(target.querySelector("input[name=name]")!)).toEqual(PLAIN);
    expect(state(target.querySelector("textarea[name=statement]")!)).toEqual(PLAIN);
  });
});

describe("required fields in the dialogs", () => {
  const app = (): App => makeApp().app;
  const input = (name: string) => settingNamed(name).texts[0].inputEl as HTMLInputElement;
  const typeInto = (name: string, value: string) => settingNamed(name).texts[0].change(value);

  /** Opens a dialog, and checks that its Name field is red when empty, plain when filled, and red when cleared again. */
  function checkName(open: () => unknown, empty = true, label = "Name") {
    open();
    expect(state(input(label)), "at the start").toEqual(empty ? RED : PLAIN);
    typeInto(label, "Payments");
    expect(state(input(label)), "when filled").toEqual(PLAIN);
    typeInto(label, "");
    expect(state(input(label)), "when cleared").toEqual(RED);
    typeInto(label, "  ");
    expect(state(input(label)), "when only blanks").toEqual(RED);
    typeInto(label, "Orders");
    expect(state(input(label)), "when filled again").toEqual(PLAIN);
  }

  it("a new project, folder, diagram, sketch and note", () => {
    checkName(() => new NewProjectModal(app(), vi.fn()).open());
    resetObsidianStandIn();
    checkName(() => new NewFolderModal(app(), [], vi.fn()).open());
    resetObsidianStandIn();
    checkName(() => new NewDiagramModal(app(), vi.fn()).open());
    resetObsidianStandIn();
    checkName(() => new NewSketchModal(app(), vi.fn()).open());
    resetObsidianStandIn();
    checkName(() => new NewNoteModal(app(), vi.fn()).open());
  });

  it("the details of a project, which start filled in", () => {
    checkName(() => new EditDetailsModal(app(), { name: "Ledger", description: "" }, vi.fn()).open(), false);
    resetObsidianStandIn();
    checkName(() => new InitProjectModal(app(), "Systems/Billing", vi.fn()).open(), false);
  });

  it("a project whose name starts empty is red until a name is typed, and a prefilled one is plain", () => {
    new EditDetailsModal(app(), { name: "", description: "" }, vi.fn()).open();
    expect(state(input("Name"))).toEqual(RED);
    resetObsidianStandIn();
    new EditDetailsModal(app(), { name: "Ledger", description: "" }, vi.fn()).open();
    expect(state(input("Name"))).toEqual(PLAIN);
  });

  it("a building block and a transition", () => {
    checkName(() => new BlockModal(app(), { mode: "add", block: newBlock({ name: "", kind: "Tier", responsibility: "" }, "b1"), kinds: ["Tier"], others: [], onsubmit: vi.fn() }).open());
    resetObsidianStandIn();
    checkName(() => new TransitionModal(app(), { mode: "add", transition: blankTransition([]), onsubmit: vi.fn() }).open());
  });

  it("a stencil's name and a named stencil group", () => {
    checkName(() => new StencilNameModal(app(), { title: "Save", label: "Name", value: "", submitText: "Save", onsubmit: vi.fn() }).open());
    resetObsidianStandIn();
    new StencilNameModal(app(), { title: "Rename", label: "Name", value: "Box", submitText: "Rename", onsubmit: vi.fn() }).open();
    expect(state(input("Name"))).toEqual(PLAIN);
    resetObsidianStandIn();
    checkName(() => new StencilGroupModal(app(), { title: "Add", groups: [], defaultGroup: "Shapes", askName: true, submitText: "Add", onsubmit: vi.fn() }).open());
  });

  it("leaves optional fields alone", () => {
    new NewProjectModal(app(), vi.fn()).open();
    expect(settingNamed("Description").textAreas[0].inputEl.classList.contains("ac-invalid")).toBe(false);
    resetObsidianStandIn();
    new StencilGroupModal(app(), { title: "Add", groups: [], defaultGroup: "Shapes", askName: true, submitText: "Add", onsubmit: vi.fn() }).open();
    expect(input("Group").classList.contains("ac-invalid")).toBe(false);
  });

  it("the characteristic search is red until a whole characteristic name is chosen or typed", () => {
    new AddCharacteristicModal(app(), CHARACTERISTICS.slice(0, 3), vi.fn()).open();
    const search = settingNamed("Characteristic").searches[0];
    expect(state(search.inputEl)).toEqual(RED);
    search.change(CHARACTERISTICS[0].name.slice(0, 3));
    expect(state(search.inputEl)).toEqual(RED);
    search.change(CHARACTERISTICS[0].name);
    expect(state(search.inputEl)).toEqual(PLAIN);
    search.clearButtonEl.click();
    return new Promise<void>((resolve) =>
      window.setTimeout(() => {
        expect(state(search.inputEl)).toEqual(RED);
        resolve();
      }, 5),
    );
  });
});

describe("fields that must hold a valid value, not just some value", () => {
  const app = (): App => makeApp().app;
  const input = (name: string, index = 0) => settingNamed(name).texts[index].inputEl as HTMLInputElement;
  const typeInto = (name: string, value: string, index = 0) => settingNamed(name).texts[index].change(value);

  it("a folder name is red for characters a folder cannot have, a leading or trailing dot, and the reserved name", () => {
    new NewFolderModal(app(), [], vi.fn()).open();
    for (const bad of ["a/b", "a:b", "a?", "#tag", ".hidden", "trailing.", "exports", "  "]) {
      typeInto("Name", bad);
      expect(state(input("Name")), bad).toEqual(RED);
    }
    for (const good of ["Payments", "Release 2.0", "Q2 plan"]) {
      typeInto("Name", good);
      expect(state(input("Name")), good).toEqual(PLAIN);
    }
  });

  it("a new folder starts inside the folder it was asked for, and at the top level when that folder is gone", () => {
    const onsubmit = vi.fn(async () => true);
    new NewFolderModal(app(), ["Payments", "Payments/Cards"], onsubmit, true, "Payments/Cards").open();
    expect(settingNamed("Inside").dropdowns[0].value).toBe("Payments/Cards");
    // "exports" is only reserved at the top level, and this starts inside a folder.
    typeInto("Name", "exports");
    expect(state(input("Name"))).toEqual(PLAIN);
    typeInto("Name", "Refunds");
    void settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Payments/Cards", "Refunds");
    resetObsidianStandIn();
    new NewFolderModal(app(), ["Payments"], vi.fn(), true, "Gone").open();
    expect(settingNamed("Inside").dropdowns[0].value).toBe("");
  });

  it("the reserved folder name is only red at the top level, and the field re-checks when the parent changes", () => {
    new NewFolderModal(app(), ["Payments"], vi.fn()).open();
    typeInto("Name", "exports");
    expect(state(input("Name"))).toEqual(RED);
    settingNamed("Inside").dropdowns[0].change("Payments");
    expect(state(input("Name"))).toEqual(PLAIN);
    settingNamed("Inside").dropdowns[0].change("");
    expect(state(input("Name"))).toEqual(RED);
  });

  it("a note name is red when nothing is left after the characters a file name cannot have, or it starts with a dot", () => {
    new NewNoteModal(app(), vi.fn()).open();
    for (const bad of ["", "/:*", "?#^", ".draft"]) {
      typeInto("Name", bad);
      expect(state(input("Name")), JSON.stringify(bad)).toEqual(RED);
    }
    for (const good of ["Platform sync", "a/b"]) {
      typeInto("Name", good);
      expect(state(input("Name")), good).toEqual(PLAIN);
    }
  });

  it("a stencil name is red when blank or longer than 80 characters", () => {
    new StencilNameModal(app(), { title: "Save", label: "Name", value: "", submitText: "Save", onsubmit: vi.fn() }).open();
    typeInto("Name", "x".repeat(81));
    expect(state(input("Name"))).toEqual(RED);
    typeInto("Name", "x".repeat(80));
    expect(state(input("Name"))).toEqual(PLAIN);
  });

  it("a stencil group is required too, and choosing an existing one makes it valid", () => {
    new StencilGroupModal(app(), { title: "Add", groups: ["Cloud"], defaultGroup: "", askName: false, submitText: "Add", onsubmit: vi.fn() }).open();
    expect(state(input("Group"))).toEqual(RED);
    settingNamed("Existing group").dropdowns[0].change("Cloud");
    expect(state(input("Group"))).toEqual(PLAIN);
    typeInto("Group", " ");
    expect(state(input("Group"))).toEqual(RED);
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

    it("the Kroki server accepts an empty value (the default) and an http or https address, and is red for anything else", () => {
      open();
      expect(state(input("Kroki server"))).toEqual(PLAIN);
      for (const bad of ["not a url", "ftp://kroki.io", "kroki.io"]) {
        typeInto("Kroki server", bad);
        expect(state(input("Kroki server")), bad).toEqual(RED);
      }
      for (const good of ["", "http://localhost:8000", "https://kroki.example.com/path/"]) {
        typeInto("Kroki server", good);
        expect(state(input("Kroki server")), JSON.stringify(good)).toEqual(PLAIN);
      }
    });

    it("the stencil folder is red when blank, absolute or holding a hidden or backslash part", () => {
      open();
      expect(state(input("Stencil folder"))).toEqual(PLAIN);
      for (const bad of ["", "/Stencils", ".hidden", "a/.b", "a\\b", "a//b"]) {
        typeInto("Stencil folder", bad);
        expect(state(input("Stencil folder")), JSON.stringify(bad)).toEqual(RED);
      }
      for (const good of ["Stencils", "Design/Stencils", "Stencils/"]) {
        typeInto("Stencil folder", good);
        expect(state(input("Stencil folder")), good).toEqual(PLAIN);
      }
    });

    it("the optional license key is never red", () => {
      open();
      expect(input("tldraw license key").classList.contains("ac-invalid")).toBe(false);
    });
  });
});
