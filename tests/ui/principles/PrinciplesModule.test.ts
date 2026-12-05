// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { blankPrinciple } from "../../../src/domain/principles";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { navigationContext } from "../../../src/ui/navigation";
import PrincipleEditor from "../../../src/ui/principles/PrincipleEditor.svelte";
import PrinciplesModule from "../../../src/ui/principles/PrinciplesModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { expectFieldsHelped } from "../../support/field-help";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/principles/principles.json";
const existing = { ...blankPrinciple([]), name: "Buy before build", statement: "Prefer products.", category: "technology" as const };

async function project(items: unknown[]) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (items.length) await env.vault.seed(FILE, JSON.stringify({ items }));
  await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "Use Kafka"\n---\n');
  const state = new ProjectState(await ProjectStore.open(env.app, "P"));
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const saved = () => JSON.parse(env.vault.text(FILE)!).items;
  return { env, state, host, saved };
}

async function editor(id: string, items: unknown[] = [existing], navigate = vi.fn()) {
  const env = await project(items);
  const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
  const target = render(PrincipleEditor, props, navigationContext(navigate));
  const type = (selector: string, value: string) => {
    const el = target.querySelector<HTMLInputElement>(selector)!;
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
  };
  const choose = (selector: string, value: string) => {
    const el = target.querySelector<HTMLSelectElement>(selector)!;
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
  };
  const save = () => target.querySelector<HTMLButtonElement>(".ac-save")!;
  return { ...env, props, target, type, choose, save, navigate };
}

describe("PrinciplesModule", () => {
  it("explains itself when there are none, and starts a new one", async () => {
    const { state, host } = await project([]);
    const onroute = vi.fn();
    const target = render(PrinciplesModule, { host, project: state, item: null, onroute });
    expect(target.textContent).toContain("No principles yet");
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(onroute).toHaveBeenCalledWith("");
  });

  it("lists principles with category and status, and opens one", async () => {
    const { state, host } = await project([existing, { ...existing, id: "PRN-002", name: "Data has one owner", status: "accepted" }]);
    const onroute = vi.fn();
    const target = render(PrinciplesModule, { host, project: state, item: null, onroute });
    expect(target.textContent).toContain("1 of 2 accepted");
    const rows = [...target.querySelectorAll("tbody tr")];
    expect(rows[0].textContent).toContain("Buy before build");
    expect(rows[0].textContent).toContain("Technology");
    expect(rows[1].textContent).toContain("Accepted");
    click(rows[1] as HTMLElement);
    expect(onroute).toHaveBeenCalledWith("PRN-002");
  });
});

describe("PrincipleEditor", () => {
  it("creates a principle once it has a name and a statement", async () => {
    const { target, type, save, props, saved } = await editor("");
    expect(target.querySelector("h2")?.textContent).toBe("New principle");
    expect(save().disabled).toBe(true);
    type("input[name=name]", "Data has one owner");
    expect(save().disabled).toBe(true);
    type("textarea[name=statement]", "Each dataset has an accountable team.");
    click(save());
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("PRN-002"));
    expect(saved()[1]).toMatchObject({ id: "PRN-002", name: "Data has one owner", status: "proposed" });
    expect(notices).toContain("Principle saved");
  });

  it("gives every field help", async () => {
    const { target } = await editor("PRN-001");
    expectFieldsHelped(target, 9);
  });

  it("warns that an accepted principle should explain itself", async () => {
    const { target, choose } = await editor("PRN-001");
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
    choose("select[name=status]", "accepted");
    expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("why it holds");
  });

  it("links and unlinks decisions, and opens a linked one", async () => {
    const { target, choose, save, saved, navigate } = await editor("PRN-001");
    choose('select[aria-label="Link a decision"]', "decision:0001");
    const open = [...target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0];
    expect(open.textContent).toBe("0001 Use Kafka");
    click(open);
    expect(navigate).toHaveBeenCalledWith("decisions", "0001-a.md");
    expect(target.querySelector<HTMLSelectElement>('select[aria-label="Link a decision"]')!.disabled).toBe(true);
    click(save());
    await vi.waitFor(() => expect(saved()[0].links).toEqual([{ kind: "decision", id: "0001" }]));
    click(target.querySelector<HTMLButtonElement>('button[aria-label="Unlink decision 0001"]')!);
    await vi.waitFor(() => expect(save().disabled).toBe(false));
    click(save());
    await vi.waitFor(() => expect(saved()[0].links).toEqual([]));
  });

  it("marks a missing decision, and keeps links it cannot show", async () => {
    const links = [{ kind: "decision", id: "0009" }, { kind: "stakeholder", id: "STK-001" }];
    const { target, type, save, saved } = await editor("PRN-001", [{ ...existing, links }]);
    expect(target.querySelector(".ac-links")?.textContent).toContain("0009 (missing decision)");
    expect(target.querySelector(".ac-links")?.textContent).not.toContain("STK-001");
    type("textarea[name=notes]", "edited");
    click(save());
    await vi.waitFor(() => expect(saved()[0].notes).toBe("edited"));
    expect(saved()[0].links).toEqual(links);
  });

  it("deletes after confirmation", async () => {
    const { target, props, saved } = await editor("PRN-001");
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this principle?");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(saved()).toEqual([]);
  });
});
