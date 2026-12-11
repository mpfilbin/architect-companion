// tests/ui/requirements/RequirementsModule.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ELICITATION } from "../../../src/domain/catalog";
import { requirementsForQuestion } from "../../../src/domain/requirements";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import RequirementsModule from "../../../src/ui/requirements/RequirementsModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const items = () => [
  { id: "REQ-001", statement: "The search must be fast", type: "functional", priority: "must", source: "", status: "captured",
    acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "" },
  { id: "REQ-002", statement: "Export invoices as CSV within 2 seconds", type: "functional", priority: "should", source: "Finance",
    status: "qualified", acceptanceCriteria: "Given…", linkedCharacteristics: [], adrIds: [], notes: "" },
];
const rejected = () => ({ ...items()[0], id: "REQ-003", statement: "Vague and unsourced", status: "rejected" });

async function setup(tab: string | null = null, seed: object[] = items()) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/requirements/requirements.json", `${JSON.stringify({ items: seed }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const target = render(RequirementsModule, { host, project, item: null, tab, onroute });
  return { env, target, onroute };
}

describe("The Requirements module", () => {
  describe("when the register has requirements", () => {
    it("is titled Requirements", async () => {
      expect((await setup()).target.querySelector("h2")?.textContent).toBe("Requirements");
    });

    it("counts those needing qualification", async () => {
      expect((await setup()).target.textContent).toContain("1 need qualification");
    });

    it("shows the app's columns", async () => {
      expect([...(await setup()).target.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["ID", "Statement", "Type", "Priority", "Status"]);
    });

    it("has a row for each requirement", async () => {
      expect((await setup()).target.querySelectorAll("tbody tr")).toHaveLength(2);
    });

    it("opens a requirement when its row is clicked", async () => {
      const { target, onroute } = await setup();
      click(target.querySelectorAll<HTMLTableRowElement>("tbody tr")[1]);
      expect(onroute).toHaveBeenCalledWith("REQ-002", "register");
    });

    it("has a button in each row to open it from the keyboard", async () => {
      const { target } = await setup();
      expect([...target.querySelectorAll("tbody tr button.ac-link")].map((b) => b.textContent)).toEqual(["The search must be fast", "Export invoices as CSV within 2 seconds"]);
    });

    it("opens it once when that button is clicked", async () => {
      const { target, onroute } = await setup();
      click(target.querySelector<HTMLButtonElement>("tbody tr button.ac-link")!);
      expect(onroute.mock.calls).toEqual([["REQ-001", "register"]]);
    });
  });

  describe("when a requirement is rejected", () => {
    const seed = () => [items()[1], rejected()];

    it("counts it as captured", async () => {
      expect((await setup(null, seed())).target.textContent).toContain("2 captured");
    });

    it("does not ask for it to be qualified", async () => {
      expect((await setup(null, seed())).target.textContent).not.toContain("need qualification");
    });

    it("flags nothing on the Qualify tab", async () => {
      expect((await setup("qualify", seed())).target.textContent).toContain("Nothing flagged");
    });
  });

  describe("when there are no requirements", () => {
    it("says so", async () => {
      expect((await setup(null, [])).target.textContent).toContain("No requirements yet");
    });

    it("counts none captured", async () => {
      expect((await setup(null, [])).target.textContent).toContain("0 captured");
    });

    it("opens a new draft from Add", async () => {
      const { target, onroute } = await setup(null, []);
      click(target.querySelector<HTMLButtonElement>(".ac-add")!);
      expect(onroute).toHaveBeenCalledWith("", "register");
    });
  });

  describe("on the Qualify tab", () => {
    it("lists a flagged requirement", async () => {
      expect((await setup("qualify")).target.textContent).toContain("REQ-001 The search must be fast");
    });

    it("says why it is flagged", async () => {
      expect((await setup("qualify")).target.textContent).toContain("Wording is vague.");
    });

    it("leaves out one that is fine", async () => {
      expect((await setup("qualify")).target.textContent).not.toContain("REQ-002 Export");
    });
  });

  describe("on the Elicit tab", () => {
    it("captures a question as a new draft", async () => {
      const { target, onroute } = await setup("elicit");
      click(target.querySelector<HTMLButtonElement>(".ac-capture")!);
      expect(onroute).toHaveBeenCalledWith("", "elicit");
    });

    describe("with nothing captured", () => {
      const cards = async () => [...(await setup("elicit", [])).target.querySelectorAll(".ac-elicit-card")];

      it("shows each elicitation group as a card", async () => {
        expect((await cards()).map((c) => c.querySelector("h3")?.textContent)).toEqual(ELICITATION.map((g) => g.category));
      });

      it("shows the type that Capture creates", async () => {
        expect((await cards())[0].querySelector(".ac-elicit-type")?.textContent).toBe("Functional");
      });

      it("counts the questions captured", async () => {
        expect((await cards())[0].querySelector(".ac-elicit-progress")?.textContent).toBe(`0 of ${ELICITATION[0].questions.length} captured`);
      });

      it("offers Capture on every question", async () => {
        const { target } = await setup("elicit", []);
        expect([...target.querySelectorAll(".ac-capture")].filter((b) => b.textContent !== "Capture")).toEqual([]);
      });
    });

    describe("with one question captured", () => {
      const captured = async () => {
        const question = ELICITATION[0].questions[1];
        const draft = { ...items()[0], id: "REQ-003", statement: "First release scope", notes: `Asked in the kickoff.\n${question}` };
        const { target, onroute } = await setup("elicit", [...items(), draft]);
        const card = target.querySelector(".ac-elicit-card")!;
        return { card, rows: [...card.querySelectorAll(".ac-elicit-question")], onroute };
      };

      it("counts it", async () => {
        expect((await captured()).card.querySelector(".ac-elicit-progress")?.textContent).toBe(`1 of ${ELICITATION[0].questions.length} captured`);
      });

      it("marks it with a check", async () => {
        expect((await captured()).rows[1].querySelector(".ac-captured-mark")?.textContent).toBe("✓");
      });

      it("offers Capture another for it", async () => {
        expect((await captured()).rows[1].querySelector(".ac-capture")?.textContent).toBe("Capture another");
      });

      it("links to its requirement", async () => {
        expect((await captured()).rows[1].querySelector("button.ac-link")?.textContent).toBe("REQ-003");
      });

      it("opens that requirement from the link", async () => {
        const { rows, onroute } = await captured();
        click(rows[1].querySelector<HTMLButtonElement>("button.ac-link")!);
        expect(onroute).toHaveBeenCalledWith("REQ-003", "elicit");
      });

      it("leaves another question unmarked", async () => {
        expect((await captured()).rows[0].querySelector(".ac-captured-mark")).toBeNull();
      });

      it("offers plain Capture for another question", async () => {
        expect((await captured()).rows[0].querySelector(".ac-capture")?.textContent).toBe("Capture");
      });
    });
  });
});

describe("Finding the requirements for a question", () => {
  it("finds those whose notes contain it, ignoring surrounding whitespace", () => {
    const q = "What budget or date cannot move?";
    const found = requirementsForQuestion(q, [{ ...items()[0], notes: `  ${q}  ` }, { ...items()[1], notes: "unrelated" }] as never);
    expect(found.map((r) => r.id)).toEqual(["REQ-001"]);
  });
});
