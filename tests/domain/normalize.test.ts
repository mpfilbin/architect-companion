import { describe, expect, it } from "vitest";
import {
  normalizeArchitecture,
  normalizeMeta,
  normalizeQuality,
  normalizeRequirements,
  normalizeRisks,
} from "../../src/domain/normalize";

describe("normalizeMeta", () => {
  it("requires a name", () => {
    expect(() => normalizeMeta({}, "p")).toThrow("architect.json in p is missing a project name");
    expect(() => normalizeMeta("nope", "p")).toThrow();
  });
  it("fills defaults", () => {
    const meta = normalizeMeta({ name: "X" }, "p");
    expect(meta.name).toBe("X");
    expect(meta.description).toBe("");
    expect(meta.schemaVersion).toBe(1);
    expect(typeof meta.created).toBe("string");
  });
});

describe("normalizeArchitecture", () => {
  it("returns an empty doc for garbage", () => {
    expect(normalizeArchitecture(42)).toEqual({ primaryStyleId: "", integrationPattern: "", blocks: [] });
    expect(normalizeArchitecture({ primaryStyleId: "layered", rationale: "old" })).toEqual({ primaryStyleId: "layered", integrationPattern: "", blocks: [] });
  });
  it("drops blocks without an id and defaults fields", () => {
    const doc = normalizeArchitecture({ blocks: [{ id: "b1" }, { name: "no id" }, null] });
    expect(doc.blocks).toEqual([
      { id: "b1", name: "Untitled", kind: "Component", responsibility: "", technology: "", dependsOn: [] },
    ]);
  });
  it("migrates the legacy orchestration style", () => {
    const doc = normalizeArchitecture({ primaryStyleId: "orchestration" });
    expect(doc.primaryStyleId).toBe("microservices");
    expect(doc.integrationPattern).toBe("orchestration");
  });
});

describe("normalizeQuality", () => {
  it("defaults priority to medium and drops bad tradeoffs", () => {
    const doc = normalizeQuality({ items: [{ id: "q1", priority: "urgent" }], tradeoffs: [{ leftId: "x" }] });
    expect(doc.items[0].priority).toBe("medium");
    expect(doc.items[0].name).toBe("Characteristic");
    expect(doc.tradeoffs).toEqual([]);
  });
});

describe("normalizeRequirements", () => {
  it("coerces unknown enums to defaults", () => {
    const doc = normalizeRequirements({ items: [{ id: "R1", type: "magic", priority: "now", status: "?" }] });
    expect(doc.items[0]).toMatchObject({ type: "functional", priority: "should", status: "captured" });
  });
});

describe("normalizeRisks", () => {
  it("defaults residual values to the initial ones", () => {
    const doc = normalizeRisks({ items: [{ id: "K1", initialEffect: "critical", initialFrequency: "likely" }] });
    expect(doc.items[0]).toMatchObject({
      residualEffect: "critical",
      residualFrequency: "likely",
      category: "technical",
      admPhase: "G",
      status: "identified",
    });
  });
});
