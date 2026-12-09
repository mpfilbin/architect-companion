import { describe, expect, it } from "vitest";
import { cloneAdr, parseTags, sameAdr, syncFromDisk, tagsText } from "../../../src/ui/decisions/editor-model";
import { sampleAdr } from "../../support/fixtures";

describe("Parsing tags", () => {
  it("splits comma-separated tags, trimming and dropping blanks", () => {
    expect(parseTags(" a, ,b ,c")).toEqual(["a", "b", "c"]);
  });
});

describe("Formatting tags", () => {
  it("joins them with commas", () => {
    expect(tagsText(["a", "b"])).toBe("a, b");
  });
});

describe("Syncing a decision with the disk", () => {
  const loaded = () => sampleAdr();

  describe("when the draft is new", () => {
    it("is unchanged", () => {
      expect(syncFromDisk({ loaded: null, draft: sampleAdr() }, undefined)).toEqual({ kind: "unchanged" });
    });
  });

  describe("when the decision is gone from the disk", () => {
    it("reports it gone", () => {
      expect(syncFromDisk({ loaded: loaded(), draft: loaded() }, undefined)).toEqual({ kind: "gone" });
    });
  });

  describe("when the disk matches what was loaded", () => {
    it("is unchanged, whatever the draft says", () => {
      expect(syncFromDisk({ loaded: loaded(), draft: sampleAdr({ title: "edited" }) }, cloneAdr(loaded()))).toEqual({ kind: "unchanged" });
    });
  });

  describe("when the disk changed", () => {
    const disk = () => sampleAdr({ context: "changed elsewhere" });

    it("replaces a clean form", () => {
      expect(syncFromDisk({ loaded: loaded(), draft: cloneAdr(loaded()) }, disk())).toEqual({ kind: "replace", adr: disk() });
    });

    it("flags a conflict with a dirty form", () => {
      expect(syncFromDisk({ loaded: loaded(), draft: sampleAdr({ title: "mine" }) }, disk())).toEqual({ kind: "conflict", adr: disk() });
    });
  });
});

describe("Comparing decisions", () => {
  it("treats equal decisions as the same", () => {
    expect(sameAdr(sampleAdr(), sampleAdr())).toBe(true);
  });

  it("tells decisions with different tags apart", () => {
    expect(sameAdr(sampleAdr(), sampleAdr({ tags: ["x"] }))).toBe(false);
  });
});
