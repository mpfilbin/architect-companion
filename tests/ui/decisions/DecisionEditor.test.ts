// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import DecisionEditor from "../../../src/ui/decisions/DecisionEditor.svelte";
import { NavigationGuard } from "../../../src/ui/navigation-guard";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";
import { navigationContext } from "../../../src/ui/navigation";

beforeEach(() => resetObsidianStandIn());

const ADR = '---\nid: "0001"\ntitle: "Use Kafka"\nstatus: proposed\ndate: 2026-01-01\nsupersedes: ""\nsupersededBy: ""\ntags: []\n---\n\n## Context\n\nOld context\n';

async function setup(fileName: string) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/decisions/0001-use-kafka.md", ADR);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard() }, project, fileName, onclose: vi.fn(), onsaved: vi.fn() };
  const target = render(DecisionEditor, props);
  return { env, project, props, target };
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("input"));
  flushSync();
}

describe("DecisionEditor", () => {
  it("creates a new decision and reports its file name", async () => {
    const { env, props, target } = await setup("");
    type(target.querySelector<HTMLInputElement>("input[name=title]")!, "Use Postgres");
    type(target.querySelector<HTMLInputElement>("input[name=tags]")!, "data, storage");
    type(target.querySelector<HTMLTextAreaElement>("textarea[name=decision]")!, "Postgres 16");
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("0002-use-postgres.md"));
    const text = env.vault.text("P/decisions/0002-use-postgres.md")!;
    expect(text).toContain('tags: ["data", "storage"]');
    expect(text).toContain("## Decision\n\nPostgres 16\n");
    expect(notices).toContain("Decision saved");
  });

  it("registers unsaved edits with the guard and keeps them when the back button closes", async () => {
    const { props, target } = await setup("0001-use-kafka.md");
    const guard = props.host.guard;
    expect(guard.hasUnsavedChanges()).toBe(false);
    type(target.querySelector<HTMLInputElement>("input[name=tags]")!, "data");
    expect(guard.hasUnsavedChanges()).toBe(true);
    click(target.querySelector<HTMLButtonElement>("[aria-label='All decisions']")!);
    expect(props.onclose).toHaveBeenCalledTimes(1);
    expect(guard.hasUnsavedChanges()).toBe(true); // back button leaves the question to the guard
  });

  it("does not count other spacing of the same tags as a change", async () => {
    const { props, target } = await setup("0001-use-kafka.md");
    const tags = target.querySelector<HTMLInputElement>("input[name=tags]")!;
    type(tags, "a, b");
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(notices).toContain("Decision saved"));
    expect(props.host.guard.hasUnsavedChanges()).toBe(false);
    type(tags, "a,b,");
    expect(props.host.guard.hasUnsavedChanges()).toBe(false);
    type(tags, "a, c");
    expect(props.host.guard.hasUnsavedChanges()).toBe(true);
  });

  it("keeps what was typed while the save was running", async () => {
    const { env, props, target } = await setup("0001-use-kafka.md");
    const context = target.querySelector<HTMLTextAreaElement>("textarea[name=context]")!;
    type(context, "Saved context");
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const real = env.app.vault.process.bind(env.app.vault);
    env.app.vault.process = (async (file: { path: string }, fn: (data: string) => string) => {
      await gate;
      return real(file as never, fn);
    }) as never;
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    type(context, "Saved context, and more typed during the save");
    release();
    await vi.waitFor(() => expect(notices).toContain("Decision saved"));
    expect(env.vault.text("P/decisions/0001-use-kafka.md")).toContain("Saved context\n");
    expect(context.value).toBe("Saved context, and more typed during the save");
    expect(props.host.guard.hasUnsavedChanges()).toBe(true);
  });

  it("reports no unsaved changes after a confirmed delete", async () => {
    const { props, target } = await setup("0001-use-kafka.md");
    const guard = props.host.guard;
    type(target.querySelector<HTMLInputElement>("input[name=tags]")!, "data");
    expect(guard.hasUnsavedChanges()).toBe(true);
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(guard.hasUnsavedChanges()).toBe(false);
  });

  it("a new, untouched decision has no unsaved changes", async () => {
    const { props } = await setup("");
    expect(props.host.guard.hasUnsavedChanges()).toBe(false);
  });

  it("does not offer Save for a decision with no title", async () => {
    const { target } = await setup("");
    const save = target.querySelector<HTMLButtonElement>(".ac-save")!;
    expect(save.disabled).toBe(true);
    type(target.querySelector<HTMLInputElement>("input[name=title]")!, "Use Kafka");
    flushSync();
    expect(save.disabled).toBe(false);
    type(target.querySelector<HTMLInputElement>("input[name=title]")!, "   ");
    flushSync();
    expect(save.disabled).toBe(true);
  });

  it("edits an existing decision in place", async () => {
    const { env, target } = await setup("0001-use-kafka.md");
    expect(target.querySelector<HTMLInputElement>("input[name=title]")!.value).toBe("Use Kafka");
    type(target.querySelector<HTMLTextAreaElement>("textarea[name=context]")!, "New context");
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(env.vault.text("P/decisions/0001-use-kafka.md")).toContain("## Context\n\nNew context\n"));
  });

  it("reloads silently when clean and asks when dirty", async () => {
    const { env, project, target } = await setup("0001-use-kafka.md");
    await env.vault.seed("P/decisions/0001-use-kafka.md", ADR.replace("Old context", "External 1"));
    await project.reload();
    flushSync();
    expect(target.querySelector<HTMLTextAreaElement>("textarea[name=context]")!.value).toBe("External 1");
    expect(target.querySelector(".ac-banner")).toBeNull();

    type(target.querySelector<HTMLTextAreaElement>("textarea[name=context]")!, "Mine");
    await env.vault.seed("P/decisions/0001-use-kafka.md", ADR.replace("Old context", "External 2"));
    await project.reload();
    flushSync();
    expect(target.querySelector(".ac-banner")).not.toBeNull();

    click(target.querySelector<HTMLButtonElement>(".ac-keep")!);
    expect(target.querySelector(".ac-banner")).toBeNull();
    expect(target.querySelector<HTMLTextAreaElement>("textarea[name=context]")!.value).toBe("Mine");

    await env.vault.seed("P/decisions/0001-use-kafka.md", ADR.replace("Old context", "External 3"));
    await project.reload();
    flushSync();
    click(target.querySelector<HTMLButtonElement>(".ac-reload")!);
    expect(target.querySelector<HTMLTextAreaElement>("textarea[name=context]")!.value).toBe("External 3");
  });

  it("closes when the file is deleted elsewhere", async () => {
    const { env, project, props } = await setup("0001-use-kafka.md");
    await env.vault.delete(env.vault.getFileByPath("P/decisions/0001-use-kafka.md")!);
    await project.reload();
    expect(notices).toContain("That decision no longer exists");
    expect(props.onclose).toHaveBeenCalled();
  });

  it("deletes after confirmation", async () => {
    const { env, props, target } = await setup("0001-use-kafka.md");
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    expect(modals).toHaveLength(1);
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(env.vault.getFileByPath("P/decisions/0001-use-kafka.md")).toBeNull();
    expect(notices).not.toContain("That decision no longer exists");
  });

  it("stays open when the delete fails", async () => {
    const { env, props, target } = await setup("0001-use-kafka.md");
    // Remove the file behind the store's back so deleteAdr fails with "That decision no longer exists".
    await env.vault.delete(env.vault.getFileByPath("P/decisions/0001-use-kafka.md")!);
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(notices).toContain("That decision no longer exists"));
    expect(props.onclose).not.toHaveBeenCalled();
  });

  it("opens the note in a new tab", async () => {
    const { env, target } = await setup("0001-use-kafka.md");
    click(target.querySelector<HTMLButtonElement>(".ac-open-note")!);
    await vi.waitFor(() => expect(env.workspace.leaves.at(-1).viewState).toEqual({ file: "P/decisions/0001-use-kafka.md" }));
  });

  it("lists decisions that supersede this one", async () => {
    const { env, project, target } = await setup("0001-use-kafka.md");
    await env.vault.seed("P/decisions/0002-x.md", '---\nid: "0002"\ntitle: "Replace Kafka"\nsupersedes: "0001"\n---\n');
    await project.reload();
    flushSync();
    expect(target.querySelector(".ac-references")!.textContent).toContain("0002 Replace Kafka");
  });

  it("opens the Trade-offs tab from a trade-off reference", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/decisions/0001-use-kafka.md", ADR);
    const note = { id: "t1", leftId: "performance", rightId: "security", decision: "", adrFileName: "0001-use-kafka.md" };
    await env.vault.seed("P/quality/characteristics.json", JSON.stringify({ items: [], tradeoffs: [note] }));
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const onnavigate = vi.fn();
    const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard() }, project, fileName: "0001-use-kafka.md", onclose: vi.fn(), onsaved: vi.fn(), onnavigate };
    const target = render(DecisionEditor, props);
    flushSync();
    click(target.querySelector<HTMLButtonElement>(".ac-references .ac-link")!);
    expect(onnavigate).toHaveBeenCalledWith("quality", null, "tradeoffs");
  });

  it("closes when opened on a missing file", async () => {
    const { props } = await setup("0099-missing.md");
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
  });

  it("tolerates duplicate ids in project data", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/decisions/0001-use-kafka.md", ADR);
    const risk = { id: "R-1", name: "Lag", adrIds: ["0001"] };
    await env.vault.seed("P/risks/risks.json", JSON.stringify({ items: [risk, risk] }));
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard() }, project, fileName: "0001-use-kafka.md", onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(DecisionEditor, props);
    flushSync();
    expect(target.querySelectorAll(".ac-references .ac-list-row")).toHaveLength(2);
  });

  it("saves only once when Save is clicked twice", async () => {
    const { env, props, target } = await setup("");
    type(target.querySelector<HTMLInputElement>("input[name=title]")!, "Use Postgres");
    const button = target.querySelector<HTMLButtonElement>(".ac-save")!;
    click(button);
    click(button);
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalled());
    expect(env.vault.getFiles().filter((f) => f.path.startsWith("P/decisions/"))).toHaveLength(2);
    expect(notices).toEqual(["Decision saved"]);
  });

  it("labels every field in bold with a help icon", async () => {
    const { target } = await setup("0001-use-kafka.md");
    expectFieldsHelped(target, 11);
  });

  it("links the superseded decision to its record", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/decisions/0001-use-kafka.md", ADR);
    await env.vault.seed("P/decisions/0002-use-pulsar.md", ADR.replace('id: "0001"', 'id: "0002"').replace("Use Kafka", "Use Pulsar").replace('supersedes: ""', 'supersedes: "0001"'));
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const navigate = vi.fn();
    const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard() }, project, fileName: "0002-use-pulsar.md", onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(DecisionEditor, props, navigationContext(navigate));
    await vi.waitFor(() => expect(target.querySelector(".ac-open-link")).not.toBeNull());
    click(target.querySelector<HTMLButtonElement>(".ac-open-link")!);
    expect(navigate).toHaveBeenCalledWith("decisions", "0001-use-kafka.md");
  });
});
