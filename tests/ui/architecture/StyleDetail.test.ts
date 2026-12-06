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
  await env.vault.seed(FILE, `${JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: [] }, null, 2)}\n`);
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
    expect(target.querySelector("textarea")).toBeNull();
    expect(text).not.toContain("Why this style");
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

  it("flushes a pending integration pattern when the detail closes", async () => {
    vi.useFakeTimers();
    const { target, read } = await setup("microservices");
    const select = target.querySelector<HTMLSelectElement>("select[name=integrationPattern]")!;
    select.value = "orchestration";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    await vi.advanceTimersByTimeAsync(300);
    expect(read().integrationPattern).toBe("");
    unmountAll();
    await vi.waitFor(() => expect(read().integrationPattern).toBe("orchestration"));
  });

  it("does not revert the integration pattern when a reload lands while a save is still writing", async () => {
    vi.useFakeTimers();
    const { env, project } = await setup("microservices");
    unmountAll();
    env.vault.poke(FILE, `${JSON.stringify({ primaryStyleId: "microservices", integrationPattern: "", blocks: [] }, null, 2)}\n`);
    await project.reload();
    const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
    const target = render(ArchitectureModule, { host, project, tab: null, onroute: vi.fn(), onopenadr: vi.fn() });
    const original = project.store.setIntegrationPattern.bind(project.store);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(project.store, "setIntegrationPattern").mockImplementation(async (value) => {
      await gate;
      return original(value);
    });
    const select = target.querySelector<HTMLSelectElement>("select[name=integrationPattern]")!;
    select.value = "choreography";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    await vi.advanceTimersByTimeAsync(600);
    expect(project.store.setIntegrationPattern).toHaveBeenCalledWith("choreography");
    await project.reload();
    await tick();
    expect(select.value).toBe("choreography");
    release();
    await vi.waitFor(() => expect(JSON.parse(env.vault.text(FILE)!).integrationPattern).toBe("choreography"));
    await tick();
    expect(select.value).toBe("choreography");
  });

  it("lists the fit profile as one run of rows, so every other row can be shaded", async () => {
    const { target } = await setup("layered");
    const rows = [...target.querySelectorAll(".ac-fit-profile > .ac-rating-row")];
    expect(rows.length).toBeGreaterThan(1);
    expect(target.querySelectorAll(".ac-rating-row")).toHaveLength(rows.length);
    expect(rows.every((row) => row.querySelector(".ac-muted") && row.querySelector(".ac-dots"))).toBe(true);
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

  it("opens the decision already recorded for the style instead of recording a second one", async () => {
    const { env, target, onopenadr } = await setup("layered");
    click(target.querySelector<HTMLButtonElement>(".ac-record")!);
    await vi.waitFor(() => expect(onopenadr).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(target.querySelector(".ac-open-decision")).not.toBeNull());
    expect(target.querySelector(".ac-record:not(.ac-open-decision)")).toBeNull();
    click(target.querySelector<HTMLButtonElement>(".ac-open-decision")!);
    expect(onopenadr).toHaveBeenLastCalledWith("0001-adopt-layered-n-tier.md");
    expect(env.vault.getFiles().filter((f) => f.path.startsWith("P/decisions/"))).toHaveLength(1);
  });

  it("labels every field in bold with a help icon", async () => {
    expectFieldsHelped((await setup("layered")).target, 0);
    expectFieldsHelped((await setup("microservices")).target, 1);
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
