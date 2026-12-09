// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { accepts, markRequired } from "../../../src/ui/components/required";

function field(value = "", tag: "input" | "textarea" = "input") {
  const el = document.createElement(tag);
  el.value = value;
  return el;
}
function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("input"));
}
const INVALID = [true, "true"];
const VALID = [false, "false"];
const state = (el: HTMLElement) => [el.classList.contains("ac-invalid"), el.getAttribute("aria-invalid")];

describe("Marking a field required", () => {
  describe("when the field starts empty", () => {
    it("shows it as invalid", () => {
      const el = field();
      markRequired(el);
      expect(state(el)).toEqual(INVALID);
    });

    describe("and a value is typed", () => {
      it("shows it as valid", () => {
        const el = field();
        markRequired(el);
        type(el, "P");
        expect(state(el)).toEqual(VALID);
      });

      it("shows it as valid when padded with blanks", () => {
        const el = field();
        markRequired(el);
        type(el, " a ");
        expect(state(el)).toEqual(VALID);
      });
    });
  });

  describe("when the field starts with a value", () => {
    it("shows it as valid", () => {
      const el = field("Payments");
      markRequired(el);
      expect(state(el)).toEqual(VALID);
    });

    it("shows it as invalid again when cleared", () => {
      const el = field("Payments");
      markRequired(el);
      type(el, "");
      expect(state(el)).toEqual(INVALID);
    });

    it("shows it as invalid when only blanks remain", () => {
      const el = field("Payments");
      markRequired(el);
      type(el, "   ");
      expect(state(el)).toEqual(INVALID);
    });
  });

  describe("when the field is a text area", () => {
    it("shows an empty one as invalid", () => {
      const el = field("", "textarea");
      markRequired(el);
      expect(state(el)).toEqual(INVALID);
    });

    it("shows it as valid once filled", () => {
      const el = field("", "textarea");
      markRequired(el);
      type(el, "x");
      expect(state(el)).toEqual(VALID);
    });

    it("keeps the field's other classes", () => {
      const el = field("", "textarea");
      el.classList.add("keep");
      markRequired(el);
      type(el, "x");
      expect(el.classList.contains("keep")).toBe(true);
    });
  });

  describe("when given its own rule", () => {
    const ruled = () => {
      const el = field("ab");
      markRequired(el, (value) => value.length >= 3);
      return el;
    };

    it("applies it to the starting value", () => {
      expect(state(ruled())).toEqual(INVALID);
    });

    it("applies it as the user types", () => {
      const el = ruled();
      type(el, "abc");
      expect(state(el)).toEqual(VALID);
    });
  });

  describe("when the rule changes", () => {
    const ruled = () => {
      const el = field("exports");
      let top = true;
      const recheck = markRequired(el, (value) => !(top && value === "exports"));
      top = false;
      return { el, recheck };
    };

    it("does not notice by itself", () => {
      expect(state(ruled().el)).toEqual(INVALID);
    });

    it("checks the field again when the returned function is called", () => {
      const { el, recheck } = ruled();
      recheck();
      expect(state(el)).toEqual(VALID);
    });
  });
});

describe("Accepting a value", () => {
  it.each([["a value", () => "x"], ["an empty string", () => ""], ["undefined", () => undefined]])("accepts a check that returns %s", (_what, check) => {
    expect(accepts(check)).toBe(true);
  });

  it("rejects a check that throws", () => {
    expect(accepts(() => { throw new Error("no"); })).toBe(false);
  });
});
