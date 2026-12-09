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

describe("Numbering and starting a stakeholder", () => {
  describe("when there are no stakeholders", () => {
    it("numbers the first STK-001", () => {
      expect(blankStakeholder([]).id).toBe("STK-001");
    });

    it("starts at medium influence and interest, with no links", () => {
      expect(blankStakeholder([])).toMatchObject({ influence: "medium", interest: "medium", links: [] });
    });
  });

  describe("when there are stakeholders", () => {
    it("numbers a new one past the highest", () => {
      expect(blankStakeholder([stakeholder({ id: "STK-004" }), stakeholder({ id: "STK-002" })]).id).toBe("STK-005");
    });
  });
});

describe("Sorting stakeholders", () => {
  const items = () => [
    stakeholder({ id: "STK-001", influence: "low", interest: "high" }),
    stakeholder({ id: "STK-002", influence: "high", interest: "low" }),
    stakeholder({ id: "STK-003", influence: "high", interest: "high" }),
    stakeholder({ id: "STK-004", influence: "high", interest: "low" }),
  ];

  it("puts the most influential first, then the most interested, then by id", () => {
    expect(sortedStakeholders(items()).map((item) => item.id)).toEqual(["STK-003", "STK-002", "STK-004", "STK-001"]);
  });

  it("does not change the input", () => {
    const input = items();
    sortedStakeholders(input);
    expect(input[0].id).toBe("STK-001");
  });

  it("orders equal stakeholders by the number in their id, so STK-1000 follows STK-999", () => {
    expect(sortedStakeholders([stakeholder({ id: "STK-1000" }), stakeholder({ id: "STK-999" })]).map((item) => item.id)).toEqual(["STK-999", "STK-1000"]);
  });
});

describe("Matching a stakeholder to a grid cell", () => {
  const item = stakeholder({ influence: "high", interest: "low" });

  it("matches the cell of its influence and interest", () => {
    expect(matchesGrid(item, { influence: "high", interest: "low" })).toBe(true);
  });

  it("does not match another cell", () => {
    expect(matchesGrid(item, { influence: "low", interest: "high" })).toBe(false);
  });
});

describe("Checking whether a stakeholder is unheard", () => {
  it("is when influence is high and no concerns are recorded", () => {
    expect(isUnheard(stakeholder({ influence: "high" }))).toBe(true);
  });

  it("is not when influence is high and concerns are recorded", () => {
    expect(isUnheard(stakeholder({ influence: "high", concerns: "Cost" }))).toBe(false);
  });

  it("is not when influence is medium", () => {
    expect(isUnheard(stakeholder({ influence: "medium" }))).toBe(false);
  });
});

describe("Summarizing the stakeholder register", () => {
  it("says there are none yet", () => {
    expect(stakeholderSubtitle([])).toBe("No stakeholders yet");
  });

  it("counts one stakeholder and one of high influence", () => {
    expect(stakeholderSubtitle([stakeholder({ influence: "high" })])).toBe("1 stakeholder, 1 high influence");
  });

  it("counts two stakeholders and none of high influence", () => {
    expect(stakeholderSubtitle([stakeholder(), stakeholder({ id: "STK-002" })])).toBe("2 stakeholders, 0 high influence");
  });
});

describe("Reading stakeholders from a file", () => {
  describe("when an entry has an unknown influence and links of known and unknown shapes", () => {
    it("loads with defaults, keeping links of kinds it does not know and dropping malformed links", () => {
      const doc = normalizeStakeholders({ items: [{ id: "STK-001", influence: "huge", links: [{ kind: "goal", id: "G1" }, { kind: "quality" }] }] });
      expect(doc.items).toEqual([{ ...blankStakeholder([]), links: [{ kind: "goal", id: "G1" }] }]);
    });
  });

  describe("when an entry has no id", () => {
    it("drops it", () => {
      expect(normalizeStakeholders({ items: [{ name: "no id" }] }).items).toEqual([]);
    });
  });

  describe("when the document is not an object", () => {
    it("has no items", () => {
      expect(normalizeStakeholders(7)).toEqual({ items: [] });
    });
  });
});

describe("Reading the state of a vision", () => {
  it("is none when it is blank", () => {
    expect(visionState(blankVision())).toBe("none");
  });

  it("has no content when the vision is only spaces", () => {
    expect(hasVisionContent({ ...blankVision(), vision: "  " })).toBe(false);
  });

  it("is a draft once a goal is written", () => {
    expect(visionState({ ...blankVision(), goals: ["Faster"] })).toBe("draft");
  });

  it("is a draft once the vision is written", () => {
    expect(visionState({ ...blankVision(), vision: "V" })).toBe("draft");
  });

  it("is approved once approved", () => {
    expect(visionState({ ...blankVision(), status: "approved" })).toBe("approved");
  });
});

describe("Reading a vision from a file", () => {
  describe("when the lists have blanks, non-text entries or text from an earlier form", () => {
    const doc = () => normalizeVision({ drivers: [" Ageing tools ", "", 3, "Regulation"], goals: "Close in a day.\r\n\n Retire two systems ", inScope: 7 });

    it("trims a list and drops blank and non-text entries", () => {
      expect(doc().drivers).toEqual(["Ageing tools", "Regulation"]);
    });

    it("reads text from an earlier form as one entry per line", () => {
      expect(doc().goals).toEqual(["Close in a day.", "Retire two systems"]);
    });

    it("reads a list that is not a list or text as empty", () => {
      expect(doc().inScope).toEqual([]);
    });

    it("leaves a missing list empty", () => {
      expect(doc().outOfScope).toEqual([]);
    });
  });

  describe("when there is no document", () => {
    it("is a blank vision", () => {
      expect(normalizeVision(null)).toEqual(blankVision());
    });
  });

  describe("when the status is not known", () => {
    it("becomes draft, and unknown fields and non-text values are dropped", () => {
      expect(normalizeVision({ vision: "V", status: "final", approvedBy: 3, extra: 1 })).toEqual({ ...blankVision(), vision: "V" });
    });
  });

  describe("when the vision is approved", () => {
    it("keeps the status and date", () => {
      expect(normalizeVision({ status: "approved", approvedOn: "2026-02-03" })).toMatchObject({ status: "approved", approvedOn: "2026-02-03" });
    });
  });
});

describe("Checking the links from stakeholders", () => {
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

  it("reports the links whose target is gone, but not those of a kind it does not know", () => {
    expect(brokenLinks(links, data())).toEqual([{ kind: "requirement", id: "REQ-009" }]);
  });

  it("gives the titles of the links that resolve", () => {
    expect(linkTitles(links, data())).toEqual(["REQ-001 Export CSV", "Security"]);
  });
});

describe("Showing stakeholders and the vision elsewhere in the project", () => {
  const withStakeholders = (...items: Stakeholder[]) => ({ ...emptyData(), stakeholders: { items } });

  describe("when a high-influence stakeholder has no concerns and a broken link", () => {
    const issues = () => projectHealth(withStakeholders(
      stakeholder({ influence: "high", links: [{ kind: "requirement", id: "REQ-009" }] }),
      stakeholder({ id: "STK-002", name: "Ops", influence: "high", concerns: "Uptime" }),
    ));

    it("flags the unheard stakeholder, and not the one with concerns", () => {
      expect(issues().find((i) => i.id === "stakeholders-unheard")).toMatchObject({ count: 1, to: "/vision/stakeholders", detail: "STK-001 CFO" });
    });

    it("flags the broken link", () => {
      expect(issues().find((i) => i.id === "stakeholder-links-broken")).toMatchObject({ count: 1, to: "/vision/stakeholders", detail: "STK-001 to REQ-009. Relink or remove it." });
    });
  });

  describe("when a stakeholder has medium influence", () => {
    it("is not flagged as unheard", () => {
      expect(projectHealth(withStakeholders(stakeholder())).map((i) => i.id)).not.toContain("stakeholders-unheard");
    });
  });

  describe("when a health issue points at the stakeholders", () => {
    it("opens the Stakeholders tab of the vision module", () => {
      expect(healthRoute("/vision/stakeholders")).toEqual({ module: "vision", tab: "stakeholders" });
    });

    it("opens a module with no tab", () => {
      expect(healthRoute("/risks")).toEqual({ module: "risks", tab: null });
    });

    it("targets the vision module", () => {
      expect(healthTarget("/vision/stakeholders")).toBe("vision");
    });

    it("has no route for an unknown path", () => {
      expect(healthRoute("/nowhere")).toBeNull();
    });
  });

  describe("when the project is empty", () => {
    const summary = () => summarize("P", emptySnapshot());

    it("counts no stakeholders", () => {
      expect(summary().counts.stakeholders).toBe(0);
    });

    it("has no vision", () => {
      expect(summary().visionState).toBe("none");
    });
  });

  describe("when the project has a stakeholder and a drafted vision", () => {
    const summary = () => {
      const snapshot = emptySnapshot();
      snapshot.stakeholders.items = [stakeholder()];
      snapshot.vision = { ...blankVision(), vision: "V" };
      return summarize("P", snapshot);
    };

    it("counts the stakeholder", () => {
      expect(summary().counts.stakeholders).toBe(1);
    });

    it("calls the vision a draft", () => {
      expect(summary().visionState).toBe("draft");
    });
  });

  describe("when the report has nothing to say about them", () => {
    const markdown = () => {
      const snapshot = emptySnapshot();
      return buildReport("md", summarize("P", snapshot), snapshot, []);
    };

    it("has no Vision and scope section", () => {
      expect(markdown()).not.toContain("## Vision and scope");
    });

    it("has no Stakeholders section", () => {
      expect(markdown()).not.toContain("## Stakeholders");
    });
  });

  describe("when the report has a vision and stakeholders", () => {
    const markdown = () => {
      const snapshot = emptySnapshot();
      snapshot.requirements.items = [{ ...blankRequirement("functional", []), statement: "Export CSV" }];
      snapshot.vision = { ...blankVision(), vision: "One ledger for all.", goals: ["Close in one day.", "Retire two systems."], outOfScope: [], status: "approved", approvedBy: "The board", approvedOn: "2026-03-01" };
      snapshot.stakeholders.items = [
        stakeholder({ id: "STK-001", name: "Clerk", influence: "low", interest: "high" }),
        stakeholder({ id: "STK-002", name: "CFO", role: "Sponsor", influence: "high", concerns: "Audit trail", links: [{ kind: "requirement", id: "REQ-001" }] }),
      ];
      snapshot.principles.items = [{ ...snapshot.principles.items[0] ?? { id: "PRN-001", name: "Buy", category: "general", statement: "s", rationale: "", implications: "", status: "proposed", owner: "", links: [], notes: "" } }];
      return buildReport("md", summarize("P", snapshot), snapshot, []);
    };

    it("has a Vision and scope section", () => {
      expect(markdown()).toContain("## Vision and scope");
    });

    it("gives the approval status, approver and date", () => {
      expect(markdown()).toContain("Status: Approved · Approved by The board · on 2026-03-01");
    });

    it("gives the vision", () => {
      expect(markdown()).toContain("One ledger for all.");
    });

    it("lists the goals", () => {
      expect(markdown()).toContain("**Goals**\n\n- Close in one day.\n- Retire two systems.");
    });

    it("leaves out an empty out-of-scope list", () => {
      expect(markdown()).not.toContain("Out of scope");
    });

    it("has a Stakeholders section", () => {
      expect(markdown()).toContain("## Stakeholders");
    });

    it("lists the more influential stakeholder first", () => {
      const text = markdown();
      expect(text.indexOf("CFO")).toBeLessThan(text.indexOf("Clerk"));
    });

    it("gives the title of a linked requirement", () => {
      expect(markdown()).toContain("REQ-001 Export CSV");
    });

    it("puts the vision before the stakeholders", () => {
      const text = markdown();
      expect(text.indexOf("## Vision and scope")).toBeLessThan(text.indexOf("## Stakeholders"));
    });

    it("puts the stakeholders before the principles", () => {
      const text = markdown();
      expect(text.indexOf("## Stakeholders")).toBeLessThan(text.indexOf("## Principles"));
    });
  });
});
