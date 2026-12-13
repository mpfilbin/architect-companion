// @vitest-environment jsdom
import { flushSync, tick } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { TENSIONS } from "../../../src/domain/catalog";
import { newQualityItem } from "../../../src/domain/quality";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import QualityModule from "../../../src/ui/quality/QualityModule.svelte";
import TradeoffCard from "../../../src/ui/quality/TradeoffCard.svelte";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render, unmountAll } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";
import { navigationContext } from "../../../src/ui/navigation";
import { sampleAdr } from "../../support/fixtures";

beforeEach(() => resetObsidianStandIn());

const tension = TENSIONS[0]; // performance vs security
const DECISIONS = "P/decisions/";

async function openProject() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  return { env, project };
}

async function setup(note?: object, adrs: object[] = [], context?: Map<unknown, unknown>) {
  const { env, project } = await openProject();
  const onopenadr = vi.fn();
  const target = render(TradeoffCard, { project, tension, bothPresent: true, note, adrs, onopenadr }, context);
  return { env, project, target, onopenadr };
}

const tradeoffs = (env: ReturnType<typeof makeApp>) => JSON.parse(env.vault.text("P/quality/characteristics.json")!).tradeoffs;
const textArea = (target: HTMLElement) => target.querySelector<HTMLTextAreaElement>("textarea")!;
const decisionFiles = (env: ReturnType<typeof makeApp>) => env.vault.getFiles().filter((f) => f.path.startsWith(DECISIONS));
function typeNow(text: HTMLTextAreaElement, value: string) {
  text.value = value;
  text.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}

/** Renders the card through QualityModule, so each reload reaches it as a new note. */
async function setupInModule(tradeoffs: object[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const items = [newQualityItem("performance", "q1"), newQualityItem("security", "q2")];
  await env.vault.seed("P/quality/characteristics.json", `${JSON.stringify({ items, tradeoffs }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const host = { app: env.app, plugin: { settings: { collapsedTradeoffs: [] }, saveSettings: vi.fn(async () => {}) }, setProject: vi.fn(), persist: vi.fn() };
  const target = render(QualityModule, { host, project, item: null, tab: "tradeoffs", onroute: vi.fn(), onopenadr: vi.fn() }, uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs(), settings: host.plugin as never }));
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

describe("The trade-off card", () => {
  it("suggests what to write", async () => {
    expect(textArea((await setup()).target).placeholder).toBe("How will you lean, and what are you giving up?");
  });

  it("labels the resolution and linked decision in bold with help icons", async () => {
    expectFieldsHelped((await setup()).target, 2);
  });

  describe("when the lean text is typed", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it("saves it after a pause", async () => {
      const { env, target } = await setup();
      typeNow(textArea(target), "Favor security");
      await vi.advanceTimersByTimeAsync(600);
      await vi.waitFor(() => expect(tradeoffs(env)[0]).toMatchObject({ leftId: "performance", rightId: "security", decision: "Favor security" }));
    });

    it("keeps the first keystroke across a microtask checkpoint", async () => {
      const { target } = await setup();
      const text = textArea(target);
      await type(text, "F");
      expect(text.value).toBe("F");
    });

    it("saves the first keystroke", async () => {
      const { env, target } = await setup();
      await type(textArea(target), "F");
      await vi.advanceTimersByTimeAsync(600);
      await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("F"));
    });

    it("keeps it once it is saved", async () => {
      const { env, target } = await setup();
      const text = textArea(target);
      await type(text, "F");
      await vi.advanceTimersByTimeAsync(600);
      await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("F"));
      expect(text.value).toBe("F");
    });

    it("flushes a pending save when the card unmounts", async () => {
      const { env, target } = await setup();
      typeNow(textArea(target), "Lean fast");
      unmountAll();
      await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("Lean fast"));
    });
  });

  describe("when a save completes and reloads the note", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const saved = async () => {
      const loaded = await setupInModule();
      typeNow(loaded.text, "F");
      await vi.advanceTimersByTimeAsync(600);
      await vi.waitFor(() => expect(tradeoffs(loaded.env)[0].decision).toBe("F"));
      return loaded;
    };

    it("keeps the next keystroke", async () => {
      const { text } = await saved();
      await type(text, "Fa");
      expect(text.value).toBe("Fa");
    });

    it("saves the next keystroke", async () => {
      const { env, text } = await saved();
      await type(text, "Fa");
      await vi.advanceTimersByTimeAsync(600);
      await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("Fa"));
    });
  });

  describe("when a reload lands while a save is still writing", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    const racing = async () => {
      const loaded = await setupInModule([{ id: "t1", leftId: "performance", rightId: "security", decision: "Old", adrFileName: "" }]);
      const original = loaded.project.store.upsertTradeoff.bind(loaded.project.store);
      let release = () => {};
      const gate = new Promise<void>((resolve) => (release = resolve));
      vi.spyOn(loaded.project.store, "upsertTradeoff").mockImplementation(async (note) => {
        await gate;
        return original(note);
      });
      typeNow(loaded.text, "F");
      await vi.advanceTimersByTimeAsync(600);
      return { ...loaded, release };
    };

    it("starts from the saved text", async () => {
      expect((await setupInModule([{ id: "t1", leftId: "performance", rightId: "security", decision: "Old", adrFileName: "" }])).text.value).toBe("Old");
    });

    it("starts one save", async () => {
      const { project } = await racing();
      expect(project.store.upsertTradeoff).toHaveBeenCalledTimes(1);
    });

    it("does not revert to the old text while writing", async () => {
      const { project, text } = await racing();
      await project.reload();
      await tick();
      expect(text.value).toBe("F");
    });

    it("does not revert once written", async () => {
      const { env, text, release } = await racing();
      release();
      await vi.waitFor(() => expect(tradeoffs(env)[0].decision).toBe("F"));
      await tick();
      expect(text.value).toBe("F");
    });
  });

  describe("when Record as decision is clicked", () => {
    const recorded = async () => {
      const loaded = await setup();
      const button = loaded.target.querySelector<HTMLButtonElement>(".ac-record")!;
      click(button);
      return { ...loaded, button };
    };

    it("opens the new decision", async () => {
      const { onopenadr } = await recorded();
      await vi.waitFor(() => expect(onopenadr).toHaveBeenCalledWith("0001-trade-off-performance-and-security.md"));
    });

    describe("and the decision is written", () => {
      const written = async () => {
        const loaded = await recorded();
        await vi.waitFor(() => expect(loaded.onopenadr).toHaveBeenCalled());
        return loaded;
      };

      it("titles it for the trade-off", async () => {
        const { env } = await written();
        expect(env.vault.text(`${DECISIONS}0001-trade-off-performance-and-security.md`)).toContain('title: "Trade-off: Performance and Security"');
      });

      it("tags it trade-off", async () => {
        const { env } = await written();
        expect(env.vault.text(`${DECISIONS}0001-trade-off-performance-and-security.md`)).toContain('tags: ["trade-off"]');
      });

      it("links it from the trade-off", async () => {
        const { env } = await written();
        expect(tradeoffs(env)[0].adrFileName).toBe("0001-trade-off-performance-and-security.md");
      });
    });

    it("disables the button while recording", async () => {
      expect((await recorded()).button.disabled).toBe(true);
    });

    it("makes one decision for a double-click", async () => {
      const { env, button, onopenadr } = await recorded();
      click(button);
      await vi.waitFor(() => expect(onopenadr).toHaveBeenCalledTimes(1));
      flushSync();
      expect(decisionFiles(env)).toHaveLength(1);
    });
  });

  describe("when the resolution is blank", () => {
    const blank = (extra: object = {}) => ({ id: "t1", leftId: tension.leftId, rightId: tension.rightId, decision: "", adrFileName: "", ...extra });

    it("cannot be recorded as a decision", async () => {
      const { target } = await setup(blank(), [sampleAdr()]);
      expect(target.querySelector<HTMLButtonElement>(".ac-record")!.disabled).toBe(true);
    });
  });

  describe("when a decision is already linked", () => {
    const adr = () => sampleAdr();
    const linked = () => setup({ id: "t1", leftId: tension.leftId, rightId: tension.rightId, decision: "Lean", adrFileName: adr().fileName }, [adr()]);

    it("offers to open it instead of recording another", async () => {
      expect((await linked()).target.querySelector(".ac-record:not(.ac-open-decision)")).toBeNull();
    });

    it("opens it", async () => {
      const { target, onopenadr } = await linked();
      click(target.querySelector<HTMLButtonElement>(".ac-open-decision")!);
      expect(onopenadr).toHaveBeenCalledWith(adr().fileName);
    });

    it("records no new decision", async () => {
      const { env } = await linked();
      expect(decisionFiles(env)).toHaveLength(0);
    });

    it("links to its record", async () => {
      const navigate = vi.fn();
      const { target } = await setup({ id: "t1", leftId: tension.leftId, rightId: tension.rightId, decision: "", adrFileName: adr().fileName }, [adr()], navigationContext(navigate));
      click(target.querySelector<HTMLButtonElement>(".ac-open-link")!);
      expect(navigate).toHaveBeenCalledWith("decisions", adr().fileName);
    });
  });
});
