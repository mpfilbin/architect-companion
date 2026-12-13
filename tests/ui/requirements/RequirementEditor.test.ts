// tests/ui/requirements/RequirementEditor.test.ts
// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import RequirementEditor from "../../../src/ui/requirements/RequirementEditor.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";
import { expectFieldsHelped } from "../../support/field-help";
import { uiPortsContext } from "../../../src/ui/ports";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { navigationContext } from "../../../src/ui/navigation";
import { newQualityItem } from "../../../src/domain/quality";

beforeEach(() => resetObsidianStandIn());

const existing = { id: "REQ-001", statement: "Export CSV", type: "functional", priority: "must", source: "", status: "captured",
  acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "" };
const QUALIFIABLE = { statement: "Export invoices as CSV within 2 seconds", source: "Finance", acceptanceCriteria: "Given an invoice…" };

async function setup(id: string, seed: { type: string; notes: string } | null = null, over: object = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/requirements/requirements.json", `${JSON.stringify({ items: [{ ...existing, ...over }] }, null, 2)}\n`);
  await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "Use Kafka"\n---\n');
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await project.reload();
  const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, id, seed, onclose: vi.fn(), onsaved: vi.fn() };
  const context = (extra?: Map<unknown, unknown>) => uiPortsContext({ notifier, dialogs }, extra);
  return { env, project, props, notifier, dialogs, context, target: render(RequirementEditor, props, context()) };
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  flushSync();
}
function choose(el: HTMLSelectElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("change", { bubbles: true }));
  flushSync();
}

const fileItems = (env: ReturnType<typeof makeApp>) => JSON.parse(env.vault.text("P/requirements/requirements.json")!).items;
const field = {
  statement: (t: HTMLElement) => t.querySelector<HTMLTextAreaElement>("textarea[name=statement]")!,
  source: (t: HTMLElement) => t.querySelector<HTMLInputElement>("input[name=source]")!,
  criteria: (t: HTMLElement) => t.querySelector<HTMLTextAreaElement>("textarea[name=acceptanceCriteria]")!,
  status: (t: HTMLElement) => t.querySelector<HTMLSelectElement>("select[name=status]")!,
  save: (t: HTMLElement) => t.querySelector<HTMLButtonElement>(".ac-save")!,
};
function fillQualifiable(target: HTMLElement) {
  type(field.statement(target), QUALIFIABLE.statement);
  type(field.source(target), QUALIFIABLE.source);
  type(field.criteria(target), QUALIFIABLE.acceptanceCriteria);
}

describe("The requirement editor", () => {
  describe("when creating a requirement", () => {
    it("is titled New requirement", async () => {
      expect((await setup("")).target.querySelector("h2")?.textContent).toBe("New requirement");
    });

    it("keeps Save disabled without a statement", async () => {
      expect(field.save((await setup("")).target).disabled).toBe(true);
    });

    it("labels every field in bold with a help icon", async () => {
      expectFieldsHelped((await setup("")).target, 9);
    });

    describe("and nothing is flagged when it is saved", () => {
      const saved = async () => {
        const loaded = await setup("");
        fillQualifiable(loaded.target);
        click(field.save(loaded.target));
        await vi.waitFor(() => expect(loaded.props.onsaved).toHaveBeenCalled());
        return loaded;
      };

      it("numbers it after the existing one", async () => {
        expect((await saved()).props.onsaved).toHaveBeenCalledWith("REQ-002");
      });

      it("qualifies it", async () => {
        expect(fileItems((await saved()).env).find((i: { id: string }) => i.id === "REQ-002")).toMatchObject({ status: "qualified", source: "Finance" });
      });

      it("says it was saved", async () => {
        expect((await saved()).notifier.messages).toContain("Requirement saved");
      });
    });

    describe("and the user chose a status", () => {
      it("keeps it, instead of qualifying on save", async () => {
        const { env, props, target } = await setup("");
        fillQualifiable(target);
        choose(field.status(target), "accepted");
        click(field.save(target));
        await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalled());
        expect(fileItems(env).find((i: { id: string }) => i.id === "REQ-002").status).toBe("accepted");
      });
    });

    describe("and the statement is blank", () => {
      it("marks it red", async () => {
        expect(field.statement((await setup("")).target).classList.contains("ac-invalid")).toBe(true);
      });

      it("shows no message under it", async () => {
        expect((await setup("")).target.textContent).not.toContain("Requirement statement is required");
      });

      it("clears the red mark once it is filled", async () => {
        const { target } = await setup("");
        type(field.statement(target), "Export CSV");
        expect(field.statement(target).classList.contains("ac-invalid")).toBe(false);
      });
    });

    describe("from an elicitation capture", () => {
      const captured = () => setup("", { type: "assumption", notes: "Who pays?" });

      it("pre-fills the type", async () => {
        expect((await captured()).target.querySelector<HTMLSelectElement>("select[name=type]")!.value).toBe("assumption");
      });

      it("defaults the priority to should", async () => {
        expect((await captured()).target.querySelector<HTMLSelectElement>("select[name=priority]")!.value).toBe("should");
      });

      it("pre-fills the notes", async () => {
        expect((await captured()).target.querySelector<HTMLTextAreaElement>("textarea[name=notes]")!.value).toBe("Who pays?");
      });
    });

    describe("when two are opened from the same snapshot and both saved", () => {
      it("gives them different ids", async () => {
        const { env, props, target: first, context } = await setup("");
        const second = render(RequirementEditor, { ...props, onsaved: vi.fn() }, context());
        type(field.statement(first), "First");
        type(field.statement(second), "Second");
        click(field.save(first));
        await vi.waitFor(() => expect(props.onsaved).toHaveBeenCalledWith("REQ-002"));
        click(field.save(second));
        await vi.waitFor(() => expect(fileItems(env)).toHaveLength(3));
        expect(fileItems(env).map((i: { id: string; statement: string }) => [i.id, i.statement])).toEqual([
          ["REQ-001", "Export CSV"], ["REQ-002", "First"], ["REQ-003", "Second"],
        ]);
      });
    });
  });

  describe("when a qualifiable requirement is rejected", () => {
    it("keeps Rejected", async () => {
      const { env, target } = await setup("REQ-001", null, QUALIFIABLE);
      choose(field.status(target), "rejected");
      click(field.save(target));
      await vi.waitFor(() => expect(fileItems(env)[0].status).toBe("rejected"));
    });
  });

  describe("when a requirement links several characteristics", () => {
    const linked = () => setup("REQ-001", null, { linkedCharacteristics: ["performance", "security", "cost"] });

    it("says the others are there", async () => {
      expect((await linked()).target.querySelector(".ac-also-linked")?.textContent).toBe("Also linked: security, cost");
    });

    it("keeps them when the first is changed", async () => {
      const { env, target } = await linked();
      choose(target.querySelector<HTMLSelectElement>("select[name=linkedCharacteristic]")!, "");
      click(field.save(target));
      await vi.waitFor(() => expect(fileItems(env)[0].linkedCharacteristics).toEqual(["security", "cost"]));
    });
  });

  describe("when a requirement has qualify issues", () => {
    it("shows the first", async () => {
      expect((await setup("REQ-001")).target.querySelector(".ac-callout-orange")?.textContent).toContain("Source is missing.");
    });
  });

  describe("when a decision is linked", () => {
    it("saves the link", async () => {
      const { env, target } = await setup("REQ-001");
      choose(target.querySelector<HTMLSelectElement>('select[aria-label="Link a decision"]')!, "0001");
      click(field.save(target));
      await vi.waitFor(() => expect(fileItems(env)[0].adrIds).toEqual(["0001"]));
    });
  });

  describe("when it is deleted and confirmed", () => {
    const deleted = async () => {
      const loaded = await setup("REQ-001");
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      await vi.waitFor(() => expect(loaded.props.onclose).toHaveBeenCalled());
      return loaded;
    };

    it("asks first", async () => {
      expect((await deleted()).dialogs.confirmations[0]).toMatchObject({ title: "Delete this requirement?", confirmText: "Delete" });
    });

    it("closes the editor", async () => {
      expect((await deleted()).props.onclose).toHaveBeenCalled();
    });

    it("removes the requirement", async () => {
      expect(fileItems((await deleted()).env)).toEqual([]);
    });
  });

  describe("when it is deleted and declined", () => {
    const declined = async () => {
      const loaded = await setup("REQ-001");
      loaded.dialogs.confirmAnswer = false;
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      await vi.waitFor(() => expect(loaded.dialogs.confirmations).toHaveLength(1));
      return loaded;
    };

    it("keeps the requirement", async () => {
      expect(fileItems((await declined()).env)).toHaveLength(1);
    });

    it("keeps the editor open", async () => {
      expect((await declined()).props.onclose).not.toHaveBeenCalled();
    });
  });

  describe("when opened on a missing requirement", () => {
    it("closes", async () => {
      const { props } = await setup("REQ-404");
      await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
    });

    it("says it no longer exists", async () => {
      const { props, notifier } = await setup("REQ-404");
      await vi.waitFor(() => expect(props.onclose).toHaveBeenCalled());
      expect(notifier.messages).toContain("That requirement no longer exists");
    });
  });

  describe("when it links a characteristic", () => {
    it("opens the characteristic's quality record from its link", async () => {
      const env = makeApp();
      await seedProject(env.vault, "P");
      await env.vault.seed("P/requirements/requirements.json", `${JSON.stringify({ items: [{ ...existing, linkedCharacteristics: ["q1"] }] }, null, 2)}\n`);
      await env.vault.seed("P/quality/characteristics.json", `${JSON.stringify({ items: [newQualityItem("performance", "q1")], tradeoffs: [] }, null, 2)}\n`);
      const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
      await project.reload();
      const navigate = vi.fn();
      const props = { host: { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() }, project, id: "REQ-001", seed: null, onclose: vi.fn(), onsaved: vi.fn() };
      const target = render(RequirementEditor, props, uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs() }, navigationContext(navigate)));
      click(target.querySelector<HTMLButtonElement>(".ac-open-link")!);
      expect(navigate).toHaveBeenCalledWith("quality", "q1");
    });
  });
});
