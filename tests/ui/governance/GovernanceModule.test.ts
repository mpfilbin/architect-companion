// @vitest-environment jsdom
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { blankChangeRequest } from "../../../src/domain/change-requests";
import { blankReview } from "../../../src/domain/reviews";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import GovernanceModule from "../../../src/ui/governance/GovernanceModule.svelte";
import ChangeEditor from "../../../src/ui/governance/ChangeEditor.svelte";
import ReviewEditor from "../../../src/ui/governance/ReviewEditor.svelte";
import { navigationContext } from "../../../src/ui/navigation";
import { uiPortsContext } from "../../../src/ui/ports";
import { ProjectState } from "../../../src/ui/state";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { expectFieldsHelped } from "../../support/field-help";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const FILE = "P/governance/reviews.json";
const CHANGES = "P/governance/change-requests.json";
const request = { ...blankChangeRequest([]), name: "Second provider" };
const existing = { ...blankReview([]), name: "Payments split" };

async function project(items: unknown[], changes: unknown[] = []) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  if (items.length) await env.vault.seed(FILE, JSON.stringify({ items }));
  if (changes.length) await env.vault.seed(CHANGES, JSON.stringify({ items: changes }));
  await env.vault.seed("P/decisions/0001-a.md", '---\nid: "0001"\ntitle: "Accept the old queue"\n---\n');
  await env.vault.seed("P/roadmap/roadmap.json", JSON.stringify({ transitions: [], workPackages: [{ id: "WP-001", name: "Split orders", status: "done" }] }));
  await env.vault.seed("P/architecture/system.json", JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: [{ id: "b1", name: "Orders", kind: "Service" }] }));
  const notifier = new RecordingNotifier();
  const dialogs = new StubDialogs();
  const state = new ProjectState(await ProjectStore.open(env.ports, "P"), notifier);
  await state.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const saved = () => JSON.parse(env.vault.text(FILE)!).items;
  const savedChanges = () => JSON.parse(env.vault.text(CHANGES)!).items;
  const context = (extra?: Map<unknown, unknown>) => uiPortsContext({ notifier, dialogs }, extra);
  return { env, state, host, saved, savedChanges, notifier, dialogs, context };
}

/** A form's helpers: type into a field, choose in a select, and find Save. */
function formHelpers(target: HTMLElement) {
  return {
    type: (selector: string, value: string) => {
      const el = target.querySelector<HTMLInputElement>(selector)!;
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      flushSync();
    },
    choose: (selector: string, value: string) => {
      const el = target.querySelector<HTMLSelectElement>(selector)!;
      el.value = value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
      flushSync();
    },
    save: () => target.querySelector<HTMLButtonElement>(".ac-save")!,
  };
}

async function editor(id: string, items: unknown[] = [existing], navigate = vi.fn()) {
  const env = await project(items);
  const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
  const target = render(ReviewEditor, props, env.context(navigationContext(navigate)));
  return { ...env, props, target, ...formHelpers(target), navigate };
}

async function module(tab: string | null, items: unknown[] = [], changes: unknown[] = [], item: string | null = null) {
  const env = await project(items, changes);
  const onroute = vi.fn();
  const target = render(GovernanceModule, { host: env.host, project: env.state, item, tab, onroute }, env.context());
  return { ...env, onroute, target };
}
const invalid = (el: Element) => [el.classList.contains("ac-invalid"), el.getAttribute("aria-invalid")];
const checkboxes = (list: Element) => [...list.querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
const lists = (target: HTMLElement) => [...target.querySelectorAll(".ac-toggle-list")];

describe("The governance module's reviews", () => {
  describe("when there are no reviews", () => {
    it("is titled Governance", async () => {
      expect((await module(null)).target.querySelector("h2")?.textContent).toBe("Governance");
    });

    it("explains itself", async () => {
      expect((await module(null)).target.textContent).toContain("No compliance reviews yet");
    });

    it("offers to add one", async () => {
      expect((await module(null)).target.querySelector(".ac-add")?.textContent).toBe("Add compliance review");
    });

    it("starts a new review", async () => {
      const { target, onroute } = await module(null);
      click(target.querySelector<HTMLButtonElement>(".ac-add")!);
      expect(onroute).toHaveBeenCalledWith("", "reviews");
    });
  });

  describe("when reviews are listed", () => {
    const listed = () => module(null, [
      { ...existing, workPackageIds: ["WP-001"], blockIds: ["b1"], reviewer: "Sam" },
      { ...existing, id: "REV-002", name: "Orders split", status: "done", outcome: "non-compliant", date: "2027-03-14" },
    ]);
    const rows = async () => [...(await listed()).target.querySelectorAll("tbody tr")];

    it("counts them in the header", async () => {
      expect((await listed()).target.textContent).toContain("1 of 2 done · 1 non-compliant");
    });

    it("says how many items a review covers, and who reviews it", async () => {
      expect((await rows())[0].textContent).toContain("2 items reviewed · Sam");
    });

    it("shows a review's status", async () => {
      expect((await rows())[0].textContent).toContain("Planned");
    });

    it("shows no outcome until it is done", async () => {
      expect((await rows())[0].querySelector(".ac-badge")).toBeNull();
    });

    it("shows a done review's outcome", async () => {
      expect((await rows())[1].querySelector(".ac-badge-red")?.textContent).toBe("Non-compliant");
    });

    it("shows its date", async () => {
      expect((await rows())[1].textContent).toContain("2027-03-14");
    });

    it("opens one from its row", async () => {
      const { target, onroute } = await listed();
      click(target.querySelectorAll<HTMLElement>("tbody tr")[1]);
      expect(onroute).toHaveBeenCalledWith("REV-002", "reviews");
    });
  });

  describe("when opened on a review", () => {
    it("shows the editor", async () => {
      expect((await module("reviews", [existing], [], "REV-001")).target.querySelector("h2")?.textContent).toBe("REV-001");
    });
  });
});

describe("The review editor", () => {
  describe("when creating a review", () => {
    it("is titled New compliance review", async () => {
      expect((await editor("")).target.querySelector("h2")?.textContent).toBe("New compliance review");
    });

    it("cannot be saved without a name", async () => {
      expect((await editor("")).save().disabled).toBe(true);
    });

    describe("once it has a name", () => {
      const saved = async () => {
        const world = await editor("");
        world.type("input[name=name]", "Orders split");
        click(world.save());
        await vi.waitFor(() => expect(world.props.onsaved).toHaveBeenCalled());
        return world;
      };

      it("reports the new id", async () => {
        expect((await saved()).props.onsaved).toHaveBeenCalledWith("REV-002");
      });

      it("writes it as planned and not assessed", async () => {
        expect((await saved()).saved()[1]).toMatchObject({ id: "REV-002", name: "Orders split", status: "planned", outcome: "not-assessed" });
      });

      it("says it was saved", async () => {
        expect((await saved()).notifier.messages).toContain("Review saved");
      });
    });
  });

  describe("when a done review has an outcome", () => {
    it("gives every field help", async () => {
      const { target, choose } = await editor("REV-001");
      choose("select[name=status]", "done");
      choose("select[name=outcome]", "departure");
      expectFieldsHelped(target, 11);
    });
  });

  describe("the date", () => {
    const dateField = async () => {
      const world = await editor("REV-001");
      return { ...world, input: world.target.querySelector<HTMLInputElement>("input[name=date]")! };
    };

    it("is a date field", async () => {
      expect((await dateField()).input.type).toBe("date");
    });

    it("opens its calendar when entered", async () => {
      const { input } = await dateField();
      const showPicker = vi.fn();
      input.showPicker = showPicker;
      input.dispatchEvent(new FocusEvent("focus"));
      expect(showPicker).toHaveBeenCalledTimes(1);
    });

    it("copes when the browser refuses to open the calendar", async () => {
      const { input } = await dateField();
      input.showPicker = () => {
        throw new DOMException("needs a user gesture", "NotAllowedError");
      };
      expect(() => input.dispatchEvent(new FocusEvent("focus"))).not.toThrow();
    });

    it("works where the browser cannot open a calendar", async () => {
      const { input } = await dateField();
      expect(() => input.dispatchEvent(new FocusEvent("focus"))).not.toThrow();
    });

    it("is saved", async () => {
      const { type, save, saved } = await dateField();
      type("input[name=date]", "2027-03-14");
      click(save());
      await vi.waitFor(() => expect(saved()[0].date).toBe("2027-03-14"));
    });
  });

  describe("the outcome", () => {
    it("is not asked for while the review is planned", async () => {
      expect((await editor("REV-001")).target.querySelector("select[name=outcome]")).toBeNull();
    });

    it("lets a planned review be saved", async () => {
      const { type, save } = await editor("REV-001");
      type("input[name=name]", "Orders split");
      expect(save().disabled).toBe(false);
    });

    describe("once the review is done", () => {
      const done = async () => {
        const world = await editor("REV-001");
        world.choose("select[name=status]", "done");
        return { ...world, outcome: world.target.querySelector<HTMLSelectElement>("select[name=outcome]")! };
      };

      it("is asked for", async () => {
        expect((await done()).outcome).not.toBeNull();
      });

      it("is required, marking it red", async () => {
        expect(invalid((await done()).outcome)).toEqual([true, "true"]);
      });

      it("keeps the review from being saved until it is chosen", async () => {
        expect((await done()).save().disabled).toBe(true);
      });

      it("raises no warning", async () => {
        expect((await done()).target.querySelector(".ac-callout-orange")).toBeNull();
      });

      describe("and chosen", () => {
        it("clears the red mark", async () => {
          const { choose, outcome } = await done();
          choose("select[name=outcome]", "compliant");
          expect(invalid(outcome)).toEqual([false, "false"]);
        });

        it("lets the review be saved", async () => {
          const { choose, save } = await done();
          choose("select[name=outcome]", "compliant");
          expect(save().disabled).toBe(false);
        });
      });
    });
  });

  describe("the departure", () => {
    const departing = async () => {
      const world = await editor("REV-001");
      world.choose("select[name=status]", "done");
      return world;
    };
    const withDeparture = async () => {
      const world = await departing();
      world.choose("select[name=outcome]", "departure");
      return { ...world, departure: world.target.querySelector<HTMLTextAreaElement>("textarea[name=departure]")! };
    };

    it("is not asked about before the outcome is a departure", async () => {
      expect((await departing()).target.querySelector("textarea[name=departure]")).toBeNull();
    });

    it("is required for that outcome, marking it red", async () => {
      expect((await withDeparture()).departure.classList.contains("ac-invalid")).toBe(true);
    });

    it("keeps the review from being saved until it is written", async () => {
      expect((await withDeparture()).save().disabled).toBe(true);
    });

    describe("once it is written", () => {
      const written = async () => {
        const world = await withDeparture();
        world.type("textarea[name=departure]", "Old queue until Q3.");
        return world;
      };

      it("clears the red mark", async () => {
        expect((await written()).departure.classList.contains("ac-invalid")).toBe(false);
      });

      it("lets the review be saved", async () => {
        expect((await written()).save().disabled).toBe(false);
      });

      it("is saved with the review", async () => {
        const { save, saved } = await written();
        click(save());
        await vi.waitFor(() => expect(saved()[0]).toMatchObject({ status: "done", outcome: "departure", departure: "Old queue until Q3." }));
      });

      it("is no longer required for another outcome", async () => {
        const { choose, save } = await written();
        choose("select[name=outcome]", "non-compliant");
        expect(save().disabled).toBe(false);
      });
    });

    it.each(["findings", "notes"])("never makes %s required", async (field) => {
      const { target } = await withDeparture();
      expect(target.querySelector(`textarea[name=${field}]`)!.classList.contains("ac-invalid")).toBe(false);
    });
  });

  describe("the work packages and blocks it covers", () => {
    const covering = () => editor("REV-001", [{ ...existing, workPackageIds: ["WP-009"], blockIds: ["b9"] }]);

    it("offers the work packages", async () => {
      expect(lists((await covering()).target)[0].textContent).toContain("WP-001 Split orders");
    });

    it("keeps a work package that has gone, marking it missing", async () => {
      expect(lists((await covering()).target)[0].textContent).toContain("WP-009 (missing work package)");
    });

    it("offers the blocks", async () => {
      expect(lists((await covering()).target)[1].textContent).toContain("Orders");
    });

    it("keeps a block that has gone, marking it missing", async () => {
      expect(lists((await covering()).target)[1].textContent).toContain("b9 (missing block)");
    });

    describe("when more are picked and saved", () => {
      const picked = async () => {
        const world = await covering();
        const [packages, blocks] = lists(world.target);
        checkboxes(packages)[0].click();
        checkboxes(blocks)[0].click();
        flushSync();
        click(world.save());
        await vi.waitFor(() => expect(world.saved()[0].workPackageIds).toHaveLength(2));
        return world;
      };

      it("adds the work package after the ones it had", async () => {
        expect((await picked()).saved()[0].workPackageIds).toEqual(["WP-009", "WP-001"]);
      });

      it("adds the block after the ones it had", async () => {
        expect((await picked()).saved()[0].blockIds).toEqual(["b9", "b1"]);
      });
    });
  });

  describe("when the decision that records a departure is linked", () => {
    const linked = async () => {
      const world = await editor("REV-001");
      world.choose('select[aria-label="Link an item"]', "decision:0001");
      return world;
    };

    it("opens it", async () => {
      const { target, navigate } = await linked();
      click([...target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0]);
      expect(navigate).toHaveBeenCalledWith("decisions", "0001-a.md");
    });

    it("saves the link", async () => {
      const { save, saved } = await linked();
      click(save());
      await vi.waitFor(() => expect(saved()[0].links).toEqual([{ kind: "decision", id: "0001" }]));
    });
  });

  describe("when it is deleted", () => {
    const asked = async () => {
      const world = await editor("REV-001");
      click(world.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      return world;
    };

    it("asks first", async () => {
      expect((await asked()).dialogs.confirmations[0]).toMatchObject({ title: "Delete this review?", confirmText: "Delete" });
    });

    describe("and declined", () => {
      const declined = async () => {
        const world = await editor("REV-001");
        world.dialogs.confirmAnswer = false;
        click(world.target.querySelector<HTMLButtonElement>(".ac-delete")!);
        await vi.waitFor(() => expect(world.dialogs.confirmations).toHaveLength(1));
        return world;
      };

      it("keeps it", async () => {
        expect((await declined()).saved()).toHaveLength(1);
      });

      it("keeps the editor open", async () => {
        expect((await declined()).props.onclose).not.toHaveBeenCalled();
      });
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked();
        await vi.waitFor(() => expect(world.props.onclose).toHaveBeenCalled());
        return world;
      };

      it("closes", async () => {
        expect((await deleted()).props.onclose).toHaveBeenCalled();
      });

      it("removes it", async () => {
        expect((await deleted()).saved()).toEqual([]);
      });
    });
  });
});

describe("The governance module's tabs", () => {
  const tabLabels = (target: HTMLElement) => [...target.querySelectorAll(".ac-tab")].map((t) => t.textContent?.trim());
  const active = (target: HTMLElement) => target.querySelector(".ac-tab.is-active")?.textContent?.trim();

  describe("when no tab is given", () => {
    it("has a tab for the reviews and one for the change requests", async () => {
      expect(tabLabels((await module(null)).target)).toEqual(["Compliance reviews", "Change requests"]);
    });

    it("opens on the reviews", async () => {
      expect(active((await module(null)).target)).toBe("Compliance reviews");
    });

    it("switches to the change requests", async () => {
      const { target, onroute } = await module(null);
      click([...target.querySelectorAll<HTMLButtonElement>(".ac-tab")][1]);
      expect(onroute).toHaveBeenCalledWith(null, "changes");
    });
  });

  describe("when the tab is not one it knows", () => {
    it("treats it as the reviews", async () => {
      expect(active((await module("other")).target)).toBe("Compliance reviews");
    });
  });

  describe("when there are no change requests", () => {
    it("opens on the change requests tab", async () => {
      expect(active((await module("changes")).target)).toBe("Change requests");
    });

    it("explains itself", async () => {
      expect((await module("changes")).target.textContent).toContain("No change requests yet");
    });

    it("offers to add one", async () => {
      expect((await module("changes")).target.querySelector(".ac-add")?.textContent).toBe("Add change request");
    });

    it("starts a new one on that tab", async () => {
      const { target, onroute } = await module("changes");
      click(target.querySelector<HTMLButtonElement>(".ac-add")!);
      expect(onroute).toHaveBeenCalledWith("", "changes");
    });
  });

  describe("when change requests are listed", () => {
    const listed = () => module("changes", [], [
      { ...request, workPackageIds: ["WP-001"], blockIds: ["b1"], source: "Finance" },
      { ...request, id: "CHG-002", name: "Retire the queue", status: "approved", assessment: "re-architecting", raisedOn: "2027-03-14" },
      { ...request, id: "CHG-003", name: "Old", status: "implemented" },
    ]);
    const rows = async () => [...(await listed()).target.querySelectorAll("tbody tr")];

    it("counts the open ones", async () => {
      expect((await listed()).target.textContent).toContain("2 of 3 open");
    });

    it("says what a request affects, and its source", async () => {
      expect((await rows())[0].textContent).toContain("2 items affected · Finance");
    });

    it("says when it is not assessed", async () => {
      expect((await rows())[0].textContent).toContain("Not assessed");
    });

    it("badges an approved request", async () => {
      expect((await rows())[1].querySelector(".ac-badge-yellow")?.textContent).toBe("Approved");
    });

    it("shows its assessment", async () => {
      expect((await rows())[1].textContent).toContain("Re-architecting");
    });

    it("shows when it was raised", async () => {
      expect((await rows())[1].textContent).toContain("2027-03-14");
    });

    it("badges an implemented request", async () => {
      expect((await rows())[2].querySelector(".ac-badge-green")?.textContent).toBe("Implemented");
    });

    it("opens one from its row", async () => {
      const { target, onroute } = await listed();
      click(target.querySelectorAll<HTMLElement>("tbody tr")[1]);
      expect(onroute).toHaveBeenCalledWith("CHG-002", "changes");
    });
  });

  describe("when opened on a change request", () => {
    it("shows its editor", async () => {
      expect((await module("changes", [], [request], "CHG-001")).target.querySelector("h2")?.textContent).toBe("CHG-001");
    });

    it("shows the raised date field", async () => {
      expect((await module("changes", [], [request], "CHG-001")).target.querySelector("input[name=raisedOn]")).not.toBeNull();
    });

    it("returns to the tab it was opened from", async () => {
      const { target, onroute } = await module("changes", [], [request], "CHG-001");
      click(target.querySelector<HTMLButtonElement>('button[aria-label="All change requests"]')!);
      await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith(null, "changes"));
    });
  });
});

describe("The change request editor", () => {
  async function changeEditor(id: string, changes: unknown[] = [request], navigate = vi.fn()) {
    const env = await project([{ ...existing, name: "Payments split" }], changes);
    const props = { host: env.host, project: env.state, id, onclose: vi.fn(), onsaved: vi.fn() };
    const target = render(ChangeEditor, props, env.context(navigationContext(navigate)));
    return { ...env, props, target, ...formHelpers(target), navigate };
  }

  describe("when creating a change request", () => {
    it("is titled New change request", async () => {
      expect((await changeEditor("")).target.querySelector("h2")?.textContent).toBe("New change request");
    });

    it("cannot be saved without a name", async () => {
      expect((await changeEditor("")).save().disabled).toBe(true);
    });

    describe("once it has a name", () => {
      const saved = async () => {
        const world = await changeEditor("");
        world.type("input[name=name]", "Retire the queue");
        click(world.save());
        await vi.waitFor(() => expect(world.props.onsaved).toHaveBeenCalled());
        return world;
      };

      it("reports the new id", async () => {
        expect((await saved()).props.onsaved).toHaveBeenCalledWith("CHG-002");
      });

      it("writes it as raised and not assessed", async () => {
        expect((await saved()).savedChanges()[1]).toMatchObject({ id: "CHG-002", name: "Retire the queue", status: "raised", assessment: "not-assessed" });
      });

      it("says it was saved", async () => {
        expect((await saved()).notifier.messages).toContain("Change request saved");
      });
    });
  });

  describe("when editing one", () => {
    it("gives every field help", async () => {
      expectFieldsHelped((await changeEditor("CHG-001")).target, 12);
    });
  });

  describe("when a request has moved on without an assessment", () => {
    it("raises no warning at first", async () => {
      expect((await changeEditor("CHG-001")).target.querySelector(".ac-callout-orange")).toBeNull();
    });

    it("warns once its status is assessed", async () => {
      const { target, choose } = await changeEditor("CHG-001");
      choose("select[name=status]", "assessed");
      expect(target.querySelector(".ac-callout-orange")?.textContent).toContain("choose an assessment");
    });

    it("stops warning once an assessment is chosen", async () => {
      const { target, choose } = await changeEditor("CHG-001");
      choose("select[name=status]", "assessed");
      choose("select[name=assessment]", "re-architecting");
      expect(target.querySelector(".ac-callout-orange")).toBeNull();
    });
  });

  describe("the assessment", () => {
    it("describes each choice", async () => {
      const { target } = await changeEditor("CHG-001");
      expect([...target.querySelectorAll<HTMLOptionElement>("select[name=assessment] option")].map((o) => o.textContent)).toEqual([
        "Not assessed: Nobody has judged how big it is yet.",
        "Simplification: A small change inside the current architecture.",
        "Incremental: Needs work, such as a work package, but no new cycle.",
        "Re-architecting: Needs a new ADM cycle.",
      ]);
    });

    it("saves the choice", async () => {
      const { choose, save, savedChanges } = await changeEditor("CHG-001");
      choose("select[name=assessment]", "incremental");
      click(save());
      await vi.waitFor(() => expect(savedChanges()[0].assessment).toBe("incremental"));
    });
  });

  describe("the raised date", () => {
    it("is the shared date field", async () => {
      expect((await changeEditor("CHG-001")).target.querySelector<HTMLInputElement>("input[name=raisedOn]")!.type).toBe("date");
    });

    it("opens its calendar when entered", async () => {
      const { target } = await changeEditor("CHG-001");
      const input = target.querySelector<HTMLInputElement>("input[name=raisedOn]")!;
      const showPicker = vi.fn();
      input.showPicker = showPicker;
      input.dispatchEvent(new FocusEvent("focus"));
      expect(showPicker).toHaveBeenCalledTimes(1);
    });

    it("is saved", async () => {
      const { type, save, savedChanges } = await changeEditor("CHG-001");
      type("input[name=raisedOn]", "2027-03-14");
      click(save());
      await vi.waitFor(() => expect(savedChanges()[0].raisedOn).toBe("2027-03-14"));
    });
  });

  describe("the reviews, work packages and blocks it affects", () => {
    const affecting = () => changeEditor("CHG-001", [{ ...request, reviewIds: ["REV-009"], workPackageIds: ["WP-009"], blockIds: ["b9"] }]);

    it.each([
      [0, "REV-001 Payments split", "REV-009 (missing review)"],
      [1, "WP-001 Split orders", "WP-009 (missing work package)"],
      [2, "Orders", "b9 (missing block)"],
    ])("offers what exists, and keeps what has gone, in list %i", async (index, present, missing) => {
      const text = lists((await affecting()).target)[index].textContent;
      expect([text, text]).toEqual([expect.stringContaining(present), expect.stringContaining(missing)]);
    });

    describe("when more are picked and saved", () => {
      const picked = async () => {
        const world = await affecting();
        for (const list of lists(world.target)) checkboxes(list)[0].click();
        flushSync();
        click(world.save());
        await vi.waitFor(() => expect(world.savedChanges()[0].reviewIds).toHaveLength(2));
        return world;
      };

      it("adds the review after the ones it had", async () => {
        expect((await picked()).savedChanges()[0].reviewIds).toEqual(["REV-009", "REV-001"]);
      });

      it("adds the work package after the ones it had", async () => {
        expect((await picked()).savedChanges()[0].workPackageIds).toEqual(["WP-009", "WP-001"]);
      });

      it("adds the block after the ones it had", async () => {
        expect((await picked()).savedChanges()[0].blockIds).toEqual(["b9", "b1"]);
      });
    });
  });

  describe("when the decision it produces is linked", () => {
    const linked = async () => {
      const world = await changeEditor("CHG-001");
      world.choose('select[aria-label="Link an item"]', "decision:0001");
      return world;
    };

    it("opens it", async () => {
      const { target, navigate } = await linked();
      click([...target.querySelectorAll<HTMLButtonElement>(".ac-links .ac-link")][0]);
      expect(navigate).toHaveBeenCalledWith("decisions", "0001-a.md");
    });

    it("saves the link", async () => {
      const { save, savedChanges } = await linked();
      click(save());
      await vi.waitFor(() => expect(savedChanges()[0].links).toEqual([{ kind: "decision", id: "0001" }]));
    });
  });

  describe("when it is deleted", () => {
    const asked = async () => {
      const world = await changeEditor("CHG-001");
      click(world.target.querySelector<HTMLButtonElement>(".ac-delete")!);
      return world;
    };

    it("asks first", async () => {
      expect((await asked()).dialogs.confirmations[0]).toMatchObject({ title: "Delete this change request?", confirmText: "Delete" });
    });

    describe("and declined", () => {
      const declined = async () => {
        const world = await changeEditor("CHG-001");
        world.dialogs.confirmAnswer = false;
        click(world.target.querySelector<HTMLButtonElement>(".ac-delete")!);
        await vi.waitFor(() => expect(world.dialogs.confirmations).toHaveLength(1));
        return world;
      };

      it("keeps it", async () => {
        expect((await declined()).savedChanges()).toHaveLength(1);
      });

      it("keeps the editor open", async () => {
        expect((await declined()).props.onclose).not.toHaveBeenCalled();
      });
    });

    describe("and confirmed", () => {
      const deleted = async () => {
        const world = await asked();
        await vi.waitFor(() => expect(world.props.onclose).toHaveBeenCalled());
        return world;
      };

      it("closes", async () => {
        expect((await deleted()).props.onclose).toHaveBeenCalled();
      });

      it("removes it", async () => {
        expect((await deleted()).savedChanges()).toEqual([]);
      });
    });
  });
});
