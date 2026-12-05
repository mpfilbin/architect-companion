// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { blankStakeholder } from "../../../src/domain/stakeholders";
import { blankVision } from "../../../src/domain/vision";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { navigationContext } from "../../../src/ui/navigation";
import { ProjectState } from "../../../src/ui/state";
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
  const state = new ProjectState(await ProjectStore.open(env.app, "P"));
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const read = (path: string) => JSON.parse(env.vault.text(path)!);
  return { env, state, host, read };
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

describe("VisionModule", () => {
  const mountModule = async (files = {}, tab: string | null = null, item: string | null = null) => {
    const env = await project(files);
    const onroute = vi.fn();
    const target = render(VisionModule, { host: env.host, project: env.state, item, tab, onroute });
    return { ...env, onroute, target };
  };

  it("opens on the vision, and switches to stakeholders with a tab", async () => {
    const { target, onroute } = await mountModule();
    expect(target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Vision and scope");
    expect(target.querySelector(".ac-add")).toBeNull();
    click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
    expect(onroute).toHaveBeenCalledWith(null, "stakeholders");
  });

  it("explains an empty register and starts a new stakeholder", async () => {
    const { target, onroute } = await mountModule({}, "stakeholders");
    expect(target.textContent).toContain("No stakeholders yet");
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(onroute).toHaveBeenCalledWith("", "stakeholders");
  });

  const register = [
    stakeholder({ id: "STK-001", name: "Clerk", role: "User", influence: "low", interest: "high" }),
    stakeholder({ id: "STK-002", name: "CFO", role: "Sponsor", influence: "high", interest: "low", concerns: "Cost" }),
    stakeholder({ id: "STK-003", name: "COO", influence: "high", interest: "low", concerns: "Uptime" }),
  ];
  const names = (target: HTMLElement) => [...target.querySelectorAll("tbody tr")].map((row) => row.querySelector(".ac-link")!.textContent);

  it("lists the most influential first and opens one", async () => {
    const { target, onroute } = await mountModule({ stakeholders: register }, "stakeholders");
    expect(target.querySelector(".ac-module-header")?.textContent).toContain("3 stakeholders, 2 high influence");
    expect(names(target)).toEqual(["CFO", "COO", "Clerk"]);
    click(target.querySelectorAll<HTMLElement>("tbody tr")[2]);
    expect(onroute).toHaveBeenCalledWith("STK-001", "stakeholders");
  });

  it("filters the register from the grid, and shows everyone again", async () => {
    const { target } = await mountModule({ stakeholders: register }, "stakeholders");
    const cell = (influence: string, interest: string) => target.querySelector<HTMLButtonElement>(`.ac-heat-cell[data-influence=${influence}][data-interest=${interest}]`)!;
    expect(cell("high", "low").textContent?.trim()).toBe("2");
    expect(cell("high", "low").getAttribute("aria-label")).toBe("Influence High, interest Low: 2 stakeholders");
    expect(cell("medium", "medium").disabled).toBe(true);
    click(cell("low", "high"));
    expect(names(target)).toEqual(["Clerk"]);
    expect(target.querySelector(".ac-project-row")?.textContent).toContain("Low influence and High interest");
    click(cell("high", "low"));
    expect(names(target)).toEqual(["CFO", "COO"]);
    click(cell("high", "low")); // the same cell again
    expect(names(target)).toHaveLength(3);
    click(cell("low", "high"));
    click(target.querySelector<HTMLButtonElement>(".ac-clear-filter")!);
    expect(names(target)).toHaveLength(3);
    expect(target.querySelector(".ac-project-row")).toBeNull();
  });

  it("opens the stakeholder editor for an item", async () => {
    const { target } = await mountModule({ stakeholders: register }, "stakeholders", "STK-002");
    expect(target.querySelector("h2")?.textContent).toBe("STK-002");
    expect(target.querySelector<HTMLInputElement>("input[name=name]")!.value).toBe("CFO");
  });
});

describe("the vision and scope tab", () => {
  const mountTab = async (files = {}) => {
    const env = await project(files);
    const target = render(VisionModule, { host: env.host, project: env.state, item: null, tab: "vision", onroute: vi.fn() });
    return { ...env, target, save: () => target.querySelector<HTMLButtonElement>(".ac-save")! };
  };

  it("saves the vision, creating the file", async () => {
    const { target, save, read, env } = await mountTab();
    expect(save().disabled).toBe(true);
    expectFieldsHelped(target, 6);
    typeInto(target, "textarea[name=vision]", "One ledger for all.");
    click(target.querySelector<HTMLButtonElement>('button[aria-label="Add in-scope item"]')!);
    typeInto(target, "input[name=inScope]", "Finance systems");
    click(save());
    await vi.waitFor(() => expect(notices).toContain("Vision saved"));
    expect(read(VISION)).toMatchObject({ vision: "One ledger for all.", inScope: ["Finance systems"], goals: [], status: "draft" });
    expect(env.vault.text(VISION)).toBeDefined();
    expect(save().disabled).toBe(true);
  });

  it("asks who approved it, and records today when no date is given", async () => {
    const { target, save, read } = await mountTab({ vision: { ...blankVision(), vision: "V" } });
    expect(target.querySelector("input[name=approvedBy]")).toBeNull();
    choose(target, "select[name=status]", "approved");
    expectFieldsHelped(target, 8);
    typeInto(target, "input[name=approvedBy]", "The board");
    click(save());
    await vi.waitFor(() => expect(read(VISION).status).toBe("approved"));
    expect(read(VISION).approvedBy).toBe("The board");
    expect(read(VISION).approvedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(target.querySelector<HTMLInputElement>("input[name=approvedOn]")!.value).toBe(read(VISION).approvedOn);
  });

  it("keeps a date that was entered", async () => {
    const { target, save, read } = await mountTab();
    choose(target, "select[name=status]", "approved");
    typeInto(target, "input[name=approvedOn]", "2026-03-01");
    click(save());
    await vi.waitFor(() => expect(read(VISION).approvedOn).toBe("2026-03-01"));
  });

  it("offers a reload when the file changes on disk under unsaved edits", async () => {
    const { target, env, state } = await mountTab({ vision: { ...blankVision(), vision: "Old" } });
    click(target.querySelector<HTMLButtonElement>('button[aria-label="Add goal"]')!);
    typeInto(target, "input[name=goals]", "Mine");
    await env.vault.seed(VISION, JSON.stringify({ ...blankVision(), vision: "Changed elsewhere" }));
    await state.reload();
    flushSync();
    expect(target.querySelector(".ac-banner")?.textContent).toContain("changed on disk");
    click(target.querySelector<HTMLButtonElement>(".ac-reload")!);
    expect(target.querySelector<HTMLTextAreaElement>("textarea[name=vision]")!.value).toBe("Changed elsewhere");
    expect(target.querySelector("input[name=goals]")).toBeNull();
  });
});

describe("StakeholderEditor", () => {
  async function editor(id: string, items: unknown[] = [stakeholder({ id: "STK-001" })], navigate = vi.fn()) {
    const env = await project({ stakeholders: items });
    const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(StakeholderEditor, props, navigationContext(navigate));
    return { ...env, props, target, navigate, save: () => target.querySelector<HTMLButtonElement>(".ac-save")! };
  }

  it("creates a stakeholder once it has a name", async () => {
    const { target, save, props, read } = await editor("");
    expect(target.querySelector("h2")?.textContent).toBe("New stakeholder");
    expect(save().disabled).toBe(true);
    typeInto(target, "input[name=name]", "Operations");
    choose(target, "select[name=influence]", "high");
    click(save());
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("STK-002"));
    expect(read(STAKEHOLDERS).items[1]).toMatchObject({ id: "STK-002", name: "Operations", influence: "high", interest: "medium" });
    expect(notices).toContain("Stakeholder saved");
  });

  it("gives every field help", async () => {
    const { target } = await editor("STK-001");
    expectFieldsHelped(target, 7);
  });

  it("warns about a high-influence stakeholder with no concerns", async () => {
    const { target } = await editor("STK-001");
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
    choose(target, "select[name=influence]", "high");
    expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("concerns written down");
    typeInto(target, "textarea[name=concerns]", "Audit trail");
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
  });

  it("links requirements, marks a missing one, and keeps links it cannot show", async () => {
    const links = [{ kind: "requirement", id: "REQ-009" }, { kind: "goal", id: "G1" }];
    const { target, save, read, navigate } = await editor("STK-001", [stakeholder({ id: "STK-001", links })]);
    expect(target.querySelector(".ac-links")?.textContent).toContain("REQ-009 (missing requirement)");
    expect(target.querySelector(".ac-links")?.textContent).not.toContain("G1");
    choose(target, 'select[aria-label="Link an item"]', "requirement:REQ-001");
    const open = [...target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0];
    expect(open.textContent).toBe("REQ-001 Export CSV");
    click(open);
    expect(navigate).toHaveBeenCalledWith("requirements", "REQ-001");
    click(save());
    await vi.waitFor(() => expect(read(STAKEHOLDERS).items[0].links).toHaveLength(3));
    expect(read(STAKEHOLDERS).items[0].links).toEqual([...links, { kind: "requirement", id: "REQ-001" }]);
  });

  it("deletes after confirmation", async () => {
    const { target, props, read } = await editor("STK-001");
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this stakeholder?");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(read(STAKEHOLDERS).items).toEqual([]);
  });
});
