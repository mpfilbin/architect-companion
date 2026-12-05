import { describe, expect, it } from "vitest";
import { projectHealth } from "../../src/domain/health";
import { brokenLinks, linkTitles } from "../../src/domain/links";
import { normalizeStakeholders, normalizeVision } from "../../src/domain/normalize";
import { newQualityItem } from "../../src/domain/quality";
import { buildReport } from "../../src/domain/report";
import { blankRequirement } from "../../src/domain/requirements";
import { blankStakeholder, isUnheard, matchesGrid, sortedStakeholders, stakeholderSubtitle } from "../../src/domain/stakeholders";
import { summarize } from "../../src/domain/summary";
import type { Stakeholder } from "../../src/domain/types";
import { blankVision, hasVisionContent, visionState } from "../../src/domain/vision";
import { healthRoute, healthTarget } from "../../src/ui/references";
import { emptyData, emptySnapshot, sampleAdr } from "../support/fixtures";

const stakeholder = (overrides: Partial<Stakeholder> = {}): Stakeholder => ({ ...blankStakeholder([]), name: "CFO", ...overrides });

describe("stakeholders", () => {
  it("numbers a new stakeholder one past the highest, at medium influence and interest", () => {
    expect(blankStakeholder([])).toMatchObject({ id: "STK-001", influence: "medium", interest: "medium", links: [] });
    expect(blankStakeholder([stakeholder({ id: "STK-004" }), stakeholder({ id: "STK-002" })]).id).toBe("STK-005");
  });

  it("sorts the most influential first, then the most interested, then by id", () => {
    const items = [
      stakeholder({ id: "STK-001", influence: "low", interest: "high" }),
      stakeholder({ id: "STK-002", influence: "high", interest: "low" }),
      stakeholder({ id: "STK-003", influence: "high", interest: "high" }),
      stakeholder({ id: "STK-004", influence: "high", interest: "low" }),
    ];
    expect(sortedStakeholders(items).map((item) => item.id)).toEqual(["STK-003", "STK-002", "STK-004", "STK-001"]);
    expect(items[0].id).toBe("STK-001");
    const many = [stakeholder({ id: "STK-1000" }), stakeholder({ id: "STK-999" })];
    expect(sortedStakeholders(many).map((item) => item.id)).toEqual(["STK-999", "STK-1000"]);
  });

  it("matches a grid cell, and calls only a high-influence stakeholder without concerns unheard", () => {
    expect(matchesGrid(stakeholder({ influence: "high", interest: "low" }), { influence: "high", interest: "low" })).toBe(true);
    expect(matchesGrid(stakeholder({ influence: "high", interest: "low" }), { influence: "low", interest: "high" })).toBe(false);
    expect(isUnheard(stakeholder({ influence: "high" }))).toBe(true);
    expect(isUnheard(stakeholder({ influence: "high", concerns: "Cost" }))).toBe(false);
    expect(isUnheard(stakeholder({ influence: "medium" }))).toBe(false);
  });

  it("summarizes the register", () => {
    expect(stakeholderSubtitle([])).toBe("No stakeholders yet");
    expect(stakeholderSubtitle([stakeholder({ influence: "high" })])).toBe("1 stakeholder, 1 high influence");
    expect(stakeholderSubtitle([stakeholder(), stakeholder({ id: "STK-002" })])).toBe("2 stakeholders, 0 high influence");
  });

  it("loads with defaults, keeping links of kinds it does not know and dropping malformed entries", () => {
    const doc = normalizeStakeholders({ items: [{ id: "STK-001", influence: "huge", links: [{ kind: "goal", id: "G1" }, { kind: "quality" }] }, { name: "no id" }] });
    expect(doc.items).toEqual([{ ...blankStakeholder([]), links: [{ kind: "goal", id: "G1" }] }]);
    expect(normalizeStakeholders(7)).toEqual({ items: [] });
  });
});

describe("vision", () => {
  it("is empty and a draft until something is written", () => {
    expect(visionState(blankVision())).toBe("none");
    expect(hasVisionContent({ ...blankVision(), vision: "  " })).toBe(false);
    expect(visionState({ ...blankVision(), goals: ["Faster"] })).toBe("draft");
    expect(visionState({ ...blankVision(), vision: "V" })).toBe("draft");
    expect(visionState({ ...blankVision(), status: "approved" })).toBe("approved");
  });

  it("loads each list trimmed and without blank entries, and text from an earlier form as one entry per line", () => {
    const doc = normalizeVision({ drivers: [" Ageing tools ", "", 3, "Regulation"], goals: "Close in a day.\r\n\n Retire two systems ", inScope: 7 });
    expect(doc.drivers).toEqual(["Ageing tools", "Regulation"]);
    expect(doc.goals).toEqual(["Close in a day.", "Retire two systems"]);
    expect(doc.inScope).toEqual([]);
    expect(doc.outOfScope).toEqual([]);
  });

  it("loads with defaults, and a status it does not know becomes draft", () => {
    expect(normalizeVision(null)).toEqual(blankVision());
    expect(normalizeVision({ vision: "V", status: "final", approvedBy: 3, extra: 1 })).toEqual({ ...blankVision(), vision: "V" });
    expect(normalizeVision({ status: "approved", approvedOn: "2026-02-03" })).toMatchObject({ status: "approved", approvedOn: "2026-02-03" });
  });
});

describe("links from stakeholders", () => {
  const data = () => {
    const d = emptyData();
    d.adrs = [sampleAdr()];
    d.requirements.items = [{ ...blankRequirement("functional", []), statement: "Export CSV" }];
    d.quality.items = [newQualityItem("security", "q1")];
    return d;
  };
  const links = [
    { kind: "requirement", id: "REQ-001" },
    { kind: "quality", id: "q1" },
    { kind: "requirement", id: "REQ-009" },
    { kind: "goal", id: "G1" },
  ];

  it("reports those whose target is gone, but not those of a kind it does not know", () => {
    expect(brokenLinks(links, data())).toEqual([{ kind: "requirement", id: "REQ-009" }]);
  });

  it("gives the titles of those that resolve", () => {
    expect(linkTitles(links, data())).toEqual(["REQ-001 Export CSV", "Security"]);
  });
});

describe("stakeholders and vision elsewhere in the project", () => {
  const withStakeholders = (...items: Stakeholder[]) => ({ ...emptyData(), stakeholders: { items } });

  it("needs attention for a high-influence stakeholder without concerns, and for a broken link", () => {
    const issues = projectHealth(withStakeholders(stakeholder({ influence: "high", links: [{ kind: "requirement", id: "REQ-009" }] }), stakeholder({ id: "STK-002", name: "Ops", influence: "high", concerns: "Uptime" })));
    expect(issues.find((i) => i.id === "stakeholders-unheard")).toMatchObject({ count: 1, to: "/vision/stakeholders", detail: "STK-001 CFO" });
    expect(issues.find((i) => i.id === "stakeholder-links-broken")).toMatchObject({ count: 1, to: "/vision/stakeholders", detail: "STK-001 to REQ-009. Relink or remove it." });
    expect(projectHealth(withStakeholders(stakeholder())).map((i) => i.id)).not.toContain("stakeholders-unheard");
  });

  it("opens the Stakeholders tab from a health issue", () => {
    expect(healthRoute("/vision/stakeholders")).toEqual({ module: "vision", tab: "stakeholders" });
    expect(healthRoute("/risks")).toEqual({ module: "risks", tab: null });
    expect(healthTarget("/vision/stakeholders")).toBe("vision");
    expect(healthRoute("/nowhere")).toBeNull();
  });

  it("is counted, and the vision's state is summarized", () => {
    const snapshot = emptySnapshot();
    expect(summarize("P", snapshot)).toMatchObject({ counts: { stakeholders: 0 }, visionState: "none" });
    snapshot.stakeholders.items = [stakeholder()];
    snapshot.vision = { ...blankVision(), vision: "V" };
    expect(summarize("P", snapshot)).toMatchObject({ counts: { stakeholders: 1 }, visionState: "draft" });
  });

  it("is reported only when there is something to say, before the principles", () => {
    const snapshot = emptySnapshot();
    const empty = buildReport("md", summarize("P", snapshot), snapshot, []);
    expect(empty).not.toContain("## Vision and scope");
    expect(empty).not.toContain("## Stakeholders");

    snapshot.requirements.items = [{ ...blankRequirement("functional", []), statement: "Export CSV" }];
    snapshot.vision = { ...blankVision(), vision: "One ledger for all.", goals: ["Close in one day.", "Retire two systems."], outOfScope: [], status: "approved", approvedBy: "The board", approvedOn: "2026-03-01" };
    snapshot.stakeholders.items = [
      stakeholder({ id: "STK-001", name: "Clerk", influence: "low", interest: "high" }),
      stakeholder({ id: "STK-002", name: "CFO", role: "Sponsor", influence: "high", concerns: "Audit trail", links: [{ kind: "requirement", id: "REQ-001" }] }),
    ];
    snapshot.principles.items = [{ ...snapshot.principles.items[0] ?? { id: "PRN-001", name: "Buy", category: "general", statement: "s", rationale: "", implications: "", status: "proposed", owner: "", links: [], notes: "" } }];
    const markdown = buildReport("md", summarize("P", snapshot), snapshot, []);
    expect(markdown).toContain("## Vision and scope");
    expect(markdown).toContain("Status: Approved · Approved by The board · on 2026-03-01");
    expect(markdown).toContain("One ledger for all.");
    expect(markdown).toContain("**Goals**\n\n- Close in one day.\n- Retire two systems.");
    expect(markdown).not.toContain("Out of scope");
    expect(markdown).toContain("## Stakeholders");
    expect(markdown.indexOf("CFO")).toBeLessThan(markdown.indexOf("Clerk"));
    expect(markdown).toContain("REQ-001 Export CSV");
    expect(markdown.indexOf("## Vision and scope")).toBeLessThan(markdown.indexOf("## Stakeholders"));
    expect(markdown.indexOf("## Stakeholders")).toBeLessThan(markdown.indexOf("## Principles"));
  });
});
