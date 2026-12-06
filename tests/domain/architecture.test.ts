import { describe, expect, it } from "vitest";
import {
  ORDERED_STYLES, newBlock, ratingTone, styleDecision, styleDrivers, topologyLabel,
} from "../../src/domain/architecture";
import { STYLES, styleById } from "../../src/domain/catalog";
import { blockNeedsChange } from "../../src/domain/architecture";
import { visionNeedsApprover } from "../../src/domain/vision";
import { newQualityItem } from "../../src/domain/quality";

describe("architecture rules", () => {
  it("orders styles monolithic first, then distributed, covering every style", () => {
    expect(ORDERED_STYLES).toHaveLength(STYLES.length);
    const firstDistributed = ORDERED_STYLES.findIndex((s) => s.topology === "distributed");
    expect(ORDERED_STYLES.slice(0, firstDistributed).every((s) => s.topology === "monolithic")).toBe(true);
    expect(ORDERED_STYLES.slice(firstDistributed).every((s) => s.topology === "distributed")).toBe(true);
    expect(ORDERED_STYLES[0].id).toBe("layered");
  });

  it("labels topology from the catalog", () => {
    expect(topologyLabel(styleById("layered")!)).toBe("Monolithic");
    expect(topologyLabel(styleById("microservices")!)).toBe("Distributed");
  });

  it("drivers are driving or high-priority characteristics", () => {
    const a = { ...newQualityItem("performance", "a"), driving: true };
    const b = { ...newQualityItem("security", "b"), priority: "high" as const };
    const c = newQualityItem("cost", "c");
    expect(styleDrivers([a, b, c]).map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("tones ratings green, yellow and red", () => {
    expect([5, 4, 3, 2, 1].map(ratingTone)).toEqual(["green", "green", "yellow", "red", "red"]);
  });

  it("builds the app's style decision", () => {
    const layered = styleById("layered")!;
    const adr = styleDecision(layered, "2026-11-29");
    expect(adr).toMatchObject({
      fileName: "", id: "", title: "Adopt Layered / N-tier", status: "proposed", date: "2026-11-29",
      tags: ["style"],
      context: `${layered.summary}\n\nUse it when: ${layered.when}`,
      decision: "Use Layered / N-tier as the primary architectural style.",
      consequences: layered.pitfalls.map((p) => `- ${p}`).join("\n"),
    });
    expect(adr.alternatives.split("\n")).toHaveLength(STYLES.length - 1);
    expect(adr.alternatives).not.toContain("Layered / N-tier:");
  });

  it("builds a new block with trimmed fields and empty extras", () => {
    expect(newBlock({ name: " API ", kind: "Layer", responsibility: " Requests " }, "b1")).toEqual({
      id: "b1", name: "API", kind: "Layer", responsibility: "Requests", technology: "", dependsOn: [], state: "retained", domain: "", change: "",
    });
  });
});

describe("blockNeedsChange", () => {
  it("is true for a changed, retired or new block with nothing said, and never for a retained one", () => {
    for (const state of ["changed", "retired", "new"] as const) {
      expect(blockNeedsChange({ state, change: "" }), state).toBe(true);
      expect(blockNeedsChange({ state, change: "   " }), `${state} blanks`).toBe(true);
      expect(blockNeedsChange({ state, change: "Moves" }), `${state} said`).toBe(false);
    }
    expect(blockNeedsChange({ state: "retained", change: "" })).toBe(false);
  });
});

describe("visionNeedsApprover", () => {
  it("is true only for an approved vision with nobody named", () => {
    expect(visionNeedsApprover({ status: "approved", approvedBy: "" })).toBe(true);
    expect(visionNeedsApprover({ status: "approved", approvedBy: "  " })).toBe(true);
    expect(visionNeedsApprover({ status: "approved", approvedBy: "The board" })).toBe(false);
    expect(visionNeedsApprover({ status: "draft", approvedBy: "" })).toBe(false);
  });
});
