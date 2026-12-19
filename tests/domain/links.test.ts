import { describe, expect, it } from "vitest";
import { linkTargets, linkedIds, resolveLink } from "../../src/domain/links";
import { newQualityItem } from "../../src/domain/quality";
import { blankRequirement } from "../../src/domain/requirements";
import { emptyData, sampleAdr } from "../support/fixtures";

describe("Linking items to one another", () => {
  const data = () => {
    const d = emptyData();
    d.adrs = [sampleAdr()];
    d.requirements.items = [{ ...blankRequirement("functional", []), statement: "Export CSV" }];
    d.quality.items = [newQualityItem("security", "q1")];
    return d;
  };

  describe("when offering the targets of a kind", () => {
    it("offers every decision, with where it opens", () => {
      expect(linkTargets("decision", data())).toEqual([{ id: "0001", title: "0001 Use a modular monolith", module: "decisions", item: "0001-use-a-modular-monolith.md" }]);
    });

    it("offers every requirement, with where it opens", () => {
      expect(linkTargets("requirement", data())).toEqual([{ id: "REQ-001", title: "REQ-001 Export CSV", module: "requirements", item: "REQ-001" }]);
    });

    it("offers every quality item, with where it opens", () => {
      expect(linkTargets("quality", data())).toEqual([{ id: "q1", title: "Security", module: "quality", item: "q1" }]);
    });
  });

  describe("when resolving a link", () => {
    it("finds the item it names", () => {
      expect(resolveLink({ kind: "quality", id: "q1" }, data())?.title).toBe("Security");
    });

    it("finds nothing for an item that is missing", () => {
      expect(resolveLink({ kind: "quality", id: "gone" }, data())).toBeNull();
    });

    it("finds nothing for a kind that is not known, even one that is an Object method", () => {
      expect(resolveLink({ kind: "toString", id: "q1" }, data())).toBeNull();
    });
  });

  describe("when listing the ids linked of a kind", () => {
    it("lists only that kind", () => {
      expect(linkedIds([{ kind: "decision", id: "0001" }, { kind: "quality", id: "q1" }], "decision")).toEqual(["0001"]);
    });
  });
});
