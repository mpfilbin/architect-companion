import { describe, expect, it } from "vitest";
import { shapeKind, shapeLabel, shapeText } from "../../src/domain/sketch-shape-label";

describe("shapeKind", () => {
  it("names a geo shape by its geometry, and the other types as a person would", () => {
    expect(shapeKind("geo", { geo: "rectangle" })).toBe("Rectangle");
    expect(shapeKind("geo", { geo: "x-box" })).toBe("X box");
    expect(shapeKind("geo", {})).toBe("Shape");
    expect(shapeKind("note", {})).toBe("Sticky note");
    expect(shapeKind("draw", {})).toBe("Drawing");
    expect(shapeKind("arrow", null)).toBe("Arrow");
  });

  it("spells out a type it does not know", () => {
    expect(shapeKind("ac-custom_thing", {})).toBe("Ac custom thing");
    expect(shapeKind("", {})).toBe("Shape");
  });
});

describe("shapeText", () => {
  it("takes the first line that has text, with spaces made one", () => {
    expect(shapeText("\n  Payment   gateway \nsecond")).toBe("Payment gateway");
    expect(shapeText("   ")).toBe("");
    expect(shapeText(undefined)).toBe("");
  });

  it("cuts long text at 40 characters", () => {
    const text = shapeText("a".repeat(60));
    expect(text).toHaveLength(40);
    expect(text.endsWith("…")).toBe(true);
  });
});

describe("shapeLabel", () => {
  it("is the shape's text, with its kind", () => {
    expect(shapeLabel("geo", { geo: "diamond" }, "Condition")).toEqual({ title: "Condition", kind: "Diamond" });
  });

  it("is an image's name when the image has no text, else the kind", () => {
    expect(shapeLabel("image", {}, "", "Slack")).toEqual({ title: "Slack", kind: "Image" });
    expect(shapeLabel("image", {}, undefined, undefined)).toEqual({ title: "Image", kind: "Image" });
    expect(shapeLabel("arrow", {}, "")).toEqual({ title: "Arrow", kind: "Arrow" });
  });

  it("uses the picture's name only for an image", () => {
    expect(shapeLabel("geo", { geo: "ellipse" }, "", "Not used")).toEqual({ title: "Ellipse", kind: "Ellipse" });
  });
});
