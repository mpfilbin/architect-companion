import { describe, expect, it } from "vitest";
import { healthTarget, referenceTarget } from "../../src/ui/references";

describe("referenceTarget", () => {
  it("maps traceability keys to a module and item", () => {
    expect(referenceTarget({ key: "risk-RSK-001", to: "/risks" })).toEqual({ module: "risks", item: "RSK-001", tab: null });
    expect(referenceTarget({ key: "req-REQ-002", to: "/requirements" })).toEqual({ module: "requirements", item: "REQ-002", tab: null });
    expect(referenceTarget({ key: "qa-1234", to: "/quality" })).toEqual({ module: "quality", item: "1234", tab: null });
    expect(referenceTarget({ key: "trade-t1", to: "/quality" })).toEqual({ module: "quality", item: null, tab: "tradeoffs" });
    expect(referenceTarget({ key: "adr-0002-x.md", to: "/decisions" })).toEqual({ module: "decisions", item: "0002-x.md", tab: null });
    expect(referenceTarget({ key: "x", to: "/nowhere" })).toBeNull();
  });
});

describe("healthTarget", () => {
  it("maps health links to modules", () => {
    expect(healthTarget("/risks")).toBe("risks");
    expect(healthTarget("/architecture")).toBe("architecture");
    expect(healthTarget("/diagrams")).toBeNull();
  });
});
