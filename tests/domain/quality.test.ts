import { describe, expect, it } from "vitest";
import { availableCharacteristics, drivingCount, indexAfterDrop, newQualityItem, relevantTensions, searchCharacteristics } from "../../src/domain/quality";

describe("quality rules", () => {
  it("creates items from the catalog", () => {
    const item = newQualityItem("performance", "q1");
    expect(item).toMatchObject({
      id: "q1", catalogId: "performance", name: "Performance", category: "Operational",
      priority: "medium", driving: false, adrIds: [], notes: "",
      scenario: { source: "", stimulus: "", environment: "", response: "", measure: "" },
    });
    expect(() => newQualityItem("nope", "q2")).toThrow("Choose a characteristic from the catalog");
  });

  it("offers only characteristics not yet added", () => {
    const left = availableCharacteristics([newQualityItem("performance", "q1")]);
    expect(left.some((c) => c.id === "performance")).toBe(false);
    expect(left.some((c) => c.id === "security")).toBe(true);
  });

  it("lists tensions touching the project and whether both sides are present", () => {
    const items = [newQualityItem("performance", "q1"), newQualityItem("security", "q2")];
    const found = relevantTensions(items);
    const perfSec = found.find((t) => t.tension.leftId === "performance" && t.tension.rightId === "security");
    expect(perfSec?.bothPresent).toBe(true);
    const perfEvo = found.find((t) => t.tension.leftId === "performance" && t.tension.rightId === "evolvability");
    expect(perfEvo?.bothPresent).toBe(false);
    expect(relevantTensions([])).toEqual([]);
  });

  it("counts driving items", () => {
    expect(drivingCount([{ ...newQualityItem("cost", "a"), driving: true }, newQualityItem("privacy", "b")])).toBe(1);
  });
});

describe("indexAfterDrop", () => {
  it("shifts a gap below the item up by one, and leaves a gap above it alone", () => {
    expect(indexAfterDrop(1, 0)).toBe(0);
    expect(indexAfterDrop(1, 4)).toBe(3);
    expect(indexAfterDrop(3, 1)).toBe(1);
  });

  it("is a no-op for the gaps on either side of the item", () => {
    expect(indexAfterDrop(2, 2)).toBe(2);
    expect(indexAfterDrop(2, 3)).toBe(2);
  });
});

describe("searchCharacteristics", () => {
  const def = (name: string, category: "Operational" | "Structural" | "Cross-cutting" = "Structural") => ({ id: name, name, category, definition: "d" });
  const catalog = [def("Auditability", "Cross-cutting"), def("Data durability", "Operational"), def("Durability", "Operational"), def("Fault-tolerance", "Operational"), def("Security", "Cross-cutting"), def("Testability")];
  const found = (query: string) => searchCharacteristics(catalog, query).map((d) => d.name);

  it("returns everything, in order, for a blank query", () => {
    expect(found("   ")).toEqual(catalog.map((d) => d.name));
  });

  it("ignores case and ranks a name's start, then a word's start, then anywhere", () => {
    expect(found(" DURA")).toEqual(["Durability", "Data durability"]);
    expect(found("tab")).toEqual(["Auditability", "Testability"]); // neither starts a word with it
    expect(found("tol")).toEqual(["Fault-tolerance"]);
    expect(found("t")[0]).toBe("Testability");
  });

  it("matches the category, and needs every word typed", () => {
    expect(found("cross")).toEqual(["Auditability", "Security"]);
    expect(found("dura oper")).toEqual(["Data durability", "Durability"]);
    expect(found("dura cross")).toEqual([]);
  });

  it("does not search definitions", () => {
    expect(searchCharacteristics([{ ...def("Security"), definition: "latency" }], "latency")).toEqual([]);
  });
});
