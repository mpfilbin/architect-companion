import { describe, expect, it } from "vitest";
import { fitTone } from "../../../src/ui/architecture/fit-tone";

describe("fitTone", () => {
  it("colours by whole number: 1.x red, 2.x orange, 3.x yellow, 4.0 and up green", () => {
    expect([1, 1.9, 2, 2.9, 3, 3.9, 4, 4.5, 5].map(fitTone)).toEqual(["red", "red", "orange", "orange", "yellow", "yellow", "green", "green", "green"]);
  });

  it("uses the shown (one-decimal) value, and leaves a missing score plain", () => {
    expect(fitTone(3.96)).toBe("green"); // shown as 4.0
    expect(fitTone(null)).toBeNull();
    expect(fitTone(undefined)).toBeNull();
  });
});
