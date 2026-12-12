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
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const onnavigate = vi.fn();
  const target = render(AdmModule, { project, onnavigate });
  const row = (id: string) => target.querySelector<HTMLElement>(`.ac-adm-row[data-phase="${id}"]`)!;
  const line = (id: string) => row(id).querySelector(".ac-adm-line")?.textContent;
  const open = (id: string) => click(row(id).querySelector<HTMLButtonElement>(".ac-adm-open")!);
  return { target, onnavigate, row, line, open };
}

const PHASE_IDS = ["preliminary", "A", "B", "C", "D", "E", "F", "G", "H", "requirements"];
const MODULES_BY_PHASE: [string, [string, null, string | null]][] = [
  ["preliminary", ["principles", null, null]],
  ["A", ["vision", null, null]],
  ["C", ["architecture", null, "blocks"]],
  ["E", ["roadmap", null, "packages"]],
  ["F", ["roadmap", null, "roadmap"]],
  ["requirements", ["requirements", null, null]],
];

describe("The ADM module", () => {
  describe("when it opens", () => {
    it("is titled ADM", async () => {
      expect((await setup()).target.querySelector("h2")?.textContent).toBe("ADM");
    });

    it("shows the cycle", async () => {
      expect((await setup()).target.querySelector(".ac-adm-cycle svg")).not.toBeNull();
    });

    it("shows a row for each phase, in order", async () => {
      const { target } = await setup();
      expect([...target.querySelectorAll(".ac-adm-row")].map((r) => r.getAttribute("data-phase"))).toEqual(PHASE_IDS);
    });

    it("says what a row holds", async () => {
      expect((await setup({ blocks: [block("a", "application", "new")] })).line("C")).toBe("1 application and data block · 1 gap");
    });

    it("says what a row is for", async () => {
      expect((await setup()).row("C").textContent).toContain("Describe the data and the applications");
    });

    it("says when there is nothing yet", async () => {
      expect((await setup()).line("preliminary")).toBe("No principles yet");
    });

    it.each(PHASE_IDS)("covers phase %s, so its row is not marked as uncovered", async (id) => {
      expect((await setup()).row(id).classList.contains("is-uncovered")).toBe(false);
    });

    it.each(PHASE_IDS)("lets phase %s be opened", async (id) => {
      expect((await setup()).row(id).querySelector(".ac-adm-open")).not.toBeNull();
    });
  });

  describe("when a phase's row is opened", () => {
    it.each(MODULES_BY_PHASE)("goes to the module for %s, on the right tab", async (id, expected) => {
      const { open, onnavigate } = await setup();
      open(id);
      expect(onnavigate.mock.calls).toEqual([expected]);
    });
  });

  describe("phase H", () => {
    it("counts the change requests", async () => {
      expect((await setup()).line("H")).toBe("0 change requests · 0 open");
    });

    it("opens the Change requests tab", async () => {
      const { open, onnavigate } = await setup();
      open("H");
      expect(onnavigate).toHaveBeenCalledWith("governance", null, "changes");
    });
  });

  describe("phase B", () => {
    const business = () => setup({ blocks: [block("a", "business"), block("b", "business"), block("c", "data")] });

    it("counts the business blocks", async () => {
      expect((await business()).line("B")).toBe("2 business blocks · 0 gaps");
    });

    it("is not marked uncovered", async () => {
      expect((await business()).row("B").classList.contains("is-uncovered")).toBe(false);
    });

    it("notes no blocks without a domain", async () => {
      expect((await business()).target.querySelector(".ac-adm-note")).toBeNull();
    });

    it("opens the building blocks", async () => {
      const { open, onnavigate } = await business();
      open("B");
      expect(onnavigate).toHaveBeenCalledWith("architecture", null, "blocks");
    });
  });

  describe("phase G", () => {
    it("counts the compliance reviews", async () => {
      expect((await setup()).line("G")).toBe("0 reviews · 0 non-compliant");
    });

    it("is not marked uncovered", async () => {
      expect((await setup()).row("G").classList.contains("is-uncovered")).toBe(false);
    });

    it("opens Governance", async () => {
      const { open, onnavigate } = await setup();
      open("G");
      expect(onnavigate).toHaveBeenCalledWith("governance", null, null);
    });
  });

  describe("when risks are open on a phase", () => {
    const risky = () => setup({ risks: [risk("RSK-001", "D"), risk("RSK-002", "D", "mitigating"), risk("RSK-003", "D", "closed"), risk("RSK-004", "G")] });

    it("counts the open ones, not the closed", async () => {
      expect((await risky()).row("D").querySelector(".ac-adm-risks")?.textContent?.trim()).toBe("2 open risks");
    });

    it("uses the singular for one", async () => {
      expect((await risky()).row("G").querySelector(".ac-adm-risks")?.textContent?.trim()).toBe("1 open risk");
    });

    it("shows nothing for a phase without any", async () => {
      expect((await risky()).row("C").querySelector(".ac-adm-risks")).toBeNull();
    });

    it("opens the Risks module", async () => {
      const { row, onnavigate } = await risky();
      click(row("G").querySelector<HTMLButtonElement>(".ac-adm-risks")!);
      expect(onnavigate).toHaveBeenCalledWith("risks", null, null);
    });
  });

  describe("when building blocks have no domain", () => {
    it("notes nothing when all have one", async () => {
      expect((await setup({ blocks: [block("a", "data")] })).target.querySelector(".ac-adm-note")).toBeNull();
    });

    it("counts them, since they are in none of B, C or D", async () => {
      expect((await setup({ blocks: [block("a", ""), block("b", ""), block("c", "data")] })).target.querySelector(".ac-adm-note")?.textContent).toContain("2 building blocks have no domain");
    });

    it("uses the singular for one", async () => {
      expect((await setup({ blocks: [block("a", "")] })).target.querySelector(".ac-adm-note")?.textContent).toContain("1 building block has no domain, so it is in none of B, C or D");
    });
  });

  describe("the phase details", () => {
    const details = (target: HTMLElement) => target.querySelector<HTMLElement>(".ac-adm-detail")!;
    const choose = (target: HTMLElement, id: string) => click(target.querySelector<SVGElement>(`.ac-adm-cycle [aria-label^="${ADM_PHASES.find((phase) => phase.id === id)!.label}"]`)!);
    const guide = (id: string) => ADM_GUIDE.find((item) => item.id === id)!;
    const chosen = async (id: string, files?: Parameters<typeof setup>[0]) => {
      const world = await setup(files);
      choose(world.target, id);
      return world;
    };

    describe("before a phase is chosen", () => {
      it("asks for one", async () => {
        expect(details((await setup()).target).textContent).toBe("Select a phase in the diagram to see what it is for and what is done in it.");
      });

      it("makes the diagram of ten buttons", async () => {
        expect((await setup()).target.querySelectorAll(".ac-adm-cycle [role=button]")).toHaveLength(10);
      });

      it("shows no phase heading", async () => {
        expect((await setup()).target.querySelector(".ac-adm-detail h3")).toBeNull();
      });

      it("announces nothing", async () => {
        expect((await setup()).target.querySelector<HTMLElement>("[aria-live=polite]")!.textContent).toBe("");
      });

      it("keeps the panel out of the live region, so it is not read out again", async () => {
        expect(details((await setup()).target).closest("[aria-live]")).toBeNull();
      });
    });

    describe("when a phase is chosen", () => {
      it("heads the panel with the phase", async () => {
        expect(details((await chosen("C")).target).querySelector("h3")?.textContent).toBe("C · Information");
      });

      it("names what the phase is", async () => {
        expect(details((await chosen("C")).target).textContent).toContain("Data and application architecture");
      });

      it("gives its purpose", async () => {
        expect(details((await chosen("C")).target).textContent).toContain(guide("C").purpose);
      });

      it("gives its outputs", async () => {
        expect(details((await chosen("C")).target).textContent).toContain(guide("C").outputs);
      });

      it("has the four sections", async () => {
        expect([...details((await chosen("C")).target).querySelectorAll("h4")].map((h) => h.textContent)).toEqual(["What it is for", "Key activities", "What it produces", "In this project"]);
      });

      it("lists its key activities", async () => {
        expect([...details((await chosen("C")).target).querySelectorAll(".ac-adm-activities li")].map((li) => li.textContent)).toEqual(guide("C").activities);
      });

      it("marks it selected in the diagram", async () => {
        expect((await chosen("C")).target.querySelector(".ac-adm-cycle .is-selected")?.textContent).toContain("C");
      });

      it("marks it pressed in the diagram", async () => {
        expect((await chosen("C")).target.querySelector(".ac-adm-cycle [aria-pressed=true]")).not.toBeNull();
      });

      it("announces only which phase was chosen", async () => {
        expect((await chosen("C")).target.querySelector<HTMLElement>("[aria-live=polite]")!.textContent).toBe("C · Information selected");
      });

      it("says what the project holds for it, as its row does", async () => {
        const { target, line } = await chosen("C", { blocks: [block("a", "application", "new")] });
        expect(details(target).querySelector(".ac-adm-detail-line")?.textContent).toBe(line("C"));
      });

      it("says it in words", async () => {
        const { target } = await chosen("C", { blocks: [block("a", "application", "new")] });
        expect(details(target).querySelector(".ac-adm-detail-line")?.textContent).toBe("1 application and data block · 1 gap");
      });

      it("keeps the rows", async () => {
        expect((await chosen("C")).target.querySelectorAll(".ac-adm-row")).toHaveLength(10);
      });

      it("reads the line from the project for a technology phase too", async () => {
        const { target } = await chosen("D", { blocks: [block("a", "technology")] });
        expect(details(target).querySelector(".ac-adm-detail-line")?.textContent).toBe("1 technology block · 0 gaps");
      });
    });

    describe.each(ADM_PHASES.map((phase) => phase.id))("for phase %s", (id) => {
      it("titles the panel with the phase's label", async () => {
        const label = ADM_PHASES.find((phase) => phase.id === id)!.label;
        expect(details((await chosen(id)).target).querySelector("h3")?.textContent).toBe(label);
      });

      it("lists the phase's activities", async () => {
        expect(details((await chosen(id)).target).querySelectorAll(".ac-adm-activities li")).toHaveLength(guide(id).activities.length);
      });

      it("has guidance of more than a few activities", async () => {
        expect(details((await chosen(id)).target).querySelectorAll(".ac-adm-activities li").length).toBeGreaterThan(3);
      });

      it("has something to open", async () => {
        expect(details((await chosen(id)).target).querySelector(".ac-adm-detail-open")).not.toBeNull();
      });
    });

    describe("when the choice changes", () => {
      it("shows the new phase", async () => {
        const { target } = await chosen("A");
        choose(target, "D");
        expect(details(target).querySelector("h3")?.textContent).toBe("D · Technology");
      });
    });

    describe("when the same phase is chosen again", () => {
      const again = async () => {
        const { target } = await chosen("D");
        choose(target, "D");
        return target;
      };

      it("puts the phase away", async () => {
        expect(details(await again()).querySelector("h3")).toBeNull();
      });

      it("clears the mark in the diagram", async () => {
        expect((await again()).querySelector(".ac-adm-cycle .is-selected")).toBeNull();
      });
    });

    describe("when Close is pressed", () => {
      const closed = async () => {
        const { target } = await chosen("E");
        click(details(target).querySelector<HTMLButtonElement>(".ac-adm-detail-close")!);
        return target;
      };

      it("asks for a phase again", async () => {
        expect(details(await closed()).textContent).toContain("Select a phase");
      });

      it("clears the pressed mark", async () => {
        expect((await closed()).querySelector(".ac-adm-cycle [aria-pressed=true]")).toBeNull();
      });
    });

    describe("when the panel's open button is clicked", () => {
      it.each(MODULES_BY_PHASE)("goes to the module for %s, as the row does", async (id, expected) => {
        const { target, onnavigate } = await chosen(id);
        click(details(target).querySelector<HTMLButtonElement>(".ac-adm-detail-open")!);
        expect(onnavigate.mock.calls).toEqual([expected]);
      });
    });

    describe("when the phase has open risks", () => {
      const risky = () => chosen("D", { risks: [risk("RSK-001", "D"), risk("RSK-002", "D", "mitigating"), risk("RSK-003", "D", "closed")] });

      it("counts them", async () => {
        expect(details((await risky()).target).querySelector(".ac-adm-detail-risks")?.textContent?.trim()).toBe("2 open risks");
      });

      it("opens the Risks module", async () => {
        const { target, onnavigate } = await risky();
        click(details(target).querySelector<HTMLButtonElement>(".ac-adm-detail-risks")!);
        expect(onnavigate).toHaveBeenCalledWith("risks", null, null);
      });

      it("shows none for a phase without any", async () => {
        const { target } = await risky();
        choose(target, "C");
        expect(details(target).querySelector(".ac-adm-detail-risks")).toBeNull();
      });
    });
  });
});
