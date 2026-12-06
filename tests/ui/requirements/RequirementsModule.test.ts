// tests/ui/requirements/RequirementsModule.test.ts
// @vitest-environment jsdom
import { flushSync } from "svelte";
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

const items = [
  { id: "REQ-001", statement: "The search must be fast", type: "functional", priority: "must", source: "", status: "captured",
    acceptanceCriteria: "", linkedCharacteristics: [], adrIds: [], notes: "" },
  { id: "REQ-002", statement: "Export invoices as CSV within 2 seconds", type: "functional", priority: "should", source: "Finance",
    status: "qualified", acceptanceCriteria: "Given…", linkedCharacteristics: [], adrIds: [], notes: "" },
];

async function setup(tab: string | null = null, seed = items) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/requirements/requirements.json", `${JSON.stringify({ items: seed }, null, 2)}\n`);
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn() };
  const target = render(RequirementsModule, { host, project, item: null, tab, onroute });
  return { env, target, onroute };
}

describe("RequirementsModule", () => {
  it("shows the register with the app's columns and subtitle", async () => {
    const { target, onroute } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("Requirements");
    expect(target.textContent).toContain("1 need qualification");
    expect([...target.querySelectorAll("th")].map((th) => th.textContent)).toEqual(["ID", "Statement", "Type", "Priority", "Status"]);
    expect(target.querySelectorAll("tbody tr")).toHaveLength(2);
    click(target.querySelectorAll<HTMLTableRowElement>("tbody tr")[1]);
    expect(onroute).toHaveBeenCalledWith("REQ-002", "register");
  });

  it("opens a requirement from the keyboard, through a button in its row", async () => {
    const { target, onroute } = await setup();
    const buttons = target.querySelectorAll<HTMLButtonElement>("tbody tr button.ac-link");
    expect([...buttons].map((button) => button.textContent)).toEqual(["The search must be fast", "Export invoices as CSV within 2 seconds"]);
    click(buttons[0]);
    expect(onroute).toHaveBeenCalledTimes(1);
    expect(onroute).toHaveBeenCalledWith("REQ-001", "register");
  });

  it("does not ask a rejected requirement to be qualified", async () => {
    const rejected = { ...items[0], id: "REQ-003", statement: "Vague and unsourced", status: "rejected" };
    const { target } = await setup(null, [items[1], rejected]);
    expect(target.textContent).toContain("2 captured");
    expect(target.textContent).not.toContain("need qualification");
    const qualify = await setup("qualify", [items[1], rejected]);
    expect(qualify.target.textContent).toContain("Nothing flagged");
  });

  it("shows the empty state and opens a new draft", async () => {
    const { target, onroute } = await setup(null, []);
    expect(target.textContent).toContain("No requirements yet");
    expect(target.textContent).toContain("0 captured");
    click(target.querySelector<HTMLButtonElement>(".ac-add")!);
    expect(onroute).toHaveBeenCalledWith("", "register");
  });

  it("lists flagged requirements on the Qualify tab", async () => {
    const { target } = await setup("qualify");
    expect(target.textContent).toContain("REQ-001 The search must be fast");
    expect(target.textContent).toContain("Wording is vague.");
    expect(target.textContent).not.toContain("REQ-002 Export");
  });

  it("captures an elicitation question as a new draft", async () => {
    const { target, onroute } = await setup("elicit");
    const capture = target.querySelector<HTMLButtonElement>(".ac-capture")!;
    click(capture);
    flushSync();
    expect(onroute).toHaveBeenCalledWith("", "elicit");
  });

  it("shows each elicitation group as a card with its question count and the type Capture creates", async () => {
    const { target } = await setup("elicit", []);
    const cards = [...target.querySelectorAll(".ac-elicit-card")];
    expect(cards.map((c) => c.querySelector("h3")?.textContent)).toEqual(ELICITATION.map((g) => g.category));
    expect(cards[0].querySelector(".ac-elicit-type")?.textContent).toBe("Functional");
    expect(cards[0].querySelector(".ac-elicit-progress")?.textContent).toBe(`0 of ${ELICITATION[0].questions.length} captured`);
    expect([...target.querySelectorAll(".ac-capture")].every((b) => b.textContent === "Capture")).toBe(true);
  });

  it("marks a captured question with a check, links to its requirement, and offers Capture another", async () => {
    const question = ELICITATION[0].questions[1];
    const draft = { ...items[0], id: "REQ-003", statement: "First release scope", notes: `Asked in the kickoff.\n${question}` };
    const { target, onroute } = await setup("elicit", [...items, draft]);
    const card = target.querySelector(".ac-elicit-card")!;
    expect(card.querySelector(".ac-elicit-progress")?.textContent).toBe(`1 of ${ELICITATION[0].questions.length} captured`);
    const rows = [...card.querySelectorAll(".ac-elicit-question")];
    expect(rows[0].querySelector(".ac-captured-mark")).toBeNull();
    expect(rows[0].querySelector(".ac-capture")?.textContent).toBe("Capture");
    expect(rows[1].querySelector(".ac-captured-mark")?.textContent).toBe("✓");
    expect(rows[1].querySelector(".ac-capture")?.textContent).toBe("Capture another");
    const link = rows[1].querySelector<HTMLButtonElement>("button.ac-link")!;
    expect(link.textContent).toBe("REQ-003");
    click(link);
    expect(onroute).toHaveBeenCalledWith("REQ-003", "elicit");
  });
});

describe("requirementsForQuestion", () => {
  it("finds requirements whose notes contain the question, ignoring surrounding whitespace", () => {
    const q = "What budget or date cannot move?";
    const found = requirementsForQuestion(q, [{ ...items[0], notes: `  ${q}  ` }, { ...items[1], notes: "unrelated" }] as never);
    expect(found.map((r) => r.id)).toEqual(["REQ-001"]);
  });
});
