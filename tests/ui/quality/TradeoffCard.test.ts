// @vitest-environment jsdom
import { flushSync, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { TENSIONS } from "../../../src/domain/catalog";
import { newQualityItem } from "../../../src/domain/quality";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import QualityModule from "../../../src/ui/quality/QualityModule.svelte";
import TradeoffCard from "../../../src/ui/quality/TradeoffCard.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";
import { navigationContext } from "../../../src/ui/navigation";
import { sampleAdr } from "../../support/fixtures";

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const tension = TENSIONS[0]; // performance vs security

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onopenadr = vi.fn();
  const target = render(TradeoffCard, { project, tension, bothPresent: true, note: undefined, adrs: [], onopenadr });
  return { env, project, target, onopenadr };
}

const tradeoffs = (env: ReturnType<typeof makeApp>) => JSON.parse(env.vault.text("P/quality/characteristics.json")!).tradeoffs;

/** Renders the card through QualityModule, so each reload reaches it as a new note. */
async function setupInModule(tradeoffs: object[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const items = [newQualityItem("performance", "q1"), newQualityItem("security", "q2")];
  await env.vault.seed("P/quality/characteristics.json", `${JSON.stringify({ items, tradeoffs }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: { settings: { collapsedTradeoffs: [] }, saveSettings: vi.fn(async () => {}) }, setProject: vi.fn(), persist: vi.fn() };
  const target = render(QualityModule, { host, project, item: null, tab: "tradeoffs", onroute: vi.fn(), onopenadr: vi.fn() });
  const card = [...target.querySelectorAll(".ac-tradeoff")].find((c) => c.textContent?.includes("Performance vs Security"))!;
  return { env, project, text: card.querySelector<HTMLTextAreaElement>("textarea")! };
}

// A native input event runs listeners on the textarea, then reaches the root's delegated handlers;
// the browser drains microtasks in between. Dispatching once without bubbling and awaiting a tick
// reproduces that checkpoint, then the bubbling dispatch reaches the delegated handler.
async function type(text: HTMLTextAreaElement, value: string): Promise<void> {
  text.value = value;
  text.dispatchEvent(new Event("input", { bubbles: false }));
  await tick();
  expect(text.value).toBe(value);
  text.dispatchEvent(new Event("input", { bubbles: true }));
  await tick();
}

describe("TradeoffCard", () => {
  it("saves the lean text after a pause", async () => {
    vi.useFakeTimers();
    const { env, target } = await setup();
    const text = target.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(text.placeholder).toBe("How will you lean, and what are you giving up?");
    text.value = "Favor security";
    text.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(tradeoffs(env)[0]).toMatchObject({ leftId: "performance", rightId: "security", decision: "Favor security" }));
  });

  it("keeps the first keystroke across a microtask checkpoint and saves it", async () => {
    vi.useFakeTimers();
    const { env, target } = await setup();
    const text = target.querySelector<HTMLTextAreaElement>("textarea")!;
    await type(text, "F");
    expect(text.value).toBe("F");
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("F"));
    expect(text.value).toBe("F");
  });

  it("keeps the next keystroke after a completed save reloads the note", async () => {
    vi.useFakeTimers();
    const { env, text } = await setupInModule();
    text.value = "F";
    text.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("F"));
    await type(text, "Fa");
    expect(text.value).toBe("Fa");
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("Fa"));
  });

  it("does not revert to the old text when a reload lands while a save is still writing", async () => {
    vi.useFakeTimers();
    const saved = { id: "t1", leftId: "performance", rightId: "security", decision: "Old", adrFileName: "" };
    const { env, project, text } = await setupInModule([saved]);
    expect(text.value).toBe("Old");
    const original = project.store.upsertTradeoff.bind(project.store);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(project.store, "upsertTradeoff").mockImplementation(async (note) => {
      await gate;
      return original(note);
    });
    text.value = "F";
    text.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    await vi.advanceTimersByTimeAsync(600);
    expect(project.store.upsertTradeoff).toHaveBeenCalledTimes(1);
    await project.reload();
    await tick();
    expect(text.value).toBe("F");
    release();
    await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("F"));
    await tick();
    expect(text.value).toBe("F");
  });

  it("flushes a pending save when it unmounts", async () => {
    vi.useFakeTimers();
    const { env, target } = await setup();
    const text = target.querySelector<HTMLTextAreaElement>("textarea")!;
    text.value = "Lean fast";
    text.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    unmountAll();
    await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("Lean fast"));
  });

  it("records a decision and links it", async () => {
    const { env, target, onopenadr } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-record")!);
    await vi.waitFor(() => expect(onopenadr).toHaveBeenCalledWith("0001-trade-off-performance-and-security.md"));
    const adr = env.vault.text("P/decisions/0001-trade-off-performance-and-security.md")!;
    expect(adr).toContain('title: "Trade-off: Performance and Security"');
    expect(adr).toContain('tags: ["trade-off"]');
    expect(tradeoffs(env)[0].adrFileName).toBe("0001-trade-off-performance-and-security.md");
  });

  it("disables Record as decision while recording, so a double-click makes one decision", async () => {
    const { env, target, onopenadr } = await setup();
    const button = target.querySelector<HTMLButtonElement>(".ac-record")!;
    click(button);
    expect(button.disabled).toBe(true);
    click(button);
    await vi.waitFor(() => expect(onopenadr).toHaveBeenCalledTimes(1));
    flushSync();
    expect(env.vault.getFiles().filter((f) => f.path.startsWith("P/decisions/"))).toHaveLength(1);
  });

  it("offers to open the linked decision instead of recording another, and records nothing for a blank resolution", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const adr = sampleAdr();
    const onopenadr = vi.fn();
    const blank = { id: "t1", leftId: tension.leftId, rightId: tension.rightId, decision: "", adrFileName: "" };
    const unlinked = render(TradeoffCard, { project, tension, bothPresent: true, note: blank, adrs: [adr], onopenadr });
    expect(unlinked.querySelector<HTMLButtonElement>(".ac-record")!.disabled).toBe(true);
    const linked = render(TradeoffCard, { project, tension, bothPresent: true, note: { ...blank, decision: "Lean", adrFileName: adr.fileName }, adrs: [adr], onopenadr });
    expect(linked.querySelector(".ac-record:not(.ac-open-decision)")).toBeNull();
    click(linked.querySelector<HTMLButtonElement>(".ac-open-decision")!);
    expect(onopenadr).toHaveBeenCalledWith(adr.fileName);
    expect(env.vault.getFiles().filter((f) => f.path.startsWith("P/decisions/"))).toHaveLength(0);
  });

  it("labels the resolution and linked decision in bold with help icons", async () => {
    const { target } = await setup();
    expectFieldsHelped(target, 2);
  });

  it("links the trade-off's decision to its record", async () => {
    const env = makeApp();
    await seedProject(env.vault, "P");
    const project = new ProjectState(await ProjectStore.open(env.app, "P"));
    await project.reload();
    const navigate = vi.fn();
    const adr = sampleAdr();
    const note = { id: "t1", leftId: tension.leftId, rightId: tension.rightId, decision: "", adrFileName: adr.fileName };
    const target = render(TradeoffCard, { project, tension, bothPresent: true, note, adrs: [adr], onopenadr: vi.fn() }, navigationContext(navigate));
    click(target.querySelector<HTMLButtonElement>(".ac-open-link")!);
    expect(navigate).toHaveBeenCalledWith("decisions", adr.fileName);
  });
});
