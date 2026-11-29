import { describe, expect, it } from "vitest";
import { availableCharacteristics, drivingCount, newQualityItem, relevantTensions } from "../../src/domain/quality";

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
