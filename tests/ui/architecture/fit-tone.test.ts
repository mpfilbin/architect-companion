import { describe, expect, it } from "vitest";
import { fitTone } from "../../../src/ui/architecture/fit-tone";

describe("Colouring a fit score", () => {
  describe("when the score is a number", () => {
    it.each([
      [1, "red"], [1.9, "red"],
      [2, "orange"], [2.9, "orange"],
      [3, "yellow"], [3.9, "yellow"],
      [4, "green"], [4.5, "green"], [5, "green"],
    ])("colours %s %s, by whole number", (score, tone) => {
      expect(fitTone(score)).toBe(tone);
    });

    it("uses the shown one-decimal value, so 3.96, shown as 4.0, is green", () => {
      expect(fitTone(3.96)).toBe("green");
    });
  });

  describe("when the score is missing", () => {
    it.each([null, undefined])("leaves %s plain", (score) => {
      expect(fitTone(score)).toBeNull();
    });
  });
});
