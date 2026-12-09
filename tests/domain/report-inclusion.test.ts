import { describe, expect, it } from "vitest";
import { inReport, isInReport, withReportChoice, withReportFolderRenamed, withReportMoves, withReportRemoved } from "../../src/domain/report-inclusion";
import { normalizeMeta } from "../../src/domain/normalize";

describe("Checking whether an item is in the report", () => {
  describe("when no list exists for its kind", () => {
    it.each([
      ["there is no selection", undefined, "diagram", "a.mmd"],
      ["the selection is empty", {}, "sketch", "a.tldr"],
      ["only the other kind has a list", { diagrams: ["a.mmd"] }, "sketch", "a.tldr"],
    ] as const)("is in, when %s", (_when, selection, kind, path) => {
      expect(isInReport(selection, kind, path)).toBe(true);
    });
  });

  describe("when a list exists for its kind", () => {
    it("is in when listed", () => {
      expect(isInReport({ diagrams: ["a.mmd"] }, "diagram", "a.mmd")).toBe(true);
    });

    it("is out when not listed", () => {
      expect(isInReport({ diagrams: ["a.mmd"] }, "diagram", "b.mmd")).toBe(false);
    });

    it("is out when the list is empty", () => {
      expect(isInReport({ diagrams: [] }, "diagram", "a.mmd")).toBe(false);
    });
  });
});

describe("Choosing whether an item is in the report", () => {
  const all = ["a.mmd", "b.mmd", "c.mmd"];

  describe("when it is the first choice", () => {
    it("writes the whole list, so taking one out leaves the rest in", () => {
      expect(withReportChoice(undefined, "diagram", all, "b.mmd", false)).toEqual({ diagrams: ["a.mmd", "c.mmd"] });
    });

    it("adds the item last when putting it in", () => {
      expect(withReportChoice(undefined, "diagram", all, "b.mmd", true)).toEqual({ diagrams: ["a.mmd", "c.mmd", "b.mmd"] });
    });
  });

  describe("when the other kind has a list", () => {
    it("keeps that list", () => {
      expect(withReportChoice({ sketches: ["s.tldr"] }, "diagram", ["a.mmd"], "a.mmd", false)).toEqual({ sketches: ["s.tldr"], diagrams: [] });
    });
  });

  describe("when the item is already listed and is put in again", () => {
    it("does not list its path twice", () => {
      expect(withReportChoice({ diagrams: ["a.mmd"] }, "diagram", ["a.mmd"], "a.mmd", true)).toEqual({ diagrams: ["a.mmd"] });
    });
  });
});

describe("Keeping the report's list up to date", () => {
  const selection = () => ({ diagrams: ["a.mmd", "Pay/b.mmd", "Pay/Deep/c.mmd", "Payments/d.mmd"] });

  describe("when an item moves", () => {
    it("follows it", () => {
      expect(withReportMoves(selection(), "diagram", [{ from: "a.mmd", to: "Pay/a.mmd" }])?.diagrams).toEqual(["Pay/a.mmd", "Pay/b.mmd", "Pay/Deep/c.mmd", "Payments/d.mmd"]);
    });
  });

  describe("when a folder is renamed", () => {
    it("follows the items in it, at any depth, but not a folder that merely starts the same", () => {
      expect(withReportFolderRenamed(selection(), "diagram", "Pay", "Cards")?.diagrams).toEqual(["a.mmd", "Cards/b.mmd", "Cards/Deep/c.mmd", "Payments/d.mmd"]);
    });
  });

  describe("when items go", () => {
    it("drops them from the list", () => {
      expect(withReportRemoved(selection(), "diagram", (path) => path.startsWith("Pay/"))?.diagrams).toEqual(["a.mmd", "Payments/d.mmd"]);
    });
  });

  describe("when the project has no list", () => {
    it("stays without one after a move", () => {
      expect(withReportMoves(undefined, "sketch", [{ from: "a", to: "b" }])).toBeUndefined();
    });

    it("stays without one after a removal", () => {
      expect(withReportRemoved(undefined, "diagram", () => true)).toBeUndefined();
    });
  });

  describe("when only the other kind has a list", () => {
    it("leaves it alone after a folder is renamed", () => {
      expect(withReportFolderRenamed({ diagrams: ["x"] }, "sketch", "a", "b")).toEqual({ diagrams: ["x"] });
    });
  });
});

describe("Keeping only the items in the report", () => {
  const items = [{ fileName: "a.mmd" }, { fileName: "b.mmd" }];

  describe("when there is no list", () => {
    it("keeps every item", () => {
      expect(inReport(undefined, "diagram", items)).toEqual(items);
    });
  });

  describe("when there is a list", () => {
    it("keeps the listed items", () => {
      expect(inReport({ diagrams: ["b.mmd"] }, "diagram", items)).toEqual([{ fileName: "b.mmd" }]);
    });
  });
});

describe("Reading the report selection from architect.json", () => {
  const base = { name: "P" };

  describe("when there is no report", () => {
    it("has no selection", () => {
      expect(normalizeMeta(base, "P").report).toBeUndefined();
    });
  });

  describe("when a list has something that is not a path", () => {
    it("keeps only the paths", () => {
      expect(normalizeMeta({ ...base, report: { diagrams: ["a.mmd", 3] } }, "P").report).toEqual({ diagrams: ["a.mmd"] });
    });
  });

  describe("when a list is empty", () => {
    it("keeps it, so nothing of that kind is in", () => {
      expect(normalizeMeta({ ...base, report: { sketches: [] } }, "P").report).toEqual({ sketches: [] });
    });
  });

  describe("when the report is not an object", () => {
    it("has no selection", () => {
      expect(normalizeMeta({ ...base, report: "all" }, "P").report).toBeUndefined();
    });
  });
});
