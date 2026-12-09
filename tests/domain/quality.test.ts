import { describe, expect, it } from "vitest";
import { availableCharacteristics, drivingCount, indexAfterDrop, newQualityItem, relevantTensions, searchCharacteristics } from "../../src/domain/quality";

describe("Creating a quality item", () => {
  describe("when the characteristic is in the catalog", () => {
    it("takes its name, category and defaults from the catalog", () => {
      expect(newQualityItem("performance", "q1")).toMatchObject({
        id: "q1", catalogId: "performance", name: "Performance", category: "Operational",
        priority: "medium", driving: false, adrIds: [], notes: "",
        scenario: { source: "", stimulus: "", environment: "", response: "", measure: "" },
      });
    });
  });

  describe("when the characteristic is not in the catalog", () => {
    it("asks for one from the catalog", () => {
      expect(() => newQualityItem("nope", "q2")).toThrow("Choose a characteristic from the catalog");
    });
  });
});

describe("Offering characteristics to add", () => {
  describe("when one has already been added", () => {
    const left = () => availableCharacteristics([newQualityItem("performance", "q1")]);

    it("does not offer it again", () => {
      expect(left().some((c) => c.id === "performance")).toBe(false);
    });

    it("still offers the others", () => {
      expect(left().some((c) => c.id === "security")).toBe(true);
    });
  });
});

describe("Listing the tensions that touch the project", () => {
  describe("when both sides of a tension are in the project", () => {
    it("marks both as present", () => {
      const found = relevantTensions([newQualityItem("performance", "q1"), newQualityItem("security", "q2")]);
      expect(found.find((t) => t.tension.leftId === "performance" && t.tension.rightId === "security")?.bothPresent).toBe(true);
    });
  });

  describe("when only one side of a tension is in the project", () => {
    it("marks both as not present", () => {
      const found = relevantTensions([newQualityItem("performance", "q1"), newQualityItem("security", "q2")]);
      expect(found.find((t) => t.tension.leftId === "performance" && t.tension.rightId === "evolvability")?.bothPresent).toBe(false);
    });
  });

  describe("when the project has no characteristics", () => {
    it("lists none", () => {
      expect(relevantTensions([])).toEqual([]);
    });
  });
});

describe("Counting driving items", () => {
  it("counts only the ones marked driving", () => {
    expect(drivingCount([{ ...newQualityItem("cost", "a"), driving: true }, newQualityItem("privacy", "b")])).toBe(1);
  });
});

describe("Finding where an item lands after a drop", () => {
  describe("when the gap is below the item", () => {
    it("shifts it up by one", () => {
      expect(indexAfterDrop(1, 4)).toBe(3);
    });
  });

  describe("when the gap is above the item", () => {
    it.each([[1, 0, 0], [3, 1, 1]])("leaves it alone for item %i and gap %i", (from, gap, expected) => {
      expect(indexAfterDrop(from, gap)).toBe(expected);
    });
  });

  describe("when the gap is on either side of the item", () => {
    it.each([[2, 2], [2, 3]])("keeps it in place for item 2 and gap %i%#", (_from, gap) => {
      expect(indexAfterDrop(2, gap)).toBe(2);
    });
  });
});

describe("Searching characteristics", () => {
  const def = (name: string, category: "Operational" | "Structural" | "Cross-cutting" = "Structural") => ({ id: name, name, category, definition: "d" });
  const catalog = [def("Auditability", "Cross-cutting"), def("Data durability", "Operational"), def("Durability", "Operational"), def("Fault-tolerance", "Operational"), def("Security", "Cross-cutting"), def("Testability")];
  const found = (query: string) => searchCharacteristics(catalog, query).map((d) => d.name);

  describe("when the query is blank", () => {
    it("returns everything, in order", () => {
      expect(found("   ")).toEqual(catalog.map((d) => d.name));
    });
  });

  describe("when the query matches the start of a name", () => {
    it("ignores case and ranks the name's start before a word's start", () => {
      expect(found(" DURA")).toEqual(["Durability", "Data durability"]);
    });
  });

  describe("when the query matches only inside a word", () => {
    it("finds those names, in order", () => {
      expect(found("tab")).toEqual(["Auditability", "Testability"]);
    });
  });

  describe("when the query matches the start of a word after a hyphen", () => {
    it("finds the name", () => {
      expect(found("tol")).toEqual(["Fault-tolerance"]);
    });
  });

  describe("when a name starts with the query and others contain it", () => {
    it("ranks the name that starts with it first", () => {
      expect(found("t")[0]).toBe("Testability");
    });
  });

  describe("when the query is a category", () => {
    it("matches the names in that category", () => {
      expect(found("cross")).toEqual(["Auditability", "Security"]);
    });
  });

  describe("when the query has several words", () => {
    it("needs every word to match", () => {
      expect(found("dura oper")).toEqual(["Data durability", "Durability"]);
    });

    it("finds nothing when one word matches nothing", () => {
      expect(found("dura cross")).toEqual([]);
    });
  });

  describe("when the query is only in a definition", () => {
    it("finds nothing, since definitions are not searched", () => {
      expect(searchCharacteristics([{ ...def("Security"), definition: "latency" }], "latency")).toEqual([]);
    });
  });
});
