// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { newQualityItem } from "../../../src/domain/quality";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import QualityEditor from "../../../src/ui/quality/QualityEditor.svelte";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/quality/characteristics.json";

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed(FILE, `${JSON.stringify({ items: [newQualityItem("performance", "q1")], tradeoffs: [] }, null, 2)}\n`);
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await project.reload();
  const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, id: "q1", onclose: vi.fn() };
  return { env, props, notifier, dialogs, target: render(QualityEditor, props, uiPortsContext({ notifier, dialogs })) };
}

describe("The quality characteristic editor", () => {
  it("is titled with the characteristic's name", async () => {
    expect((await setup()).target.querySelector("h2")?.textContent).toBe("Performance");
  });

  it("suggests a measure for the scenario", async () => {
    expect((await setup()).target.querySelector<HTMLInputElement>("input[name=measure]")!.placeholder).toBe("p95 under 200 ms");
  });

  describe("when priority, driving and the scenario measure are edited and saved", () => {
    const saved = async () => {
      const loaded = await setup();
      const { target } = loaded;
      const priority = target.querySelector<HTMLSelectElement>("select[name=priority]")!;
      priority.value = "high";
      priority.dispatchEvent(new Event("change", { bubbles: true }));
      click(target.querySelector<HTMLButtonElement>(".ac-driving")!);
      const measure = target.querySelector<HTMLInputElement>("input[name=measure]")!;
      measure.value = "p95 under 150 ms";
      measure.dispatchEvent(new Event("input", { bubbles: true }));
      flushSync();
      click(target.querySelector<HTMLButtonElement>(".ac-save")!);
      await vi.waitFor(() => expect(JSON.parse(loaded.env.vault.text(FILE)!).items[0].priority).toBe("high"));
      return loaded;
    };

    it("writes the edits", async () => {
      const { env } = await saved();
      expect(JSON.parse(env.vault.text(FILE)!).items[0]).toMatchObject({ priority: "high", driving: true, scenario: { measure: "p95 under 150 ms" } });
    });

    it("says it was saved", async () => {
      expect((await saved()).notifier.messages).toContain("Characteristic saved");
    });
  });

  describe("when it is removed and confirmed", () => {
    const removed = async () => {
      const loaded = await setup();
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      await vi.waitFor(() => expect(loaded.props.onclose).toHaveBeenCalled());
      return loaded;
    };

    it("closes the editor", async () => {
      expect((await removed()).props.onclose).toHaveBeenCalled();
    });

    it("deletes the characteristic", async () => {
      expect(JSON.parse((await removed()).env.vault.text(FILE)!).items).toEqual([]);
    });
  });

  describe("when it is removed and declined", () => {
    const declined = async () => {
      const loaded = await setup();
      loaded.dialogs.confirmAnswer = false;
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      await vi.waitFor(() => expect(loaded.dialogs.confirmations).toHaveLength(1));
      return loaded;
    };

    it("asks first", async () => {
      expect((await declined()).dialogs.confirmations[0]).toMatchObject({ title: "Remove this characteristic?", confirmText: "Remove" });
    });

    it("keeps the characteristic", async () => {
      expect(JSON.parse((await declined()).env.vault.text(FILE)!).items).toHaveLength(1);
    });

    it("keeps the editor open", async () => {
      expect((await declined()).props.onclose).not.toHaveBeenCalled();
    });
  });

  it("labels every field in bold with a help icon", async () => {
    expectFieldsHelped((await setup()).target, 9);
  });
});
