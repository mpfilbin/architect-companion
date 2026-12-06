import { describe, expect, it } from "vitest";
import {
  normalizeArchitecture,
  normalizeMeta,
  normalizeQuality,
  normalizeRequirements,
  normalizeRisks,
} from "../../src/domain/normalize";
import { REQUIREMENT_PRIORITIES, REQUIREMENT_STATUSES, REQUIREMENT_TYPES } from "../../src/domain/requirements";
import { CATEGORIES, EFFECTS, FREQUENCIES, RISK_STATUSES } from "../../src/domain/risks";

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
    expect(normalizeArchitecture(42)).toEqual({ primaryStyleId: "", baselineStyleId: "", integrationPattern: "", blocks: [] });
    expect(normalizeArchitecture({ primaryStyleId: "layered", rationale: "old" })).toEqual({ primaryStyleId: "layered", baselineStyleId: "", integrationPattern: "", blocks: [] });
  });
  it("drops blocks without an id and defaults fields", () => {
    const doc = normalizeArchitecture({ blocks: [{ id: "b1" }, { name: "no id" }, null] });
    expect(doc.blocks).toEqual([
      { id: "b1", name: "Untitled", kind: "Component", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" },
    ]);
  });
  it("reads a block's state, domain and what changes, and falls back to the defaults for values it does not know", () => {
    const doc = normalizeArchitecture({ baselineStyleId: "layered", blocks: [{ id: "b1", state: "new", domain: "data", change: "Build it" }, { id: "b2", state: "paused", domain: "people", change: 4 }] });
    expect(doc.baselineStyleId).toBe("layered");
    expect(doc.blocks.map((b) => [b.state, b.domain, b.change])).toEqual([["new", "data", "Build it"], ["retained", "", ""]]);
  });
  it("accepts the business domain, and still replaces a domain it does not know", () => {
    const doc = normalizeArchitecture({ blocks: [{ id: "b1", domain: "business" }, { id: "b2", domain: "Business" }, { id: "b3", domain: "people" }] });
    expect(doc.blocks.map((b) => b.domain)).toEqual(["business", "", ""]);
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

describe("every value the screens offer is kept, not reset to a default", () => {
  it("for requirements: types, priorities and statuses", () => {
    for (const { value } of REQUIREMENT_TYPES) expect(normalizeRequirements({ items: [{ id: "R", type: value }] }).items[0].type, value).toBe(value);
    for (const { value } of REQUIREMENT_PRIORITIES) expect(normalizeRequirements({ items: [{ id: "R", priority: value }] }).items[0].priority, value).toBe(value);
    for (const { value } of REQUIREMENT_STATUSES) expect(normalizeRequirements({ items: [{ id: "R", status: value }] }).items[0].status, value).toBe(value);
  });

  it("for risks: effects, frequencies, categories and statuses", () => {
    const one = (field: string, value: string) => normalizeRisks({ items: [{ id: "K", [field]: value }] }).items[0] as unknown as Record<string, string>;
    for (const { id } of EFFECTS) expect(one("initialEffect", id).initialEffect, id).toBe(id);
    for (const { id } of FREQUENCIES) expect(one("initialFrequency", id).initialFrequency, id).toBe(id);
    for (const { id } of CATEGORIES) expect(one("category", id).category, id).toBe(id);
    for (const { id } of RISK_STATUSES) expect(one("status", id).status, id).toBe(id);
  });
});
