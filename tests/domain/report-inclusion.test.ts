import { describe, expect, it } from "vitest";
import { inReport, isInReport, withReportChoice, withReportFolderRenamed, withReportMoves, withReportRemoved } from "../../src/domain/report-inclusion";
import { normalizeMeta } from "../../src/domain/normalize";

describe("which diagrams and sketches are in the report", () => {
  it("has everything of a kind in it until a list exists for that kind", () => {
    expect(isInReport(undefined, "diagram", "a.mmd")).toBe(true);
    expect(isInReport({}, "sketch", "a.tldr")).toBe(true);
    expect(isInReport({ diagrams: ["a.mmd"] }, "sketch", "a.tldr")).toBe(true);
    expect(isInReport({ diagrams: ["a.mmd"] }, "diagram", "b.mmd")).toBe(false);
    expect(isInReport({ diagrams: [] }, "diagram", "a.mmd")).toBe(false);
  });

  it("writes the whole list on the first choice, so taking one out leaves the rest in", () => {
    const all = ["a.mmd", "b.mmd", "c.mmd"];
    expect(withReportChoice(undefined, "diagram", all, "b.mmd", false)).toEqual({ diagrams: ["a.mmd", "c.mmd"] });
    expect(withReportChoice(undefined, "diagram", all, "b.mmd", true)).toEqual({ diagrams: ["a.mmd", "c.mmd", "b.mmd"] });
  });

  it("keeps the other kind's list, and does not list a path twice", () => {
    expect(withReportChoice({ sketches: ["s.tldr"] }, "diagram", ["a.mmd"], "a.mmd", false)).toEqual({ sketches: ["s.tldr"], diagrams: [] });
    expect(withReportChoice({ diagrams: ["a.mmd"] }, "diagram", ["a.mmd"], "a.mmd", true)).toEqual({ diagrams: ["a.mmd"] });
  });

  it("follows items that move, folders that are renamed and items that go", () => {
    const selection = { diagrams: ["a.mmd", "Pay/b.mmd", "Pay/Deep/c.mmd", "Payments/d.mmd"] };
    expect(withReportMoves(selection, "diagram", [{ from: "a.mmd", to: "Pay/a.mmd" }])?.diagrams).toEqual(["Pay/a.mmd", "Pay/b.mmd", "Pay/Deep/c.mmd", "Payments/d.mmd"]);
    expect(withReportFolderRenamed(selection, "diagram", "Pay", "Cards")?.diagrams).toEqual(["a.mmd", "Cards/b.mmd", "Cards/Deep/c.mmd", "Payments/d.mmd"]);
    expect(withReportRemoved(selection, "diagram", (path) => path.startsWith("Pay/"))?.diagrams).toEqual(["a.mmd", "Payments/d.mmd"]);
  });

  it("leaves a project with no list without one when its items move or go", () => {
    expect(withReportMoves(undefined, "sketch", [{ from: "a", to: "b" }])).toBeUndefined();
    expect(withReportFolderRenamed({ diagrams: ["x"] }, "sketch", "a", "b")).toEqual({ diagrams: ["x"] });
    expect(withReportRemoved(undefined, "diagram", () => true)).toBeUndefined();
  });

  it("keeps only the items in the report", () => {
    const items = [{ fileName: "a.mmd" }, { fileName: "b.mmd" }];
    expect(inReport(undefined, "diagram", items)).toEqual(items);
    expect(inReport({ diagrams: ["b.mmd"] }, "diagram", items)).toEqual([{ fileName: "b.mmd" }]);
  });

  it("is read from architect.json, with a kind that has no list staying without one", () => {
    const base = { name: "P" };
    expect(normalizeMeta(base, "P").report).toBeUndefined();
    expect(normalizeMeta({ ...base, report: { diagrams: ["a.mmd", 3] } }, "P").report).toEqual({ diagrams: ["a.mmd"] });
    expect(normalizeMeta({ ...base, report: { sketches: [] } }, "P").report).toEqual({ sketches: [] });
    expect(normalizeMeta({ ...base, report: "all" }, "P").report).toBeUndefined();
  });
});
