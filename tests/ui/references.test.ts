import { describe, expect, it } from "vitest";
import { healthTarget, referenceTarget } from "../../src/ui/references";

describe("Resolving a traceability reference", () => {
  it.each([
    [{ key: "risk-RSK-001", to: "/risks" }, { module: "risks", item: "RSK-001", tab: null }, "a risk to its item"],
    [{ key: "req-REQ-002", to: "/requirements" }, { module: "requirements", item: "REQ-002", tab: null }, "a requirement to its item"],
    [{ key: "qa-1234", to: "/quality" }, { module: "quality", item: "1234", tab: null }, "a quality attribute to its item"],
    [{ key: "trade-t1", to: "/quality" }, { module: "quality", item: null, tab: "tradeoffs" }, "a trade-off to the trade-offs tab"],
    [{ key: "adr-0002-x.md", to: "/decisions" }, { module: "decisions", item: "0002-x.md", tab: null }, "a decision to its file"],
  ])("maps %j to %j: %s", (reference, target) => {
    expect(referenceTarget(reference)).toEqual(target);
  });

  describe("when the module is unknown", () => {
    it("has no target", () => {
      expect(referenceTarget({ key: "x", to: "/nowhere" })).toBeNull();
    });
  });
});

describe("Resolving a health link", () => {
  it.each([["/risks", "risks"], ["/architecture", "architecture"]])("maps %s to the %s module", (link, module) => {
    expect(healthTarget(link)).toBe(module);
  });

  describe("when the link is not a module", () => {
    it("has no target", () => {
      expect(healthTarget("/diagrams")).toBeNull();
    });
  });
});

describe("Opening a principle from elsewhere", () => {
  describe("when a decision's reference names it", () => {
    it("opens that principle", () => {
      expect(referenceTarget({ key: "prn-PRN-001", kind: "Principle", title: "PRN-001 Buy before build", to: "/principles" })).toEqual({ module: "principles", item: "PRN-001", tab: null });
    });
  });

  describe("when a health issue points at principles", () => {
    it("opens the principles module", () => {
      expect(healthTarget("/principles")).toBe("principles");
    });
  });
});
