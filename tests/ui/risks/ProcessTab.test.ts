// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { ADM_GUIDE, ADM_PHASES } from "../../../src/domain/adm";
import { ADM_RISK_WORK, EFFECTS, FREQUENCIES, PROCESS_STEPS, RISK_TIPS } from "../../../src/domain/risks";
import ProcessTab from "../../../src/ui/risks/ProcessTab.svelte";
import { render } from "../../support/svelte";

describe("ProcessTab", () => {
  it("keeps the overview and the lifecycle loop outside the collapsible sections", () => {
    const target = render(ProcessTab, {});
    const overview = target.querySelector(".ac-process-overview")!;
    expect(overview.closest("details")).toBeNull();
    expect(overview.textContent).toContain("initial risk");
    expect(overview.textContent).toContain("residual risk");
    const loop = target.querySelector<SVGElement>(".ac-process-loop svg")!;
    expect(loop.closest("details")).toBeNull();
    expect(loop.getAttribute("role")).toBe("img");
    expect(loop.getAttribute("aria-label")).toMatch(/new risks/);
    expect(loop.getAttribute("aria-label")).toMatch(/still unacceptable/);
  });

  it("draws every step in the loop, and both ways back", () => {
    const target = render(ProcessTab, {});
    const labels = [...target.querySelectorAll(".ac-process-loop .ac-topology-box text")].map((t) => t.textContent);
    expect(labels).toEqual(["Classify", "Identify", "Assess initial", "Mitigate", "Assess residual", "Monitor"]);
    const edgeLabels = [...target.querySelectorAll(".ac-process-loop .ac-topology-edge-label")].map((t) => t.textContent);
    expect(edgeLabels).toEqual(["new risks", "still unacceptable"]);
    expect(target.querySelectorAll(".ac-process-loop line.ac-topology-edge")).toHaveLength(7);
    expect(target.querySelectorAll(".ac-process-loop line.is-dashed")).toHaveLength(1);
  });

  it("puts the guide in collapsible sections with only the first open", () => {
    const target = render(ProcessTab, {});
    const sections = [...target.querySelectorAll<HTMLDetailsElement>("details.ac-process-section")];
    expect(sections.map((d) => d.querySelector("summary")?.textContent?.trim())).toEqual([
      "The six steps", "Rating scales", "How a rating becomes a class", "The ADM and where risk fits", "Tips",
    ]);
    expect(sections.map((d) => d.open)).toEqual([true, false, false, false, false]);
    expect(target.lastElementChild?.textContent).toContain("TOGAF is a registered trademark of The Open Group.");
  });

  it("explains each step with questions and where it lives in the app", () => {
    const target = render(ProcessTab, {});
    const steps = [...target.querySelectorAll(".ac-process > li")];
    expect(steps).toHaveLength(PROCESS_STEPS.length);
    steps.forEach((li, i) => {
      const step = PROCESS_STEPS[i];
      expect(step.questions.length, step.title).toBeGreaterThanOrEqual(2);
      expect(li.querySelector("strong")?.textContent).toBe(step.title);
      expect([...li.querySelectorAll(".ac-process-questions li")].map((q) => q.textContent)).toEqual(step.questions);
      expect(li.querySelector(".ac-process-in-app")?.textContent).toBe(`In this app: ${step.inApp}`);
    });
  });

  it("lists what every effect and frequency level means", () => {
    const target = render(ProcessTab, {});
    const rows = (caption: string) =>
      [...target.querySelectorAll("table.ac-process-scale")]
        .find((t) => t.querySelector("caption")?.textContent === caption)!
        .querySelectorAll("tbody tr");
    const cells = (caption: string) => [...rows(caption)].map((tr) => [...tr.children].map((c) => c.textContent));
    expect(cells("Effect")).toEqual(EFFECTS.map((e) => [e.label, e.detail]));
    expect(cells("Frequency")).toEqual(FREQUENCIES.map((f) => [f.label, f.detail]));
    for (const level of [...EFFECTS, ...FREQUENCIES]) expect(level.detail.length, level.id).toBeGreaterThan(10);
  });

  it("explains every ADM phase: its purpose, outputs and risk work", () => {
    const target = render(ProcessTab, {});
    expect(ADM_GUIDE.map((g) => g.id)).toEqual(ADM_PHASES.map((p) => p.id));
    const section = [...target.querySelectorAll("details")].find((d) => d.querySelector("summary")?.textContent?.includes("ADM"))!;
    expect(section.querySelector(".ac-process-adm-intro")?.textContent).toContain("Architecture Development Method");
    const items = [...section.querySelectorAll(".ac-process-adm > li")];
    expect(items.map((li) => li.querySelector("strong")?.textContent)).toEqual(ADM_PHASES.map((p) => p.label));
    items.forEach((li, i) => {
      const guide = ADM_GUIDE[i];
      const risk = ADM_RISK_WORK[guide.id];
      for (const text of [guide.purpose, guide.outputs, risk]) expect(text.length, guide.id).toBeGreaterThan(10);
      expect(li.textContent).toContain(guide.purpose);
      expect(li.querySelector(".ac-process-adm-outputs")?.textContent).toBe(`Key outputs: ${guide.outputs}`);
      expect(li.querySelector(".ac-process-adm-risk")?.textContent).toBe(`Risk work: ${risk}`);
    });
  });

  it("draws the ADM cycle inside the ADM section", () => {
    const target = render(ProcessTab, {});
    const cycle = target.querySelector<SVGElement>("details .ac-adm-cycle svg")!;
    expect(cycle.getAttribute("role")).toBe("img");
    expect(cycle.getAttribute("aria-label")).toMatch(/Preliminary/);
    expect(cycle.getAttribute("aria-label")).toMatch(/Requirements Management/);
    const letters = [...cycle.querySelectorAll(".ac-adm-node .ac-adm-letter")].map((t) => t.textContent);
    expect(letters).toEqual(["A", "B", "C", "D", "E", "F", "G", "H"]);
    expect([...cycle.querySelectorAll(".ac-adm-node .ac-adm-name")].map((t) => t.textContent)).toEqual([
      "Vision", "Business", "Info systems", "Technology", "Solutions", "Migration", "Governance", "Change",
    ]);
    expect(cycle.querySelector(".ac-adm-preliminary text")?.textContent).toBe("Preliminary");
    expect([...cycle.querySelectorAll(".ac-adm-centre text")].map((t) => t.textContent)).toEqual(["Requirements", "management"]);
    // One arrow from Preliminary, eight around the ring, and a two-way dashed spoke to each phase.
    expect(cycle.querySelectorAll("line.ac-topology-edge:not(.is-dashed)")).toHaveLength(9);
    expect(cycle.querySelectorAll("line.ac-topology-edge.is-dashed")).toHaveLength(8);
  });

  it("lists the tips", () => {
    const target = render(ProcessTab, {});
    expect([...target.querySelectorAll(".ac-process-tips li")].map((li) => li.textContent)).toEqual(RISK_TIPS);
    expect(RISK_TIPS.length).toBeGreaterThanOrEqual(4);
  });
});
