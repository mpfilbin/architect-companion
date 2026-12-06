// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import RiskEditor from "../../../src/ui/risks/RiskEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, id: "", onclose: vi.fn(), onsaved: vi.fn() };
  return { env, props, target: render(RiskEditor, props) };
}

function choose(target: HTMLElement, name: string, value: string): void {
  const select = target.querySelector<HTMLSelectElement>(`select[name=${name}]`)!;
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
}

describe("RiskEditor", () => {
  it("creates a risk with RSK numbering and shows warnings live", async () => {
    const { env, props, target } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("New risk");
    expect(target.textContent).toContain("Rate the risk before mitigation, then again after it.");
    const name = target.querySelector<HTMLInputElement>("input[name=name]")!;
    expect(name.placeholder).toBe("What could go wrong");
    name.value = "Vendor lock-in";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    choose(target, "residualEffect", "negligible");
    choose(target, "residualFrequency", "unlikely");
    expect(target.textContent).toContain("Residual impact is lower than the initial rating, but no mitigation is recorded.");
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("RSK-001"));
    expect(JSON.parse(env.vault.text("P/risks/risks.json")!).items[0]).toMatchObject({ id: "RSK-001", name: "Vendor lock-in" });
    expect(notices).toContain("Risk saved");
  });

  it("keeps Save disabled without a name", async () => {
    const { target } = await setup();
    expect(target.querySelector<HTMLButtonElement>(".ac-save")!.disabled).toBe(true);
  });

  it("shows the help block, assessment headings and residual class badge", async () => {
    const { target } = await setup();
    expect(target.querySelector(".ac-help")?.textContent).toContain("Before you record a risk");
    expect(target.querySelector(".ac-help")?.textContent).toContain("Status: use Closed only when the risk no longer exists");
    const headings = [...target.querySelectorAll("h3")].map((h) => h.textContent);
    expect(headings).toEqual(["Initial assessment", "Residual assessment"]);
    expect(target.querySelector(".ac-residual-class")?.textContent).toBeTruthy();
    choose(target, "residualEffect", "catastrophic");
    choose(target, "residualFrequency", "frequent");
    expect(target.querySelector(".ac-residual-class")?.textContent).toBe("Unacceptable");
  });

  it("marks the name red while it is blank, with no message under it", async () => {
    const { target } = await setup();
    const name = target.querySelector<HTMLInputElement>("input[name=name]")!;
    expect(name.classList.contains("ac-invalid")).toBe(true);
    expect(target.textContent).not.toContain("Risk name is required");
    name.value = "Vendor lock-in";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    expect(name.classList.contains("ac-invalid")).toBe(false);
  });

  it("gives two new risks opened from the same snapshot different ids", async () => {
    const { env, props } = await setup();
    const second = render(RiskEditor, { ...props, onsaved: vi.fn() });
    const first = document.body.firstElementChild as HTMLElement;
    for (const [target, value] of [[first, "First"], [second, "Second"]] as const) {
      const name = target.querySelector<HTMLInputElement>("input[name=name]")!;
      name.value = value;
      name.dispatchEvent(new Event("input", { bubbles: true }));
      flushSync();
    }
    click(first.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("RSK-001"));
    click(second.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() => expect(JSON.parse(env.vault.text("P/risks/risks.json")!).items).toHaveLength(2));
    expect(JSON.parse(env.vault.text("P/risks/risks.json")!).items.map((r: { id: string; name: string }) => [r.id, r.name])).toEqual([
      ["RSK-001", "First"],
      ["RSK-002", "Second"],
    ]);
  });

  it("labels every field in bold with a help icon", async () => {
    const { target } = await setup();
    expectFieldsHelped(target, 13);
  });
});
