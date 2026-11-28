import { describe, expect, it } from "vitest";
import { cloneAdr, parseTags, sameAdr, syncFromDisk, tagsText } from "../../../src/ui/decisions/editor-model";
import { sampleAdr } from "../../support/fixtures";

describe("tags", () => {
  it("parses comma-separated tags and formats them back", () => {
    expect(parseTags(" a, ,b ,c")).toEqual(["a", "b", "c"]);
    expect(tagsText(["a", "b"])).toBe("a, b");
  });
});

describe("syncFromDisk", () => {
  const loaded = sampleAdr();
  it("ignores new drafts", () => {
    expect(syncFromDisk({ loaded: null, draft: sampleAdr() }, undefined)).toEqual({ kind: "unchanged" });
  });
  it("reports deletion", () => {
    expect(syncFromDisk({ loaded, draft: loaded }, undefined)).toEqual({ kind: "gone" });
  });
  it("does nothing when the disk matches what was loaded", () => {
    expect(syncFromDisk({ loaded, draft: sampleAdr({ title: "edited" }) }, cloneAdr(loaded))).toEqual({ kind: "unchanged" });
  });
  it("replaces a clean form and flags a dirty one", () => {
    const disk = sampleAdr({ context: "changed elsewhere" });
    expect(syncFromDisk({ loaded, draft: cloneAdr(loaded) }, disk)).toEqual({ kind: "replace", adr: disk });
    expect(syncFromDisk({ loaded, draft: sampleAdr({ title: "mine" }) }, disk)).toEqual({ kind: "conflict", adr: disk });
  });
  it("compares by value", () => {
    expect(sameAdr(sampleAdr(), sampleAdr())).toBe(true);
    expect(sameAdr(sampleAdr(), sampleAdr({ tags: ["x"] }))).toBe(false);
  });
});
