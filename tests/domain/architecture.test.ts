import { describe, expect, it } from "vitest";
import {
  ORDERED_STYLES, blockNeedsChange, newBlock, ratingTone, styleDecision, styleDrivers, topologyLabel,
} from "../../src/domain/architecture";
import { STYLES, styleById } from "../../src/domain/catalog";
import { visionNeedsApprover } from "../../src/domain/vision";
import { newQualityItem } from "../../src/domain/quality";

describe("Ordering the architecture styles", () => {
  const firstDistributed = () => ORDERED_STYLES.findIndex((s) => s.topology === "distributed");

  it("covers every style", () => {
    expect(ORDERED_STYLES).toHaveLength(STYLES.length);
  });

  it("lists the monolithic styles first", () => {
    expect(ORDERED_STYLES.slice(0, firstDistributed()).every((s) => s.topology === "monolithic")).toBe(true);
  });

  it("lists the distributed styles after them", () => {
    expect(ORDERED_STYLES.slice(firstDistributed()).every((s) => s.topology === "distributed")).toBe(true);
  });

  it("starts with the layered style", () => {
    expect(ORDERED_STYLES[0].id).toBe("layered");
  });
});

describe("Labelling a style's topology", () => {
  it("labels a monolithic style Monolithic", () => {
    expect(topologyLabel(styleById("layered")!)).toBe("Monolithic");
  });

  it("labels a distributed style Distributed", () => {
    expect(topologyLabel(styleById("microservices")!)).toBe("Distributed");
  });
});

describe("Finding the drivers of a style choice", () => {
  const a = { ...newQualityItem("performance", "a"), driving: true };
  const b = { ...newQualityItem("security", "b"), priority: "high" as const };
  const c = newQualityItem("cost", "c");

  it("includes the driving and high-priority characteristics, and no others", () => {
    expect(styleDrivers([a, b, c]).map((i) => i.id)).toEqual(["a", "b"]);
  });
});

describe("Toning a rating", () => {
  it.each([[5, "green"], [4, "green"], [3, "yellow"], [2, "red"], [1, "red"]])("tones %i %s", (rating, tone) => {
    expect(ratingTone(rating)).toBe(tone);
  });
});

describe("Building the decision for a style", () => {
  const layered = styleById("layered")!;
  const adr = styleDecision(layered, "2026-11-29");

  it("starts as a proposed decision with no file or id", () => {
    expect(adr).toMatchObject({ fileName: "", id: "", status: "proposed", date: "2026-11-29" });
  });

  it("is titled Adopt and the style's name", () => {
    expect(adr.title).toBe("Adopt Layered / N-tier");
  });

  it("is tagged style", () => {
    expect(adr.tags).toEqual(["style"]);
  });

  it("explains the style's summary and when to use it", () => {
    expect(adr.context).toBe(`${layered.summary}\n\nUse it when: ${layered.when}`);
  });

  it("decides to use the style as the primary one", () => {
    expect(adr.decision).toBe("Use Layered / N-tier as the primary architectural style.");
  });

  it("lists the style's pitfalls as consequences", () => {
    expect(adr.consequences).toBe(layered.pitfalls.map((p) => `- ${p}`).join("\n"));
  });

  it("lists every other style as an alternative", () => {
    expect(adr.alternatives.split("\n")).toHaveLength(STYLES.length - 1);
  });

  it("does not list the chosen style as an alternative", () => {
    expect(adr.alternatives).not.toContain("Layered / N-tier:");
  });
});

describe("Building a new block", () => {
  it("trims the fields and leaves the extras empty", () => {
    expect(newBlock({ name: " API ", kind: "Layer", responsibility: " Requests " }, "b1")).toEqual({
      id: "b1", name: "API", kind: "Layer", responsibility: "Requests", technology: "", dependsOn: [], state: "retained", domain: "", change: "",
    });
  });
});

describe("Checking whether a block needs a change described", () => {
  describe.each(["changed", "retired", "new"] as const)("when the block is %s", (state) => {
    it("needs it when nothing is said", () => {
      expect(blockNeedsChange({ state, change: "" })).toBe(true);
    });

    it("needs it when only blanks are said", () => {
      expect(blockNeedsChange({ state, change: "   " })).toBe(true);
    });

    it("does not need it once something is said", () => {
      expect(blockNeedsChange({ state, change: "Moves" })).toBe(false);
    });
  });

  describe("when the block is retained", () => {
    it("never needs it", () => {
      expect(blockNeedsChange({ state: "retained", change: "" })).toBe(false);
    });
  });
});

describe("Checking whether a vision needs an approver", () => {
  describe("when it is approved", () => {
    it("needs one when nobody is named", () => {
      expect(visionNeedsApprover({ status: "approved", approvedBy: "" })).toBe(true);
    });

    it("needs one when the name is blank", () => {
      expect(visionNeedsApprover({ status: "approved", approvedBy: "  " })).toBe(true);
    });

    it("does not need one when someone is named", () => {
      expect(visionNeedsApprover({ status: "approved", approvedBy: "The board" })).toBe(false);
    });
  });

  describe("when it is a draft", () => {
    it("does not need one", () => {
      expect(visionNeedsApprover({ status: "draft", approvedBy: "" })).toBe(false);
    });
  });
});
