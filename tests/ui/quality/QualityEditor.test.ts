// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { newQualityItem } from "../../../src/domain/quality";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import QualityEditor from "../../../src/ui/quality/QualityEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/quality/characteristics.json", `${JSON.stringify({ items: [newQualityItem("performance", "q1")], tradeoffs: [] }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, id: "q1", onclose: vi.fn() };
  return { env, props, target: render(QualityEditor, props) };
}

describe("QualityEditor", () => {
  it("edits priority, driving and the scenario measure", async () => {
    const { env, target } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("Performance");
    const priority = target.querySelector<HTMLSelectElement>("select[name=priority]")!;
    priority.value = "high";
    priority.dispatchEvent(new Event("change", { bubbles: true }));
    click(target.querySelector<HTMLButtonElement>(".ac-driving")!);
    const measure = target.querySelector<HTMLInputElement>("input[name=measure]")!;
    expect(measure.placeholder).toBe("p95 under 200 ms");
    measure.value = "p95 under 150 ms";
    measure.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
    click(target.querySelector<HTMLButtonElement>(".ac-save")!);
    await vi.waitFor(() =>
      expect(JSON.parse(env.vault.text("P/quality/characteristics.json")!).items[0]).toMatchObject({
        priority: "high", driving: true, scenario: { measure: "p95 under 150 ms" },
      }),
    );
    expect(notices).toContain("Characteristic saved");
  });

  it("removes after confirmation", async () => {
    const { env, props, target } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    await settingNamed("Remove").buttons[1].click();
    await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    expect(JSON.parse(env.vault.text("P/quality/characteristics.json")!).items).toEqual([]);
  });

  it("labels every field in bold with a help icon", async () => {
    const { target } = await setup();
    expectFieldsHelped(target, 9);
  });
});
