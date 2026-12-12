// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { blankPrinciple } from "../../../src/domain/principles";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { navigationContext } from "../../../src/ui/navigation";
import { uiPortsContext } from "../../../src/ui/ports";
import PrincipleEditor from "../../../src/ui/principles/PrincipleEditor.svelte";
import PrinciplesModule from "../../../src/ui/principles/PrinciplesModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { expectFieldsHelped } from "../../support/field-help";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/principles/principles.json";
const existing = () => ({ ...blankPrinciple([]), name: "Buy before build", statement: "Prefer products.", category: "technology" as const });

async function project(items: unknown[]) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (items.length) await env.vault.seed(FILE, JSON.stringify({ items }));
  await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "Use Kafka"\n---\n');
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const state = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const saved = () => JSON.parse(env.vault.text(FILE)!).items;
  const context = (extra?: Map<unknown, unknown>) => uiPortsContext({ notifier, dialogs }, extra);
  return { env, state, host, saved, notifier, dialogs, context };
}

async function module(items: unknown[]) {
  const { state, host, context } = await project(items);
  const onroute = vi.fn();
  return { onroute, target: render(PrinciplesModule, { host, project: state, item: null, onroute }, context()) };
}

async function editor(id: string, items: unknown[] = [existing()], navigate = vi.fn()) {
  const env = await project(items);
  const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
  const target = render(PrincipleEditor, props, env.context(navigationContext(navigate)));
  const type = (selector: string, value: string) => {
    const el = target.querySelector<HTMLInputElement>(selector)!;
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    flushSync();
  };
  const choose = (selector: string, value: string) => {
    const el = target.querySelector<HTMLSelectElement>(selector)!;
    el.value = value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    flushSync();
  };
  const save = () => target.querySelector<HTMLButtonElement>(".ac-save")!;
  return { ...env, props, target, type, choose, save, navigate };
}

describe("The Principles module", () => {
  describe("when there are no principles", () => {
    it("explains itself", async () => {
      expect((await module([])).target.textContent).toContain("No principles yet");
    });

    it("starts a new one from Add", async () => {
      const { target, onroute } = await module([]);
      click(target.querySelector<HTMLButtonElement>(".ac-add")!);
      expect(onroute).toHaveBeenCalledWith("");
    });
  });

  describe("when there are principles", () => {
    const loaded = () => module([existing(), { ...existing(), id: "PRN-002", name: "Data has one owner", status: "accepted" }]);
    const rows = (target: HTMLElement) => [...target.querySelectorAll("tbody tr")];

    it("counts those accepted", async () => {
      expect((await loaded()).target.textContent).toContain("1 of 2 accepted");
    });

    it("lists a principle's name", async () => {
      expect(rows((await loaded()).target)[0].textContent).toContain("Buy before build");
    });

    it("lists its category", async () => {
      expect(rows((await loaded()).target)[0].textContent).toContain("Technology");
    });

    it("lists its status", async () => {
      expect(rows((await loaded()).target)[1].textContent).toContain("Accepted");
    });

    it("opens a principle when its row is clicked", async () => {
      const { target, onroute } = await loaded();
      click(rows(target)[1] as HTMLElement);
      expect(onroute).toHaveBeenCalledWith("PRN-002");
    });
  });
});

describe("The principle editor", () => {
  describe("when creating a principle", () => {
    it("is titled New principle", async () => {
      expect((await editor("")).target.querySelector("h2")?.textContent).toBe("New principle");
    });

    it("keeps Save disabled without a name", async () => {
      expect((await editor("")).save().disabled).toBe(true);
    });

    it("keeps Save disabled with a name but no statement", async () => {
      const { type, save } = await editor("");
      type("input[name=name]", "Data has one owner");
      expect(save().disabled).toBe(true);
    });

    describe("once it has a name and a statement, and is saved", () => {
      const created = async () => {
        const loaded = await editor("");
        loaded.type("input[name=name]", "Data has one owner");
        loaded.type("textarea[name=statement]", "Each dataset has an accountable team.");
        click(loaded.save());
        await vi.waitFor(() => expect(loaded.props.onsaved).toHaveBeenCalled());
        return loaded;
      };

      it("numbers it after the existing one", async () => {
        expect((await created()).props.onsaved).toHaveBeenCalledWith("PRN-002");
      });

      it("writes it as proposed", async () => {
        expect((await created()).saved()[1]).toMatchObject({ id: "PRN-002", name: "Data has one owner", status: "proposed" });
      });

      it("says it was saved", async () => {
        const loaded = await created();
        expect(loaded.notifier.messages).toContain("Principle saved");
      });
    });
  });

  describe("when editing a principle", () => {
    it("gives every field help", async () => {
      expectFieldsHelped((await editor("PRN-001")).target, 9);
    });
  });

  describe("when the status is accepted", () => {
    it("shows no warning before", async () => {
      expect((await editor("PRN-001")).target.querySelector(".ac-callout-orange")).toBeNull();
    });

    it("warns that an accepted principle should explain why it holds", async () => {
      const { target, choose } = await editor("PRN-001");
      choose("select[name=status]", "accepted");
      expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("why it holds");
    });
  });

  describe("when a decision is linked", () => {
    const linked = async () => {
      const loaded = await editor("PRN-001");
      loaded.choose('select[aria-label="Link a decision"]', "decision:0001");
      return loaded;
    };
    const openLink = (target: HTMLElement) => [...target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0];

    it("shows it by id and title", async () => {
      expect(openLink((await linked()).target).textContent).toBe("0001 Use Kafka");
    });

    it("opens the decision from its link", async () => {
      const { target, navigate } = await linked();
      click(openLink(target));
      expect(navigate).toHaveBeenCalledWith("decisions", "0001-a.md");
    });

    it("stops offering it again", async () => {
      expect((await linked()).target.querySelector<HTMLSelectElement>('select[aria-label="Link a decision"]')!.disabled).toBe(true);
    });

    it("saves the link", async () => {
      const { save, saved } = await linked();
      click(save());
      await vi.waitFor(() => expect(saved()[0].links).toEqual([{ kind: "decision", id: "0001" }]));
    });

    describe("and then unlinked", () => {
      it("saves no links", async () => {
        const { target, save, saved } = await linked();
        click(save());
        await vi.waitFor(() => expect(saved()[0].links).toHaveLength(1));
        click(target.querySelector<HTMLButtonElement>('button[aria-label="Unlink decision 0001"]')!);
        await vi.waitFor(() => expect(save().disabled).toBe(false));
        click(save());
        await vi.waitFor(() => expect(saved()[0].links).toEqual([]));
      });
    });
  });

  describe("when a link points at a missing decision, and another at something it cannot show", () => {
    const links = [{ kind: "decision", id: "0009" }, { kind: "stakeholder", id: "STK-001" }];
    const opened = () => editor("PRN-001", [{ ...existing(), links }]);

    it("marks the missing decision", async () => {
      expect((await opened()).target.querySelector(".ac-links")?.textContent).toContain("0009 (missing decision)");
    });

    it("does not show the other link", async () => {
      expect((await opened()).target.querySelector(".ac-links")?.textContent).not.toContain("STK-001");
    });

    it("keeps both links when the principle is saved", async () => {
      const { type, save, saved } = await opened();
      type("textarea[name=notes]", "edited");
      click(save());
      await vi.waitFor(() => expect(saved()[0].notes).toBe("edited"));
      expect(saved()[0].links).toEqual(links);
    });
  });

  describe("when it is deleted", () => {
    const deleted = async () => {
      const loaded = await editor("PRN-001");
      click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      return loaded;
    };

    it("asks first", async () => {
      expect((await deleted()).dialogs.confirmations[0]).toMatchObject({ title: "Delete this principle?", confirmText: "Delete" });
    });

    describe("and confirmed", () => {
      const confirmed = async () => {
        const loaded = await deleted();
        await vi.waitFor(() => expect(loaded.props.onclose).toHaveBeenCalled());
        return loaded;
      };

      it("closes the editor", async () => {
        expect((await confirmed()).props.onclose).toHaveBeenCalled();
      });

      it("removes the principle", async () => {
        expect((await confirmed()).saved()).toEqual([]);
      });
    });

    describe("and declined", () => {
      const declined = async () => {
        const loaded = await editor("PRN-001");
        loaded.dialogs.confirmAnswer = false;
        click(loaded.target.querySelector<HTMLButtonElement>(".ac-delete")!);
        await vi.waitFor(() => expect(loaded.dialogs.confirmations).toHaveLength(1));
        return loaded;
      };

      it("keeps the principle", async () => {
        expect((await declined()).saved()).toHaveLength(1);
      });

      it("keeps the editor open", async () => {
        expect((await declined()).props.onclose).not.toHaveBeenCalled();
      });
    });
  });
});
