import { describe, expect, it } from "vitest";
import { shapeKind, shapeLabel, shapeText } from "../../src/domain/sketch-shape-label";

describe("Naming a shape's kind", () => {
  describe("when the shape is a geo shape", () => {
    it("is named by its geometry", () => {
      expect(shapeKind("geo", { geo: "rectangle" })).toBe("Rectangle");
    });

    it("spells a hyphenated geometry as words", () => {
      expect(shapeKind("geo", { geo: "x-box" })).toBe("X box");
    });

    it("is Shape when it has no geometry", () => {
      expect(shapeKind("geo", {})).toBe("Shape");
    });
  });

  describe("when the shape is another known type", () => {
    it.each([
      ["note", "Sticky note"],
      ["draw", "Drawing"],
      ["arrow", "Arrow"],
    ])("names a %s as %s", (type, kind) => {
      expect(shapeKind(type, type === "arrow" ? null : {})).toBe(kind);
    });
  });

  describe("when the type is not known", () => {
    it("spells it out", () => {
      expect(shapeKind("ac-custom_thing", {})).toBe("Ac custom thing");
    });
  });

  describe("when the type is empty", () => {
    it("is Shape", () => {
      expect(shapeKind("", {})).toBe("Shape");
    });
  });
});

describe("Reading a shape's text", () => {
  describe("when there are several lines", () => {
    it("takes the first line that has text, with runs of spaces made one", () => {
      expect(shapeText("\n  Payment   gateway \nsecond")).toBe("Payment gateway");
    });
  });

  describe("when the text is only spaces", () => {
    it("is empty", () => {
      expect(shapeText("   ")).toBe("");
    });
  });

  describe("when there is no text", () => {
    it("is empty", () => {
      expect(shapeText(undefined)).toBe("");
    });
  });

  describe("when the text is long", () => {
    it("is cut at 40 characters", () => {
      expect(shapeText("a".repeat(60))).toHaveLength(40);
    });

    it("ends in an ellipsis", () => {
      expect(shapeText("a".repeat(60)).endsWith("…")).toBe(true);
    });
  });
});

describe("Labelling a shape", () => {
  describe("when the shape has text", () => {
    it("is the text, with the kind", () => {
      expect(shapeLabel("geo", { geo: "diamond" }, "Condition")).toEqual({ title: "Condition", kind: "Diamond" });
    });
  });

  describe("when the shape is an image without text", () => {
    it("is the image's name, with the kind Image", () => {
      expect(shapeLabel("image", {}, "", "Slack")).toEqual({ title: "Slack", kind: "Image" });
    });
  });

  describe("when the shape is an image without text or a name", () => {
    it("is titled Image", () => {
      expect(shapeLabel("image", {}, undefined, undefined)).toEqual({ title: "Image", kind: "Image" });
    });
  });

  describe("when the shape has no text and is not an image", () => {
    it("is titled by its kind", () => {
      expect(shapeLabel("arrow", {}, "")).toEqual({ title: "Arrow", kind: "Arrow" });
    });

    it("ignores a picture name it was given", () => {
      expect(shapeLabel("geo", { geo: "ellipse" }, "", "Not used")).toEqual({ title: "Ellipse", kind: "Ellipse" });
    });
  });
});
