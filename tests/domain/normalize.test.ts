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

describe("Reading a project's metadata", () => {
  describe("when the name is missing", () => {
    it("says the project has no name", () => {
      expect(() => normalizeMeta({}, "p")).toThrow("architect.json in p is missing a project name");
    });
  });

  describe("when the file is not an object", () => {
    it("is refused", () => {
      expect(() => normalizeMeta("nope", "p")).toThrow();
    });
  });

  describe("when only the name is given", () => {
    const meta = () => normalizeMeta({ name: "X" }, "p");

    it("keeps the name", () => {
      expect(meta().name).toBe("X");
    });

    it("defaults the description to empty", () => {
      expect(meta().description).toBe("");
    });

    it("defaults the schema version to 1", () => {
      expect(meta().schemaVersion).toBe(1);
    });

    it("stamps a creation time", () => {
      expect(typeof meta().created).toBe("string");
    });
  });
});

describe("Reading the architecture", () => {
  describe("when the file is not an object", () => {
    it("is an empty document", () => {
      expect(normalizeArchitecture(42)).toEqual({ primaryStyleId: "", baselineStyleId: "", integrationPattern: "", blocks: [] });
    });
  });

  describe("when the file has a field that is not part of the document", () => {
    it("drops it", () => {
      expect(normalizeArchitecture({ primaryStyleId: "layered", rationale: "old" })).toEqual({ primaryStyleId: "layered", baselineStyleId: "", integrationPattern: "", blocks: [] });
    });
  });

  describe("when blocks are missing ids or are not objects", () => {
    it("drops them and defaults the fields of the rest", () => {
      expect(normalizeArchitecture({ blocks: [{ id: "b1" }, { name: "no id" }, null] }).blocks).toEqual([
        { id: "b1", name: "Untitled", kind: "Component", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" },
      ]);
    });
  });

  describe("when a block has a state, domain and change", () => {
    const doc = () => normalizeArchitecture({ baselineStyleId: "layered", blocks: [{ id: "b1", state: "new", domain: "data", change: "Build it" }, { id: "b2", state: "paused", domain: "people", change: 4 }] });

    it("reads the baseline style", () => {
      expect(doc().baselineStyleId).toBe("layered");
    });

    it("reads the values it knows", () => {
      expect(doc().blocks.map((b) => [b.state, b.domain, b.change])[0]).toEqual(["new", "data", "Build it"]);
    });

    it("falls back to the defaults for values it does not know", () => {
      expect(doc().blocks.map((b) => [b.state, b.domain, b.change])[1]).toEqual(["retained", "", ""]);
    });
  });

  describe("when blocks have the business domain", () => {
    const domains = () => normalizeArchitecture({ blocks: [{ id: "b1", domain: "business" }, { id: "b2", domain: "Business" }, { id: "b3", domain: "people" }] }).blocks.map((b) => b.domain);

    it("accepts it", () => {
      expect(domains()[0]).toBe("business");
    });

    it("replaces the same word in another case", () => {
      expect(domains()[1]).toBe("");
    });

    it("replaces a domain it does not know", () => {
      expect(domains()[2]).toBe("");
    });
  });

  describe("when the style is the legacy orchestration style", () => {
    const doc = () => normalizeArchitecture({ primaryStyleId: "orchestration" });

    it("migrates it to microservices", () => {
      expect(doc().primaryStyleId).toBe("microservices");
    });

    it("sets the integration pattern to orchestration", () => {
      expect(doc().integrationPattern).toBe("orchestration");
    });
  });
});

describe("Reading the quality attributes", () => {
  const doc = () => normalizeQuality({ items: [{ id: "q1", priority: "urgent" }], tradeoffs: [{ leftId: "x" }] });

  it("defaults an unknown priority to medium", () => {
    expect(doc().items[0].priority).toBe("medium");
  });

  it("names a characteristic that has no name", () => {
    expect(doc().items[0].name).toBe("Characteristic");
  });

  it("drops a trade-off that is missing a side", () => {
    expect(doc().tradeoffs).toEqual([]);
  });
});

describe("Reading the requirements", () => {
  describe("when the type, priority and status are not known", () => {
    it("falls back to functional, should and captured", () => {
      const doc = normalizeRequirements({ items: [{ id: "R1", type: "magic", priority: "now", status: "?" }] });
      expect(doc.items[0]).toMatchObject({ type: "functional", priority: "should", status: "captured" });
    });
  });

  describe("when a type, priority or status is one the screens offer", () => {
    const one = (field: string, value: string) => normalizeRequirements({ items: [{ id: "R", [field]: value }] }).items[0] as unknown as Record<string, string>;

    it.each(REQUIREMENT_TYPES.map((o) => o.value))("keeps the type %s", (value) => {
      expect(one("type", value).type).toBe(value);
    });

    it.each(REQUIREMENT_PRIORITIES.map((o) => o.value))("keeps the priority %s", (value) => {
      expect(one("priority", value).priority).toBe(value);
    });

    it.each(REQUIREMENT_STATUSES.map((o) => o.value))("keeps the status %s", (value) => {
      expect(one("status", value).status).toBe(value);
    });
  });
});

describe("Reading the risks", () => {
  describe("when only the initial rating is given", () => {
    const doc = () => normalizeRisks({ items: [{ id: "K1", initialEffect: "critical", initialFrequency: "likely" }] });

    it("defaults the residual rating to the initial one", () => {
      expect(doc().items[0]).toMatchObject({ residualEffect: "critical", residualFrequency: "likely" });
    });

    it("defaults the category, phase and status", () => {
      expect(doc().items[0]).toMatchObject({ category: "technical", admPhase: "G", status: "identified" });
    });
  });

  describe("when a value is one the screens offer", () => {
    const one = (field: string, value: string) => normalizeRisks({ items: [{ id: "K", [field]: value }] }).items[0] as unknown as Record<string, string>;

    it.each(EFFECTS.map((o) => o.id))("keeps the effect %s", (id) => {
      expect(one("initialEffect", id).initialEffect).toBe(id);
    });

    it.each(FREQUENCIES.map((o) => o.id))("keeps the frequency %s", (id) => {
      expect(one("initialFrequency", id).initialFrequency).toBe(id);
    });

    it.each(CATEGORIES.map((o) => o.id))("keeps the category %s", (id) => {
      expect(one("category", id).category).toBe(id);
    });

    it.each(RISK_STATUSES.map((o) => o.id))("keeps the status %s", (id) => {
      expect(one("status", id).status).toBe(id);
    });
  });
});
