// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ADM_GUIDE, ADM_PHASES } from "../../../src/domain/adm";
import { ADM_RISK_WORK, EFFECTS, FREQUENCIES, PROCESS_STEPS, RISK_TIPS } from "../../../src/domain/risks";
import ProcessTab from "../../../src/ui/risks/ProcessTab.svelte";
import { render } from "../../support/svelte";

const shown = () => render(ProcessTab, {});
const texts = (nodes: ArrayLike<Element>) => [...nodes].map((n) => n.textContent);

describe("The risk process tab", () => {
  describe("the overview", () => {
    it("sits outside the collapsible sections", () => {
      expect(shown().querySelector(".ac-process-overview")!.closest("details")).toBeNull();
    });

    it.each(["initial risk", "residual risk"])("mentions %s", (phrase) => {
      expect(shown().querySelector(".ac-process-overview")!.textContent).toContain(phrase);
    });
  });

  describe("the lifecycle loop", () => {
    const loop = () => shown().querySelector<SVGElement>(".ac-process-loop svg")!;

    it("sits outside the collapsible sections", () => {
      expect(loop().closest("details")).toBeNull();
    });

    it("is an image", () => {
      expect(loop().getAttribute("role")).toBe("img");
    });

    it.each([/new risks/, /still unacceptable/])("is described as matching %s", (pattern) => {
      expect(loop().getAttribute("aria-label")).toMatch(pattern);
    });

    it("draws every step", () => {
      expect(texts(shown().querySelectorAll(".ac-process-loop .ac-topology-box text"))).toEqual(["Classify", "Identify", "Assess initial", "Mitigate", "Assess residual", "Monitor"]);
    });

    it("labels both ways back", () => {
      expect(texts(shown().querySelectorAll(".ac-process-loop .ac-topology-edge-label"))).toEqual(["new risks", "still unacceptable"]);
    });

    it("draws seven edges", () => {
      expect(shown().querySelectorAll(".ac-process-loop line.ac-topology-edge")).toHaveLength(7);
    });

    it("draws one of them dashed", () => {
      expect(shown().querySelectorAll(".ac-process-loop line.is-dashed")).toHaveLength(1);
    });
  });

  describe("the collapsible sections", () => {
    const sections = () => [...shown().querySelectorAll<HTMLDetailsElement>("details.ac-process-section")];

    it("hold the guide", () => {
      expect(sections().map((d) => d.querySelector("summary")?.textContent?.trim())).toEqual([
        "The six steps", "Rating scales", "How a rating becomes a class", "The ADM and where risk fits", "Tips",
      ]);
    });

    it("open only the first", () => {
      expect(sections().map((d) => d.open)).toEqual([true, false, false, false, false]);
    });

    it("are followed by the TOGAF trademark notice", () => {
      expect(shown().lastElementChild?.textContent).toContain("TOGAF is a registered trademark of The Open Group.");
    });
  });

  describe("the six steps", () => {
    const steps = () => [...shown().querySelectorAll(".ac-process > li")];

    it("lists every step", () => {
      expect(steps()).toHaveLength(PROCESS_STEPS.length);
    });

    it("titles each step", () => {
      expect(steps().map((li) => li.querySelector("strong")?.textContent)).toEqual(PROCESS_STEPS.map((s) => s.title));
    });

    it("asks each step's questions", () => {
      expect(steps().map((li) => texts(li.querySelectorAll(".ac-process-questions li")))).toEqual(PROCESS_STEPS.map((s) => s.questions));
    });

    it("says where each step lives in the app", () => {
      expect(steps().map((li) => li.querySelector(".ac-process-in-app")?.textContent)).toEqual(PROCESS_STEPS.map((s) => `In this app: ${s.inApp}`));
    });

    it("asks at least two questions per step", () => {
      expect(PROCESS_STEPS.filter((s) => s.questions.length < 2).map((s) => s.title)).toEqual([]);
    });
  });

  describe("the rating scales", () => {
    const cells = (caption: string) =>
      [...shown().querySelectorAll("table.ac-process-scale")]
        .find((t) => t.querySelector("caption")?.textContent === caption)!
        .querySelectorAll("tbody tr");
    const rows = (caption: string) => [...cells(caption)].map((tr) => texts(tr.children));

    it("list what every effect level means", () => {
      expect(rows("Effect")).toEqual(EFFECTS.map((e) => [e.label, e.detail]));
    });

    it("list what every frequency level means", () => {
      expect(rows("Frequency")).toEqual(FREQUENCIES.map((f) => [f.label, f.detail]));
    });

    it("explain every level", () => {
      expect([...EFFECTS, ...FREQUENCIES].filter((l) => l.detail.length <= 10).map((l) => l.id)).toEqual([]);
    });
  });

  describe("the ADM section", () => {
    const section = () => [...shown().querySelectorAll("details")].find((d) => d.querySelector("summary")?.textContent?.includes("ADM"))!;
    const items = () => [...section().querySelectorAll(".ac-process-adm > li")];

    it("covers the same phases as the ADM guide", () => {
      expect(ADM_GUIDE.map((g) => g.id)).toEqual(ADM_PHASES.map((p) => p.id));
    });

    it("introduces the Architecture Development Method", () => {
      expect(section().querySelector(".ac-process-adm-intro")?.textContent).toContain("Architecture Development Method");
    });

    it("lists every phase", () => {
      expect(items().map((li) => li.querySelector("strong")?.textContent)).toEqual(ADM_PHASES.map((p) => p.label));
    });

    it("gives each phase's purpose", () => {
      expect(items().filter((li, i) => !li.textContent!.includes(ADM_GUIDE[i].purpose))).toEqual([]);
    });

    it("gives each phase's key outputs", () => {
      expect(items().map((li) => li.querySelector(".ac-process-adm-outputs")?.textContent)).toEqual(ADM_GUIDE.map((g) => `Key outputs: ${g.outputs}`));
    });

    it("gives each phase's risk work", () => {
      expect(items().map((li) => li.querySelector(".ac-process-adm-risk")?.textContent)).toEqual(ADM_GUIDE.map((g) => `Risk work: ${ADM_RISK_WORK[g.id]}`));
    });

    it("explains every phase in full", () => {
      expect(ADM_GUIDE.filter((g) => [g.purpose, g.outputs, ADM_RISK_WORK[g.id]].some((t) => t.length <= 10)).map((g) => g.id)).toEqual([]);
    });
  });

  describe("the ADM cycle", () => {
    const cycle = () => shown().querySelector<SVGElement>("details .ac-adm-cycle svg")!;

    it("is an image", () => {
      expect(cycle().getAttribute("role")).toBe("img");
    });

    it.each([/Preliminary/, /Requirements Management/])("is described as matching %s", (pattern) => {
      expect(cycle().getAttribute("aria-label")).toMatch(pattern);
    });

    it("letters the phases A to H", () => {
      expect(texts(cycle().querySelectorAll(".ac-adm-node .ac-adm-letter"))).toEqual(["A", "B", "C", "D", "E", "F", "G", "H"]);
    });

    it("names the phases", () => {
      expect(texts(cycle().querySelectorAll(".ac-adm-node .ac-adm-name"))).toEqual(["Vision", "Business", "Info systems", "Technology", "Solutions", "Migration", "Governance", "Change"]);
    });

    it("labels the Preliminary phase", () => {
      expect(cycle().querySelector(".ac-adm-preliminary text")?.textContent).toBe("Preliminary");
    });

    it("labels the centre Requirements management", () => {
      expect(texts(cycle().querySelectorAll(".ac-adm-centre text"))).toEqual(["Requirements", "management"]);
    });

    // One arrow from Preliminary and eight around the ring.
    it("draws nine solid arrows", () => {
      expect(cycle().querySelectorAll("line.ac-topology-edge:not(.is-dashed)")).toHaveLength(9);
    });

    it("draws a dashed spoke to each phase", () => {
      expect(cycle().querySelectorAll("line.ac-topology-edge.is-dashed")).toHaveLength(8);
    });
  });

  describe("the tips", () => {
    it("list every tip", () => {
      expect(texts(shown().querySelectorAll(".ac-process-tips li"))).toEqual(RISK_TIPS);
    });

    it("number at least four", () => {
      expect(RISK_TIPS.length).toBeGreaterThanOrEqual(4);
    });
  });
});
