// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { markRequired } from "../../../src/ui/components/required";

function field(value = "", tag: "input" | "textarea" = "input") {
  const el = document.createElement(tag);
  el.value = value;
  return el;
}
function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event("input"));
}
const invalid = (el: HTMLElement) => [el.classList.contains("ac-invalid"), el.getAttribute("aria-invalid")];

describe("markRequired", () => {
  it("shows an empty field as invalid from the start", () => {
    const el = field();
    markRequired(el);
    expect(invalid(el)).toEqual([true, "true"]);
  });

  it("shows a field that starts with a value as valid", () => {
    const el = field("Payments");
    markRequired(el);
    expect(invalid(el)).toEqual([false, "false"]);
  });

  it("follows the typing: plain once there is a value, red again when it is cleared or only blanks", () => {
    const el = field();
    markRequired(el);
    type(el, "P");
    expect(invalid(el)).toEqual([false, "false"]);
    type(el, "");
    expect(invalid(el)).toEqual([true, "true"]);
    type(el, "   ");
    expect(invalid(el)).toEqual([true, "true"]);
    type(el, " a ");
    expect(invalid(el)).toEqual([false, "false"]);
  });

  it("works on a text area, and keeps the field's other classes", () => {
    const el = field("", "textarea");
    el.classList.add("keep");
    markRequired(el);
    expect(el.classList.contains("keep")).toBe(true);
    expect(invalid(el)).toEqual([true, "true"]);
    type(el, "x");
    expect(el.classList.contains("keep")).toBe(true);
    expect(invalid(el)).toEqual([false, "false"]);
  });

  it("accepts its own rule for what is valid", () => {
    const el = field("ab");
    markRequired(el, (value) => value.length >= 3);
    expect(invalid(el)).toEqual([true, "true"]);
    type(el, "abc");
    expect(invalid(el)).toEqual([false, "false"]);
  });
});
