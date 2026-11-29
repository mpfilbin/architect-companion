// @vitest-environment jsdom
import { flushSync, tick } from "svelte";
import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { styleById } from "../../../src/domain/catalog";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import ArchitectureModule from "../../../src/ui/architecture/ArchitectureModule.svelte";
import StyleDetail from "../../../src/ui/architecture/StyleDetail.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";

beforeEach(() => resetObsidianStandIn());
afterEach(() => vi.useRealTimers());

const FILE = "P/architecture/system.json";

async function setup(styleId: string) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.createFolder("P/architecture");
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "", rationale: "", integrationPattern: "", blocks: [] }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onopenadr = vi.fn();
  const doc = get(project.current)!.snapshot.architecture;
  const target = render(StyleDetail, { project, style: styleById(styleId)!, doc, onopenadr });
  return { env, project, target, onopenadr, read: () => JSON.parse(env.vault.text(FILE)!) };
}

describe("StyleDetail", () => {
  it("shows the app's text, badges and fit profile", async () => {
    const { target } = await setup("layered");
    const text = target.textContent!;
    expect(text).toContain("When to use it");
    expect(text).toContain("Watch for");
    expect(text).toContain("Fit profile");
    expect(text).toContain("Monolithic");
    expect(text).toContain("Technical partitioning");
    expect(text).toContain("Cost $");
    expect(text).not.toContain("Architecture Styles Worksheet");
    expect([...target.querySelectorAll(".ac-pitfalls > li")].map((li) => li.textContent)).toEqual(styleById("layered")!.pitfalls);
    expect(target.querySelectorAll(".ac-dots").length).toBeGreaterThan(0);
    expect(target.querySelector<HTMLTextAreaElement>("textarea[name=rationale]")!.placeholder).toBe(
      "What in the domain or constraints makes this style the right bet?",
    );
    expect(target.querySelector("select[name=integrationPattern]")).toBeNull();
  });

  it("uses the style as primary", async () => {
    const { target, read } = await setup("layered");
    const use = target.querySelector<HTMLButtonElement>(".ac-use-style")!;
    expect(use.textContent).toBe("Use this style");
    click(use);
    await vi.waitFor(() => expect(read().primaryStyleId).toBe("layered"));
  });

  it("shows the integration pattern only for Microservices, saving it after a pause", async () => {
    vi.useFakeTimers();
    const { target, read } = await setup("microservices");
    const select = target.querySelector<HTMLSelectElement>("select[name=integrationPattern]")!;
    expect([...select.options].map((o) => o.textContent)).toEqual(["Not chosen", "Orchestration", "Choreography"]);
    const label = () => target.querySelector(".ac-topology svg")!.getAttribute("aria-label");
    expect(label()).toMatch(/API gateway in front of many small services/);
    select.value = "orchestration";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(label()).toMatch(/central orchestrator/);
    select.value = "choreography";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(target.textContent).toContain("Services react to each other's events.");
    expect(label()).toMatch(/event broker/);
    expect(target.textContent).toContain("Fit profile scores below reflect this choice.");
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(read().integrationPattern).toBe("choreography"));
  });

  it("debounces the rationale and flushes it on unmount", async () => {
    vi.useFakeTimers();
    const { target, read } = await setup("layered");
    const text = target.querySelector<HTMLTextAreaElement>("textarea[name=rationale]")!;
    text.value = "Small team";
    text.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    await vi.advanceTimersByTimeAsync(300);
    expect(read().rationale).toBe("");
    unmountAll();
    await vi.waitFor(() => expect(read().rationale).toBe("Small team"));
  });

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

  it("keeps the first keystroke across a microtask checkpoint and saves it", async () => {
    vi.useFakeTimers();
    const { target, read } = await setup("layered");
    const text = target.querySelector<HTMLTextAreaElement>("textarea[name=rationale]")!;
    await type(text, "S");
    expect(text.value).toBe("S");
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(read().rationale).toBe("S"));
    expect(text.value).toBe("S");
  });

  it("keeps the next keystroke after a completed save reloads the document", async () => {
    vi.useFakeTimers();
    // Rendered through the module so the reload after the save reaches StyleDetail as a new doc.
    const { env, project } = await setup("layered");
    unmountAll();
    const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
    const target = render(ArchitectureModule, { host, project, tab: null, onroute: vi.fn(), onopenadr: vi.fn() });
    const read = () => JSON.parse(env.vault.text(FILE)!);
    const text = target.querySelector<HTMLTextAreaElement>("textarea[name=rationale]")!;
    text.value = "S";
    text.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(read().rationale).toBe("S"));
    await type(text, "St");
    expect(text.value).toBe("St");
    await vi.advanceTimersByTimeAsync(600);
    await vi.waitFor(() => expect(read().rationale).toBe("St"));
  });

  it("does not revert to the old text when a reload lands while a save is still writing", async () => {
    vi.useFakeTimers();
    const { env, project } = await setup("layered");
    unmountAll();
    const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
    const target = render(ArchitectureModule, { host, project, tab: null, onroute: vi.fn(), onopenadr: vi.fn() });
    const original = project.store.setRationale.bind(project.store);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(project.store, "setRationale").mockImplementation(async (value) => {
      await gate;
      return original(value);
    });
    const text = target.querySelector<HTMLTextAreaElement>("textarea[name=rationale]")!;
    text.value = "A";
    text.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    await vi.advanceTimersByTimeAsync(600);
    expect(project.store.setRationale).toHaveBeenCalledWith("A");
    await project.reload();
    await tick();
    expect(text.value).toBe("A");
    release();
    await vi.waitFor(() => expect(JSON.parse(env.vault.text(FILE)!).rationale).toBe("A"));
    await tick();
    expect(text.value).toBe("A");
  });

  it("records the style as a decision and opens it", async () => {
    const { env, target, onopenadr } = await setup("layered");
    const record = target.querySelector<HTMLButtonElement>(".ac-record")!;
    click(record);
    expect(record.disabled).toBe(true);
    await vi.waitFor(() => expect(onopenadr).toHaveBeenCalledWith("0001-adopt-layered-n-tier.md"));
    const adr = env.vault.text("P/decisions/0001-adopt-layered-n-tier.md")!;
    expect(adr).toContain('title: "Adopt Layered / N-tier"');
    expect(adr).toContain('tags: ["style"]');
    expect(adr).toContain("Use Layered / N-tier as the primary architectural style.");
  });

  it("labels every field in bold with a help icon", async () => {
    expectFieldsHelped((await setup("layered")).target, 1);
    expectFieldsHelped((await setup("microservices")).target, 2);
  });

  it("shows the selected style's topology schematic, labelled for screen readers", async () => {
    const { target } = await setup("microkernel");
    const svg = target.querySelector(".ac-topology svg")!;
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toMatch(/^Topology of Microkernel \/ plugin: a core system with plug-in/);
    expect([...svg.querySelectorAll("text")].map((t) => t.textContent)).toContain("Core system");
    expect(svg.querySelector(".is-accent text")?.textContent).toBe("Core system");
    expect(svg.querySelectorAll("line").length).toBe(4);
  });
});
