// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { blankChangeRequest } from "../../../src/domain/change-requests";
import { blankReview } from "../../../src/domain/reviews";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import GovernanceModule from "../../../src/ui/governance/GovernanceModule.svelte";
import ChangeEditor from "../../../src/ui/governance/ChangeEditor.svelte";
import ReviewEditor from "../../../src/ui/governance/ReviewEditor.svelte";
import { navigationContext } from "../../../src/ui/navigation";
import { ProjectState } from "../../../src/ui/state";
import { expectFieldsHelped } from "../../support/field-help";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/governance/reviews.json";
const CHANGES = "P/governance/change-requests.json";
const request = { ...blankChangeRequest([]), name: "Second provider" };
const existing = { ...blankReview([]), name: "Payments split" };

async function project(items: unknown[], changes: unknown[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (items.length) await env.vault.seed(FILE, JSON.stringify({ items }));
  if (changes.length) await env.vault.seed(CHANGES, JSON.stringify({ items: changes }));
  await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "Accept the old queue"\n---\n');
  await env.vault.seed("P/roadmap/roadmap.json", JSON.stringify({ transitions: [], workPackages: [{ id: "WP-001", name: "Split orders", status: "done" }] }));
  await env.vault.seed("P/architecture/system.json", JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: [{ id: "b1", name: "Orders", kind: "Service" }] }));
  const state = new ProjectState(await ProjectStore.open(env.app, "P"));
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const saved = () => JSON.parse(env.vault.text(FILE)!).items;
  const savedChanges = () => JSON.parse(env.vault.text(CHANGES)!).items;
  return { env, state, host, saved, savedChanges };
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
    const target = render(GovernanceModule, { host, project: state, item: null, tab: null, onroute });
    expect(target.querySelector("h2")?.textContent).toBe("Governance");
    expect(target.textContent).toContain("No compliance reviews yet");
    expect(target.querySelector(".ac-add")?.textContent).toBe("Add compliance review");
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(onroute).toHaveBeenCalledWith("", "reviews");
  });

  it("lists reviews with status and outcome, shows the outcome only once done, and opens one", async () => {
    const { state, host } = await project([
      { ...existing, workPackageIds: ["WP-001"], blockIds: ["b1"], reviewer: "Sam" },
      { ...existing, id: "REV-002", name: "Orders split", status: "done", outcome: "non-compliant", date: "2027-03-14" },
    ]);
    const onroute = vi.fn();
    const target = render(GovernanceModule, { host, project: state, item: null, tab: null, onroute });
    expect(target.textContent).toContain("1 of 2 done · 1 non-compliant");
    const rows = [...target.querySelectorAll("tbody tr")];
    expect(rows[0].textContent).toContain("2 items reviewed · Sam");
    expect(rows[0].textContent).toContain("Planned");
    expect(rows[0].querySelector(".ac-badge")).toBeNull();
    expect(rows[1].querySelector(".ac-badge-red")?.textContent).toBe("Non-compliant");
    expect(rows[1].textContent).toContain("2027-03-14");
    click(rows[1] as HTMLElement);
    expect(onroute).toHaveBeenCalledWith("REV-002", "reviews");
  });

  it("shows the editor for an open item", async () => {
    const { state, host } = await project([existing]);
    const target = render(GovernanceModule, { host, project: state, item: "REV-001", tab: "reviews", onroute: vi.fn() });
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

  it("asks for the outcome only once the review is done, which is then required", async () => {
    const { target, choose, type, save } = await editor("REV-001");
    expect(target.querySelector("select[name=outcome]")).toBeNull();
    type("input[name=name]", "Orders split");
    expect(save().disabled).toBe(false);
    choose("select[name=status]", "done");
    const outcome = target.querySelector<HTMLSelectElement>("select[name=outcome]")!;
    expect(outcome).not.toBeNull();
    expect([outcome.classList.contains("ac-invalid"), outcome.getAttribute("aria-invalid")]).toEqual([true, "true"]);
    expect(save().disabled).toBe(true);
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
    choose("select[name=outcome]", "compliant");
    expect([outcome.classList.contains("ac-invalid"), outcome.getAttribute("aria-invalid")]).toEqual([false, "false"]);
    expect(save().disabled).toBe(false);
  });

  it("makes the departure required for a done review with that outcome, and nothing else", async () => {
    const { target, choose, type, save } = await editor("REV-001");
    choose("select[name=status]", "done");
    choose("select[name=outcome]", "departure");
    const departure = target.querySelector<HTMLTextAreaElement>("textarea[name=departure]")!;
    expect(departure.classList.contains("ac-invalid")).toBe(true);
    expect(save().disabled).toBe(true);
    type("textarea[name=departure]", "Old queue until Q3.");
    expect(departure.classList.contains("ac-invalid")).toBe(false);
    expect(save().disabled).toBe(false);
    choose("select[name=outcome]", "non-compliant");
    expect(save().disabled).toBe(false);
    for (const field of ["findings", "notes"]) {
      expect(target.querySelector(`textarea[name=${field}]`)!.classList.contains("ac-invalid"), field).toBe(false);
    }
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

describe("GovernanceModule tabs", () => {
  const tabLabels = (target: HTMLElement) => [...target.querySelectorAll(".ac-tab")].map((t) => t.textContent?.trim());

  it("has a tab for the reviews and one for the change requests, opening on the reviews", async () => {
    const { state, host } = await project([]);
    const onroute = vi.fn();
    const target = render(GovernanceModule, { host, project: state, item: null, tab: null, onroute });
    expect(tabLabels(target)).toEqual(["Compliance reviews", "Change requests"]);
    expect(target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Compliance reviews");
    click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
    expect(onroute).toHaveBeenCalledWith(null, "changes");
  });

  it("treats a tab it does not know as the reviews", async () => {
    const { state, host } = await project([]);
    const target = render(GovernanceModule, { host, project: state, item: null, tab: "other", onroute: vi.fn() });
    expect(target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Compliance reviews");
  });

  it("explains itself when there are no change requests, and starts a new one on that tab", async () => {
    const { state, host } = await project([]);
    const onroute = vi.fn();
    const target = render(GovernanceModule, { host, project: state, item: null, tab: "changes", onroute });
    expect(target.querySelector(".ac-tab.is-active")?.textContent?.trim()).toBe("Change requests");
    expect(target.textContent).toContain("No change requests yet");
    expect(target.querySelector(".ac-add")?.textContent).toBe("Add change request");
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(onroute).toHaveBeenCalledWith("", "changes");
  });

  it("lists change requests with status, assessment and what they affect, and opens one", async () => {
    const { state, host } = await project([], [
      { ...request, workPackageIds: ["WP-001"], blockIds: ["b1"], source: "Finance" },
      { ...request, id: "CHG-002", name: "Retire the queue", status: "approved", assessment: "re-architecting", raisedOn: "2027-03-14" },
      { ...request, id: "CHG-003", name: "Old", status: "implemented" },
    ]);
    const onroute = vi.fn();
    const target = render(GovernanceModule, { host, project: state, item: null, tab: "changes", onroute });
    expect(target.textContent).toContain("2 of 3 open");
    const rows = [...target.querySelectorAll("tbody tr")];
    expect(rows[0].textContent).toContain("2 items affected · Finance");
    expect(rows[0].textContent).toContain("Not assessed");
    expect(rows[1].querySelector(".ac-badge-yellow")?.textContent).toBe("Approved");
    expect(rows[1].textContent).toContain("Re-architecting");
    expect(rows[1].textContent).toContain("2027-03-14");
    expect(rows[2].querySelector(".ac-badge-green")?.textContent).toBe("Implemented");
    click(rows[1] as HTMLElement);
    expect(onroute).toHaveBeenCalledWith("CHG-002", "changes");
  });

  it("shows the change request editor for an open item on that tab", async () => {
    const { state, host } = await project([], [request]);
    const target = render(GovernanceModule, { host, project: state, item: "CHG-001", tab: "changes", onroute: vi.fn() });
    expect(target.querySelector("h2")?.textContent).toBe("CHG-001");
    expect(target.querySelector("input[name=raisedOn]")).not.toBeNull();
  });

  it("returns to the tab an editor was opened from", async () => {
    const { state, host } = await project([], [request]);
    const onroute = vi.fn();
    const target = render(GovernanceModule, { host, project: state, item: "CHG-001", tab: "changes", onroute });
    click(target.querySelector<HTMLButtonElement>('button[aria-label="All change requests"]')!);
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null, "changes"));
  });
});

describe("ChangeEditor", () => {
  async function changeEditor(id: string, changes: unknown[] = [request], navigate = vi.fn()) {
    const env = await project([{ ...existing, name: "Payments split" }], changes);
    const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(ChangeEditor, props, navigationContext(navigate));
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

  it("creates a change request once it has a name", async () => {
    const { target, type, save, props, savedChanges } = await changeEditor("");
    expect(target.querySelector("h2")?.textContent).toBe("New change request");
    expect(save().disabled).toBe(true);
    type("input[name=name]", "Retire the queue");
    click(save());
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("CHG-002"));
    expect(savedChanges()[1]).toMatchObject({ id: "CHG-002", name: "Retire the queue", status: "raised", assessment: "not-assessed" });
    expect(notices).toContain("Change request saved");
  });

  it("gives every field help", async () => {
    const { target } = await changeEditor("CHG-001");
    expectFieldsHelped(target, 12);
  });

  it("warns when a request has moved on without an assessment", async () => {
    const { target, choose } = await changeEditor("CHG-001");
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
    choose("select[name=status]", "assessed");
    expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("choose an assessment");
    choose("select[name=assessment]", "re-architecting");
    expect(target.querySelector(".ac-callout-orange")).toBeNull();
  });

  it("describes each assessment, and saves the choice", async () => {
    const { target, choose, save, savedChanges } = await changeEditor("CHG-001");
    const labels = [...target.querySelectorAll<HTMLOptionElement>("select[name=assessment] option")].map((o) => o.textContent);
    expect(labels).toEqual([
      "Not assessed: Nobody has judged how big it is yet.",
      "Simplification: A small change inside the current architecture.",
      "Incremental: Needs work, such as a work package, but no new cycle.",
      "Re-architecting: Needs a new ADM cycle.",
    ]);
    choose("select[name=assessment]", "incremental");
    click(save());
    await vi.waitFor(() => expect(savedChanges()[0].assessment).toBe("incremental"));
  });

  it("takes the raised date from the shared date field", async () => {
    const { target, type, save, savedChanges } = await changeEditor("CHG-001");
    const input = target.querySelector<HTMLInputElement>("input[name=raisedOn]")!;
    expect(input.type).toBe("date");
    const showPicker = vi.fn();
    input.showPicker = showPicker;
    input.dispatchEvent(new FocusEvent("focus"));
    expect(showPicker).toHaveBeenCalledTimes(1);
    type("input[name=raisedOn]", "2027-03-14");
    click(save());
    await vi.waitFor(() => expect(savedChanges()[0].raisedOn).toBe("2027-03-14"));
  });

  it("picks reviews, work packages and blocks, and keeps ids that have gone", async () => {
    const { target, save, savedChanges } = await changeEditor("CHG-001", [{ ...request, reviewIds: ["REV-009"], workPackageIds: ["WP-009"], blockIds: ["b9"] }]);
    const lists = [...target.querySelectorAll(".ac-toggle-list")];
    expect(lists[0].textContent).toContain("REV-001 Payments split");
    expect(lists[0].textContent).toContain("REV-009 (missing review)");
    expect(lists[1].textContent).toContain("WP-001 Split orders");
    expect(lists[1].textContent).toContain("WP-009 (missing work package)");
    expect(lists[2].textContent).toContain("Orders");
    expect(lists[2].textContent).toContain("b9 (missing block)");
    const boxes = (list: Element) => [...list.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    boxes(lists[0])[0].click();
    boxes(lists[1])[0].click();
    boxes(lists[2])[0].click();
    flushSync();
    click(save());
    await vi.waitFor(() => expect(savedChanges()[0].reviewIds).toEqual(["REV-009", "REV-001"]));
    expect(savedChanges()[0].workPackageIds).toEqual(["WP-009", "WP-001"]);
    expect(savedChanges()[0].blockIds).toEqual(["b9", "b1"]);
  });

  it("links the decision it produces, and opens it", async () => {
    const { target, choose, save, savedChanges, navigate } = await changeEditor("CHG-001");
    choose('select[aria-label="Link an item"]', "decision:0001");
    click([...target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0]);
    expect(navigate).toHaveBeenCalledWith("decisions", "0001-a.md");
    click(save());
    await vi.waitFor(() => expect(savedChanges()[0].links).toEqual([{ kind: "decision", id: "0001" }]));
  });

  it("deletes after confirmation", async () => {
    const { target, props, savedChanges } = await changeEditor("CHG-001");
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Delete this change request?");
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(savedChanges()).toEqual([]);
  });
});
