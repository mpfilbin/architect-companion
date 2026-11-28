import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, mergeSettings } from "../src/settings";

describe("mergeSettings", () => {
  it("returns the default values when nothing is stored", () => {
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(mergeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });

  it("returns a copy, never DEFAULT_SETTINGS itself", () => {
    expect(mergeSettings(null)).not.toBe(DEFAULT_SETTINGS);
  });
});
