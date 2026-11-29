// @vitest-environment jsdom
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { TENSIONS } from "../../../src/domain/catalog";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import TradeoffCard from "../../../src/ui/quality/TradeoffCard.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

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
    expect(button.disabled).toBe(false);
    expect(env.vault.getFiles().filter((f) => f.path.startsWith("P/decisions/"))).toHaveLength(1);
  });
});
