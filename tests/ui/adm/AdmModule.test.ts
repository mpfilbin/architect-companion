// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { ADM_GUIDE, ADM_PHASES } from "../../../src/domain/adm";
import AdmModule from "../../../src/ui/adm/AdmModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

const block = (id: string, domain: string, state = "retained") => ({ id, name: id, kind: "Service", responsibility: "", technology: "", dependsOn: [], state, domain, change: "" });
const risk = (id: string, admPhase: string, status = "identified") => ({ id, name: id, admPhase, status, category: "technical", description: "", owner: "", initialEffect: "marginal", initialFrequency: "likely", mitigation: "", residualEffect: "marginal", residualFrequency: "likely", adrIds: [], notes: "" });

async function setup(files: { blocks?: object[]; risks?: object[] } = {}) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/architecture/system.json", JSON.stringify({ primaryStyleId: "", integrationPattern: "", blocks: files.blocks ?? [] }));
  if (files.risks) await env.vault.seed("P/risks/risks.json", JSON.stringify({ items: files.risks }));
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onnavigate = vi.fn();
  const target = render(AdmModule, { project, onnavigate });
  const row = (id: string) => target.querySelector<HTMLElement>(`.ac-adm-row[data-phase="${id}"]`)!;
  return { target, onnavigate, row };
}

describe("AdmModule", () => {
  it("shows the cycle and a row for each phase, in order", async () => {
    const { target } = await setup();
    expect(target.querySelector("h2")?.textContent).toBe("ADM");
    expect(target.querySelector(".ac-adm-cycle svg")).not.toBeNull();
    expect([...target.querySelectorAll(".ac-adm-row")].map((r) => r.getAttribute("data-phase"))).toEqual(["preliminary", "A", "B", "C", "D", "E", "F", "G", "H", "requirements"]);
  });

  it("says what each row holds, and what it is for", async () => {
    const { row } = await setup({ blocks: [block("a", "application", "new")] });
    expect(row("C").querySelector(".ac-adm-line")?.textContent).toBe("1 application and data block · 1 gap");
    expect(row("C").textContent).toContain("Describe the data and the applications");
    expect(row("preliminary").querySelector(".ac-adm-line")?.textContent).toBe("No principles yet");
  });

  it("opens the module for a phase the plugin models, on the right tab", async () => {
    const { row, onnavigate } = await setup();
    const open = (id: string) => click(row(id).querySelector<HTMLButtonElement>(".ac-adm-open")!);
    open("preliminary");
    open("A");
    open("C");
    open("E");
    open("F");
    open("requirements");
    expect(onnavigate.mock.calls).toEqual([
      ["principles", null, null],
      ["vision", null, null],
      ["architecture", null, "blocks"],
      ["roadmap", null, "packages"],
      ["roadmap", null, "roadmap"],
      ["requirements", null, null],
    ]);
  });

  it("covers every phase, so no row is marked as not covered", async () => {
    const { row } = await setup();
    for (const id of ["preliminary", "A", "B", "C", "D", "E", "F", "G", "H", "requirements"]) {
      expect(row(id).classList.contains("is-uncovered"), id).toBe(false);
      expect(row(id).querySelector(".ac-adm-open"), id).not.toBeNull();
    }
  });

  it("covers phase H with the change requests, opening the Change requests tab", async () => {
    const { row, onnavigate } = await setup();
    expect(row("H").querySelector(".ac-adm-line")?.textContent).toBe("0 change requests · 0 open");
    click(row("H").querySelector<HTMLButtonElement>(".ac-adm-open")!);
    expect(onnavigate).toHaveBeenCalledWith("governance", null, "changes");
  });

  it("covers phase B with the business blocks, opening the building blocks", async () => {
    const { row, onnavigate, target } = await setup({ blocks: [block("a", "business"), block("b", "business"), block("c", "data")] });
    expect(row("B").querySelector(".ac-adm-line")?.textContent).toBe("2 business blocks · 0 gaps");
    expect(row("B").classList.contains("is-uncovered")).toBe(false);
    expect(target.querySelector(".ac-adm-note")).toBeNull();
    click(row("B").querySelector<HTMLButtonElement>(".ac-adm-open")!);
    expect(onnavigate).toHaveBeenCalledWith("architecture", null, "blocks");
  });

  it("covers phase G with the compliance reviews, opening Governance", async () => {
    const { row, onnavigate } = await setup();
    expect(row("G").querySelector(".ac-adm-line")?.textContent).toBe("0 reviews · 0 non-compliant");
    expect(row("G").classList.contains("is-uncovered")).toBe(false);
    click(row("G").querySelector<HTMLButtonElement>(".ac-adm-open")!);
    expect(onnavigate).toHaveBeenCalledWith("governance", null, null);
  });

  it("shows open risks on their phase, opening the Risks module, but not closed ones", async () => {
    const { row, onnavigate } = await setup({ risks: [risk("RSK-001", "D"), risk("RSK-002", "D", "mitigating"), risk("RSK-003", "D", "closed"), risk("RSK-004", "G")] });
    expect(row("D").querySelector(".ac-adm-risks")?.textContent?.trim()).toBe("2 open risks");
    expect(row("G").querySelector(".ac-adm-risks")?.textContent?.trim()).toBe("1 open risk");
    expect(row("C").querySelector(".ac-adm-risks")).toBeNull();
    click(row("G").querySelector<HTMLButtonElement>(".ac-adm-risks")!);
    expect(onnavigate).toHaveBeenCalledWith("risks", null, null);
  });

  it("notes building blocks that have no domain, since they are in none of B, C or D", async () => {
    const none = await setup({ blocks: [block("a", "data")] });
    expect(none.target.querySelector(".ac-adm-note")).toBeNull();
    resetObsidianStandIn();
    const some = await setup({ blocks: [block("a", ""), block("b", ""), block("c", "data")] });
    expect(some.target.querySelector(".ac-adm-note")?.textContent).toContain("2 building blocks have no domain");
    resetObsidianStandIn();
    const one = await setup({ blocks: [block("a", "")] });
    expect(one.target.querySelector(".ac-adm-note")?.textContent).toContain("1 building block has no domain, so it is in none of B, C or D");
  });

  describe("phase details", () => {
    const details = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-adm-detail")!;
    const choose = (target: HTMLElement, id: string) => click(target.querySelector<SVGElement>(`.ac-adm-cycle [aria-label^="${ADM_PHASES.find((phase) => phase.id === id)!.label}"]`)!);

    it("asks for a phase until one is chosen, and the diagram is made of buttons", async () => {
      const { target } = await setup();
      expect(details(target).textContent).toBe("Select a phase in the diagram to see what it is for and what is done in it.");
      expect(target.querySelectorAll(".ac-adm-cycle [role=button]")).toHaveLength(10);
      expect(target.querySelector(".ac-adm-detail h3")).toBeNull();
    });

    it("shows the chosen phase's purpose, key activities and outputs, and marks it in the diagram", async () => {
      const { target } = await setup();
      choose(target, "C");
      const guide = ADM_GUIDE.find((item) => item.id === "C")!;
      expect(details(target).querySelector("h3")?.textContent).toBe("C · Information");
      expect(details(target).textContent).toContain("Data and application architecture");
      expect(details(target).textContent).toContain(guide.purpose);
      expect(details(target).textContent).toContain(guide.outputs);
      expect([...details(target).querySelectorAll("h4")].map((h) => h.textContent)).toEqual(["What it is for", "Key activities", "What it produces", "In this project"]);
      expect([...details(target).querySelectorAll(".ac-adm-activities li")].map((li) => li.textContent)).toEqual(guide.activities);
      expect(target.querySelector(".ac-adm-cycle .is-selected")?.textContent).toContain("C");
      expect(target.querySelector(".ac-adm-cycle [aria-pressed=true]")).not.toBeNull();
    });

    it("announces only which phase was chosen, not the whole panel again", async () => {
      const { target } = await setup();
      const live = target.querySelector<HTMLElement>("[aria-live=polite]")!;
      expect(live.textContent).toBe("");
      expect(details(target).closest("[aria-live]")).toBeNull();
      choose(target, "C");
      expect(live.textContent).toBe("C · Information selected");
    });

    it("works for every phase, including Preliminary and Requirements Management", async () => {
      const { target } = await setup();
      for (const phase of ADM_PHASES) {
        choose(target, phase.id);
        const guide = ADM_GUIDE.find((item) => item.id === phase.id)!;
        expect(details(target).querySelector("h3")?.textContent, phase.id).toBe(phase.label);
        expect(details(target).querySelectorAll(".ac-adm-activities li"), phase.id).toHaveLength(guide.activities.length);
      }
    });

    it("changes with each choice, and puts the phase away when it is chosen again or Close is pressed", async () => {
      const { target } = await setup();
      choose(target, "A");
      choose(target, "D");
      expect(details(target).querySelector("h3")?.textContent).toBe("D · Technology");
      choose(target, "D");
      expect(details(target).querySelector("h3")).toBeNull();
      expect(target.querySelector(".ac-adm-cycle .is-selected")).toBeNull();
      choose(target, "E");
      click(details(target).querySelector<HTMLButtonElement>(".ac-adm-detail-close")!);
      expect(details(target).textContent).toContain("Select a phase");
      expect(target.querySelector(".ac-adm-cycle [aria-pressed=true]")).toBeNull();
    });

    it("says what the project holds for the phase, as its row does, and keeps the rows", async () => {
      const { target, row } = await setup({ blocks: [block("a", "application", "new")] });
      choose(target, "C");
      expect(details(target).querySelector(".ac-adm-detail-line")?.textContent).toBe("1 application and data block · 1 gap");
      expect(details(target).querySelector(".ac-adm-detail-line")?.textContent).toBe(row("C").querySelector(".ac-adm-line")?.textContent);
      expect(target.querySelectorAll(".ac-adm-row")).toHaveLength(10);
    });

    it("opens the phase's module on the right tab from the panel, as the row does", async () => {
      const { target, onnavigate } = await setup();
      for (const id of ["preliminary", "A", "C", "E", "F", "requirements"]) {
        choose(target, id);
        click(details(target).querySelector<HTMLButtonElement>(".ac-adm-detail-open")!);
      }
      expect(onnavigate.mock.calls).toEqual([
        ["principles", null, null],
        ["vision", null, null],
        ["architecture", null, "blocks"],
        ["roadmap", null, "packages"],
        ["roadmap", null, "roadmap"],
        ["requirements", null, null],
      ]);
    });

    it("shows the phase's open risks, opening the Risks module, and none when there are none", async () => {
      const { target, onnavigate } = await setup({ risks: [risk("RSK-001", "D"), risk("RSK-002", "D", "mitigating"), risk("RSK-003", "D", "closed")] });
      choose(target, "D");
      expect(details(target).querySelector(".ac-adm-detail-risks")?.textContent?.trim()).toBe("2 open risks");
      click(details(target).querySelector<HTMLButtonElement>(".ac-adm-detail-risks")!);
      expect(onnavigate).toHaveBeenCalledWith("risks", null, null);
      choose(target, "C");
      expect(details(target).querySelector(".ac-adm-detail-risks")).toBeNull();
    });

    it("shows every phase's guidance, with something to open", async () => {
      const { target } = await setup();
      for (const phase of ADM_PHASES) {
        choose(target, phase.id);
        expect(details(target).querySelector(".ac-adm-detail-open"), phase.id).not.toBeNull();
        expect(details(target).querySelectorAll(".ac-adm-activities li").length, phase.id).toBeGreaterThan(3);
      }
    });

    it("reads the line from the project, for a technology phase too", async () => {
      const { target } = await setup({ blocks: [block("a", "technology")] });
      choose(target, "D");
      expect(details(target).querySelector(".ac-adm-detail-line")?.textContent).toBe("1 technology block · 0 gaps");
    });
  });
});
