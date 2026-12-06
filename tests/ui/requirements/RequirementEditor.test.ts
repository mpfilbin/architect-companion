// tests/ui/requirements/RequirementEditor.test.ts
// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import RequirementEditor from "../../../src/ui/requirements/RequirementEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";
import { navigationContext } from "../../../src/ui/navigation";
import { newQualityItem } from "../../../src/domain/quality";

beforeEach(() => resetObsidianStandIn());

const existing = { id: "REQ-001", statement: "Export CSV", type: "functional", priority: "must", source: "", status: "captured",
  acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "" };

async function setup(id: string, seed: { type: string; notes: string } | null = null, over: object = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/requirements/requirements.json", `${JSON.stringify({ items: [{ ...existing, ...over }] }, null, 2)}\n`);
  await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "Use Kafka"\n---\n');
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, id, seed, onclose: vi.fn(), onsaved: vi.fn() };
  return { env, project, props, target: render(RequirementEditor, props) };
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

const fileItems = (env: ReturnType<typeof makeApp>) => JSON.parse(env.vault.text("P/requirements/requirements.json")!).items;

describe("RequirementEditor", () => {
  it("creates a requirement, qualifying it when nothing is flagged", async () => {
    const { env, props, target } = await setup("");
    expect(target.querySelector("h2")?.textContent).toBe("New requirement");
    const save = target.querySelector<HTMLButtonElement>(".ac-save")!;
    expect(save.disabled).toBe(true);
    type(target.querySelector<HTMLTextAreaElement>("textarea[name=statement]")!, "Export invoices as CSV within 2 seconds");
    type(target.querySelector<HTMLInputElement>("input[name=source]")!, "Finance");
    type(target.querySelector<HTMLTextAreaElement>("textarea[name=acceptanceCriteria]")!, "Given an invoice…");
    click(save);
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("REQ-002"));
    expect(fileItems(env).find((i: { id: string }) => i.id === "REQ-002")).toMatchObject({ status: "qualified", source: "Finance" });
    expect(notices).toContain("Requirement saved");
  });

  it("keeps the status the user chose, instead of qualifying it on save", async () => {
    const { env, props, target } = await setup("");
    type(target.querySelector<HTMLTextAreaElement>("textarea[name=statement]")!, "Export invoices as CSV within 2 seconds");
    type(target.querySelector<HTMLInputElement>("input[name=source]")!, "Finance");
    type(target.querySelector<HTMLTextAreaElement>("textarea[name=acceptanceCriteria]")!, "Given an invoice…");
    const status = target.querySelector<HTMLSelectElement>("select[name=status]")!;
    status.value = "accepted";
    status.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalled());
    expect(fileItems(env).find((i: { id: string }) => i.id === "REQ-002").status).toBe("accepted");
  });

  it("keeps Rejected when the user rejects a requirement that would otherwise qualify", async () => {
    const { env, target } = await setup("REQ-001", null, { statement: "Export invoices as CSV within 2 seconds", source: "Finance", acceptanceCriteria: "Given an invoice…" });
    const status = target.querySelector<HTMLSelectElement>("select[name=status]")!;
    status.value = "rejected";
    status.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(fileItems(env)[0].status).toBe("rejected"));
  });

  it("keeps characteristics beyond the first when the first is changed, and says they are there", async () => {
    const { env, target } = await setup("REQ-001", null, { linkedCharacteristics: ["performance", "security", "cost"] });
    expect(target.querySelector(".ac-also-linked")?.textContent).toBe("Also linked: security, cost");
    const select = target.querySelector<HTMLSelectElement>("select[name=linkedCharacteristic]")!;
    select.value = "";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(fileItems(env)[0].linkedCharacteristics).toEqual(["security", "cost"]));
  });

  it("pre-fills type and notes from an elicitation capture", async () => {
    const { target } = await setup("", { type: "assumption", notes: "Who pays?" });
    expect(target.querySelector<HTMLSelectElement>("select[name=type]")!.value).toBe("assumption");
    expect(target.querySelector<HTMLSelectElement>("select[name=priority]")!.value).toBe("should");
    expect(target.querySelector<HTMLTextAreaElement>("textarea[name=notes]")!.value).toBe("Who pays?");
  });

  it("shows the first qualify issue and links decisions", async () => {
    const { env, target } = await setup("REQ-001");
    expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("Source is missing.");
    const link = target.querySelector<HTMLSelectElement>('select[aria-label="Link a decision"]')!;
    link.value = "0001";
    link.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(fileItems(env)[0].adrIds).toEqual(["0001"]));
  });

  it("deletes after confirmation", async () => {
    const { env, props, target } = await setup("REQ-001");
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals).toHaveLength(1);
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(fileItems(env)).toEqual([]);
  });

  it("closes when opened on a missing requirement", async () => {
    const { props } = await setup("REQ-404");
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(notices).toContain("That requirement no longer exists");
  });

  it("marks the statement red while it is blank, with no message under it", async () => {
    const { target } = await setup("");
    const statement = target.querySelector<HTMLTextAreaElement>("textarea[name=statement]")!;
    expect(statement.classList.contains("ac-invalid")).toBe(true);
    expect(target.textContent).not.toContain("Requirement statement is required");
    type(statement, "Export CSV");
    expect(statement.classList.contains("ac-invalid")).toBe(false);
  });

  it("gives two new requirements opened from the same snapshot different ids", async () => {
    const { env, props, target: first } = await setup("");
    const second = render(RequirementEditor, { ...props, onsaved: vi.fn() });
    type(first.querySelector<HTMLTextAreaElement>("textarea[name=statement]")!, "First");
    type(second.querySelector<HTMLTextAreaElement>("textarea[name=statement]")!, "Second");
    click(first.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("REQ-002"));
    click(second.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(fileItems(env)).toHaveLength(3));
    expect(fileItems(env).map((i: { id: string; statement: string }) => [i.id, i.statement])).toEqual([
      ["REQ-001", "Export CSV"],
      ["REQ-002", "First"],
      ["REQ-003", "Second"],
    ]);
  });

  it("labels every field in bold with a help icon", async () => {
    const { target } = await setup("");
    expectFieldsHelped(target, 9);
  });

  it("links the linked characteristic to its quality record", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/requirements/requirements.json", `${JSON.stringify({ items: [{ ...existing, linkedCharacteristics: ["q1"] }] }, null, 2)}\n`);
    await env.vault.seed("P/quality/characteristics.json", `${JSON.stringify({ items: [newQualityItem("performance", "q1")], tradeoffs: [] }, null, 2)}\n`);
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const navigate = vi.fn();
    const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, id: "REQ-001", seed: null, onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(RequirementEditor, props, navigationContext(navigate));
    click(target.querySelector<HTMLButtonElement>(".ac-open-link")!);
    expect(navigate).toHaveBeenCalledWith("quality", "q1");
  });
});
