// @vitest-environment jsdom
import { flushSync } from "svelte";
import { get } from "svelte/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { styleById } from "../../../src/domain/catalog";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import StyleDetail from "../../../src/ui/architecture/StyleDetail.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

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
    expect(text).toContain("Based on Mark Richards' Architecture Styles Worksheet (v2.0).");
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
    select.value = "choreography";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
    expect(target.textContent).toContain("Services react to each other's events.");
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
});
