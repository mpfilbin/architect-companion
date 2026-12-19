// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import PrincipleEditor from "../../../src/principles/screens/PrincipleEditor.svelte";
import { navigationContext } from "../../../src/ui/navigation";
import { expectFieldsHelped } from "../../support/field-help";
import { principlesProject, existing } from "../../support/principles";
import { click, render } from "../../support/svelte";

async function editor(id: string, items: unknown[] = [existing()], navigate = vi.fn()) {
  const env = await principlesProject(items);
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

describe("The principle editor", () => {
  beforeEach(() => resetObsidianStandIn());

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
        await vi.waitUntil(() => saved()[0].links?.length === 1);
        click(target.querySelector<HTMLButtonElement>('button[aria-label="Unlink decision 0001"]')!);
        await vi.waitUntil(() => !save().disabled);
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
      await vi.waitUntil(() => saved()[0].notes === "edited");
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
