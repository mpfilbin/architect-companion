// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import RiskEditor from "../../../src/ui/risks/RiskEditor.svelte";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/risks/risks.json";

async function setup(id = "", existing: object[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (existing.length) await env.vault.seed(FILE, JSON.stringify({ items: existing }));
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await project.reload();
  const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, id, onclose: vi.fn(), onsaved: vi.fn() };
  const context = () => uiPortsContext({ notifier, dialogs });
  return { env, props, notifier, dialogs, context, target: render(RiskEditor, props, context()) };
}

function choose(target: HTMLElement, name: string, value: string): void {
  const select = target.querySelector<HTMLSelectElement>(`select[name=${name}]`)!;
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
}

function typeName(target: HTMLElement, value: string): HTMLInputElement {
  const name = target.querySelector<HTMLInputElement>("input[name=name]")!;
  name.value = value;
  name.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
  return name;
}

const saved = (env: Awaited<ReturnType<typeof setup>>["env"]) => JSON.parse(env.vault.text(FILE)!).items as { id: string; name: string }[];

describe("The risk editor", () => {
  describe("when it opens on a new risk", () => {
    it("is titled New risk", async () => {
      expect((await setup()).target.querySelector("h2")?.textContent).toBe("New risk");
    });

    it("tells the user to rate before and after mitigation", async () => {
      expect((await setup()).target.textContent).toContain("Rate the risk before mitigation, then again after it.");
    });

    it("suggests a name", async () => {
      expect((await setup()).target.querySelector<HTMLInputElement>("input[name=name]")!.placeholder).toBe("What could go wrong");
    });

    it("keeps Save disabled", async () => {
      expect((await setup()).target.querySelector<HTMLButtonElement>(".ac-save")!.disabled).toBe(true);
    });

    it("shows the help block", async () => {
      expect((await setup()).target.querySelector(".ac-help")?.textContent).toContain("Before you record a risk");
    });

    it("explains when to use Closed", async () => {
      expect((await setup()).target.querySelector(".ac-help")?.textContent).toContain("Status: use Closed only when the risk no longer exists");
    });

    it("has initial and residual assessment headings", async () => {
      expect([...(await setup()).target.querySelectorAll("h3")].map((h) => h.textContent)).toEqual(["Initial assessment", "Residual assessment"]);
    });

    it("shows a residual class badge", async () => {
      expect((await setup()).target.querySelector(".ac-residual-class")?.textContent).toBeTruthy();
    });

    it("labels every field in bold with a help icon", async () => {
      expectFieldsHelped((await setup()).target, 13);
    });
  });

  describe("when the name is blank", () => {
    it("marks it red", async () => {
      expect((await setup()).target.querySelector("input[name=name]")!.classList.contains("ac-invalid")).toBe(true);
    });

    it("shows no message under it", async () => {
      expect((await setup()).target.textContent).not.toContain("Risk name is required");
    });
  });

  describe("when a name is typed", () => {
    it("clears the red mark", async () => {
      const { target } = await setup();
      expect(typeName(target, "Vendor lock-in").classList.contains("ac-invalid")).toBe(false);
    });
  });

  describe("when the residual rating is catastrophic and frequent", () => {
    it("classes it Unacceptable", async () => {
      const { target } = await setup();
      choose(target, "residualEffect", "catastrophic");
      choose(target, "residualFrequency", "frequent");
      expect(target.querySelector(".ac-residual-class")?.textContent).toBe("Unacceptable");
    });
  });

  describe("when the residual rating is lower but no mitigation is recorded", () => {
    it("warns live", async () => {
      const { target } = await setup();
      choose(target, "residualEffect", "negligible");
      choose(target, "residualFrequency", "unlikely");
      expect(target.textContent).toContain("Residual impact is lower than the initial rating, but no mitigation is recorded.");
    });
  });

  describe("when a named risk is saved", () => {
    const savedRisk = async () => {
      const loaded = await setup();
      typeName(loaded.target, "Vendor lock-in");
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-save")!);
      await vi.waitFor(() => expect(loaded.props.onsaved).toHaveBeenCalled());
      return loaded;
    };

    it("numbers it RSK-001", async () => {
      expect((await savedRisk()).props.onsaved).toHaveBeenCalledWith("RSK-001");
    });

    it("writes it to the register", async () => {
      expect(saved((await savedRisk()).env)[0]).toMatchObject({ id: "RSK-001", name: "Vendor lock-in" });
    });

    it("says it was saved", async () => {
      expect((await savedRisk()).notifier.messages).toContain("Risk saved");
    });
  });

  describe("when two new risks are opened from the same snapshot and both saved", () => {
    it("gives them different ids", async () => {
      const { env, props, context } = await setup();
      const second = render(RiskEditor, { ...props, onsaved: vi.fn() }, context());
      const first = document.body.firstElementChild as HTMLElement;
      typeName(first, "First");
      typeName(second, "Second");
      click(first.querySelector<HTMLButtonElement>(".ac-save")!);
      await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("RSK-001"));
      click(second.querySelector<HTMLButtonElement>(".ac-save")!);
      await vi.waitFor(() => expect(saved(env)).toHaveLength(2));
      expect(saved(env).map((r) => [r.id, r.name])).toEqual([["RSK-001", "First"], ["RSK-002", "Second"]]);
    });
  });

  describe("when it is deleted", () => {
    const risk = () => ({ id: "RSK-001", name: "Vendor lock-in" });
    const clickDelete = async (answer: boolean) => {
      const loaded = await setup("RSK-001", [risk()]);
      loaded.dialogs.confirmAnswer = answer;
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      await vi.waitFor(() => expect(loaded.dialogs.confirmations).toHaveLength(1));
      return loaded;
    };

    it("asks first", async () => {
      expect((await clickDelete(true)).dialogs.confirmations[0]).toMatchObject({ title: "Delete this risk?", confirmText: "Delete" });
    });

    it("removes the risk once confirmed", async () => {
      const loaded = await clickDelete(true);
      await vi.waitFor(() => expect(saved(loaded.env)).toEqual([]));
    });

    it("closes the editor once confirmed", async () => {
      const loaded = await clickDelete(true);
      await vi.waitFor(() => expect(loaded.props.onclose).toHaveBeenCalled());
    });

    it("keeps the risk when declined", async () => {
      expect(saved((await clickDelete(false)).env)).toHaveLength(1);
    });

    it("keeps the editor open when declined", async () => {
      expect((await clickDelete(false)).props.onclose).not.toHaveBeenCalled();
    });
  });

  describe("when opened on a missing risk", () => {
    it("says it no longer exists", async () => {
      const { props, notifier } = await setup("RSK-404");
      await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
      expect(notifier.messages).toContain("That risk no longer exists");
    });
  });
});
