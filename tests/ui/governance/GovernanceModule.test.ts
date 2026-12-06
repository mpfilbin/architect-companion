// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { blankReview } from "../../../src/domain/reviews";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import GovernanceModule from "../../../src/ui/governance/GovernanceModule.svelte";
import ReviewEditor from "../../../src/ui/governance/ReviewEditor.svelte";
import { navigationContext } from "../../../src/ui/navigation";
import { ProjectState } from "../../../src/ui/state";
import { expectFieldsHelped } from "../../support/field-help";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/governance/reviews.json";
const existing = { ...blankReview([]), name: "Payments split" };

async function project(items: unknown[]) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (items.length) await env.vault.seed(FILE, JSON.stringify({ items }));
  await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "Accept the old queue"\n---\n');
  await env.vault.seed("P/roadmap/roadmap.json", JSON.stringify({ transitions: [], workPackages: [{ id: "WP-001", name: "Split orders", status: "done" }] }));
  await env.vault.seed("P/architecture/system.json", JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: [{ id: "b1", name: "Orders", kind: "Service" }] }));
  const state = new ProjectState(await ProjectStore.open(env.app, "P"));
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const saved = () => JSON.parse(env.vault.text(FILE)!).items;
  return { env, state, host, saved };
}

async function editor(id: string, items: unknown[] = [existing], navigate = vi.fn()) {
  const env = await project(items);
  const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
  const target = render(ReviewEditor, props, navigationContext(navigate));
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

describe("GovernanceModule", () => {
  it("explains itself when there are no reviews, and starts a new one", async () => {
    const { state, host } = await project([]);
    const onroute = vi.fn();
    const target = render(GovernanceModule, { host, project: state, item: null, onroute });
    expect(target.querySelector("h2")?.textContent).toBe("Governance");
    expect(target.textContent).toContain("No compliance reviews yet");
    expect(target.querySelector(".ac-tab")).toBeNull();
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(onroute).toHaveBeenCalledWith("");
  });

  it("lists reviews with status and outcome, shows the outcome only once done, and opens one", async () => {
    const { state, host } = await project([
      { ...existing, workPackageIds: ["WP-001"], blockIds: ["b1"], reviewer: "Sam" },
      { ...existing, id: "REV-002", name: "Orders split", status: "done", outcome: "non-compliant", date: "2027-03-14" },
    ]);
    const onroute = vi.fn();
    const target = render(GovernanceModule, { host, project: state, item: null, onroute });
    expect(target.textContent).toContain("1 of 2 done · 1 non-compliant");
    const rows = [...target.querySelectorAll("tbody tr")];
    expect(rows[0].textContent).toContain("2 items reviewed · Sam");
    expect(rows[0].textContent).toContain("Planned");
    expect(rows[0].querySelector(".ac-badge")).toBeNull();
    expect(rows[1].querySelector(".ac-badge-red")?.textContent).toBe("Non-compliant");
    expect(rows[1].textContent).toContain("2027-03-14");
    click(rows[1] as HTMLElement);
    expect(onroute).toHaveBeenCalledWith("REV-002");
  });

  it("shows the editor for an open item", async () => {
    const { state, host } = await project([existing]);
    const target = render(GovernanceModule, { host, project: state, item: "REV-001", onroute: vi.fn() });
    expect(target.querySelector("h2")?.textContent).toBe("REV-001");
  });
});

describe("ReviewEditor", () => {
  it("creates a review once it has a name", async () => {
    const { target, type, save, props, saved } = await editor("");
    expect(target.querySelector("h2")?.textContent).toBe("New compliance review");
    expect(save().disabled).toBe(true);
    type("input[name=name]", "Orders split");
    click(save());
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("REV-002"));
    expect(saved()[1]).toMatchObject({ id: "REV-002", name: "Orders split", status: "planned", outcome: "not-assessed" });
    expect(notices).toContain("Review saved");
  });

  it("gives every field help", async () => {
    const { target, choose } = await editor("REV-001");
    choose("select[name=status]", "done");
    choose("select[name=outcome]", "departure");
    expectFieldsHelped(target, 11);
  });

  it("takes the date from a date field that opens its calendar when entered", async () => {
    const { target, type, save, saved } = await editor("REV-001");
    const input = target.querySelector<HTMLInputElement>("input[name=date]")!;
    expect(input.type).toBe("date");
    const showPicker = vi.fn();
    input.showPicker = showPicker;
    input.dispatchEvent(new FocusEvent("focus"));
    expect(showPicker).toHaveBeenCalledTimes(1);
    input.showPicker = () => {
      throw new DOMException("needs a user gesture", "NotAllowedError");
    };
    expect(() => input.dispatchEvent(new FocusEvent("focus"))).not.toThrow();
    type("input[name=date]", "2027-03-14");
    click(save());
    await vi.waitFor(() => expect(saved()[0].date).toBe("2027-03-14"));
  });

  it("works where the browser cannot open a calendar", async () => {
    const { target } = await editor("REV-001");
    const input = target.querySelector<HTMLInputElement>("input[name=date]")!;
    expect(input.showPicker).toBeUndefined();
    expect(() => input.dispatchEvent(new FocusEvent("focus"))).not.toThrow();
  });

  it("asks for the outcome only once the review is done, and warns when it is done without one", async () => {
    const { target, choose } = await editor("REV-001");
    expect(target.querySelector("select[name=outcome]")).toBeNull();
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
    choose("select[name=status]", "done");
    expect(target.querySelector("select[name=outcome]")).not.toBeNull();
    expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("choose an outcome");
    choose("select[name=outcome]", "compliant");
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
  });

  it("asks what differs only for a departure", async () => {
    const { target, choose, type, save, saved } = await editor("REV-001");
    choose("select[name=status]", "done");
    expect(target.querySelector("textarea[name=departure]")).toBeNull();
    choose("select[name=outcome]", "departure");
    type("textarea[name=departure]", "Old queue until Q3.");
    click(save());
    await vi.waitFor(() => expect(saved()[0]).toMatchObject({ status: "done", outcome: "departure", departure: "Old queue until Q3." }));
  });

  it("picks work packages and blocks, and keeps ids that have gone", async () => {
    const { target, save, saved } = await editor("REV-001", [{ ...existing, workPackageIds: ["WP-009"], blockIds: ["b9"] }]);
    const lists = [...target.querySelectorAll(".ac-toggle-list")];
    expect(lists[0].textContent).toContain("WP-001 Split orders");
    expect(lists[0].textContent).toContain("WP-009 (missing work package)");
    expect(lists[1].textContent).toContain("Orders");
    expect(lists[1].textContent).toContain("b9 (missing block)");
    const boxes = (list: Element) => [...list.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    boxes(lists[0])[0].click();
    boxes(lists[1])[0].click();
    flushSync();
    click(save());
    await vi.waitFor(() => expect(saved()[0].workPackageIds).toEqual(["WP-009", "WP-001"]));
    expect(saved()[0].blockIds).toEqual(["b9", "b1"]);
  });

  it("links the decision that records a departure, and opens it", async () => {
    const { target, choose, save, saved, navigate } = await editor("REV-001");
    choose('select[aria-label="Link an item"]', "decision:0001");
    click([...target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0]);
    expect(navigate).toHaveBeenCalledWith("decisions", "0001-a.md");
    click(save());
    await vi.waitFor(() => expect(saved()[0].links).toEqual([{ kind: "decision", id: "0001" }]));
  });

  it("deletes after confirmation", async () => {
    const { target, props, saved } = await editor("REV-001");
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this review?");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(saved()).toEqual([]);
  });
});
