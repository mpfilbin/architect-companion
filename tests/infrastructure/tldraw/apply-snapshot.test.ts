import { describe, expect, it, vi } from "vitest";
import { applySnapshot, resolveInlineAsset, type SnapshotStore } from "../../../src/infrastructure/tldraw/apply-snapshot";

function fakeStore(records: { id: string; typeName: string }[]) {
  let merging = false;
  const log: string[] = [];
  const store: SnapshotStore = {
    mergeRemoteChanges(fn) {
      merging = true;
      try {
        fn();
      } finally {
        merging = false;
      }
    },
    allRecords: () => records,
    remove(ids) {
      log.push(`remove ${ids.join(",")} merging=${merging}`);
    },
  };
  return { store, log, isMerging: () => merging };
}

describe("Applying a snapshot to a sketch", () => {
  describe("when the snapshot is readable", () => {
    const snapshot = () => ({
      store: { "asset:a": { id: "asset:a", typeName: "asset", type: "image", props: { src: "https://example.invalid/a.png" } } },
      schema: {},
    });
    const applied = () => {
      const { store, isMerging } = fakeStore([]);
      const merging: boolean[] = [];
      const load = vi.fn(() => void merging.push(isMerging()));
      return { result: applySnapshot(store, snapshot(), load), load, merging };
    };

    it("succeeds", () => {
      expect(applied().result).toBe(true);
    });

    it("loads it as a remote change", () => {
      expect(applied().merging).toEqual([true]);
    });

    it("loads the sanitised snapshot", () => {
      expect(applied().load).toHaveBeenCalledWith({
        store: { "asset:a": { id: "asset:a", typeName: "asset", type: "image", props: { src: null } } },
        schema: {},
      });
    });
  });

  describe("when the file is empty or unreadable", () => {
    const cleared = () => {
      const { store, log } = fakeStore([
        { id: "document:document", typeName: "document" },
        { id: "page:p", typeName: "page" },
        { id: "shape:s", typeName: "shape" },
        { id: "binding:b", typeName: "binding" },
        { id: "asset:a", typeName: "asset" },
        { id: "instance", typeName: "instance" },
      ]);
      const load = vi.fn();
      return { result: applySnapshot(store, null, load), load, log };
    };

    it("succeeds", () => {
      expect(cleared().result).toBe(true);
    });

    it("loads nothing", () => {
      expect(cleared().load).not.toHaveBeenCalled();
    });

    it("clears shapes, bindings and assets as a remote change", () => {
      expect(cleared().log).toEqual(["remove shape:s,binding:b,asset:a merging=true"]);
    });
  });

  describe("when tldraw rejects the snapshot", () => {
    it("reports failure", () => {
      const { store } = fakeStore([]);
      expect(applySnapshot(store, { store: {}, schema: {} }, () => { throw new Error("migration failed"); })).toBe(false);
    });
  });
});

describe("Resolving an inline asset", () => {
  it("shows a data: URL", () => {
    expect(resolveInlineAsset({ props: { src: "data:image/png;base64,AA==" } })).toBe("data:image/png;base64,AA==");
  });

  describe("when the source is not a data: URL", () => {
    it.each([
      ["a web URL", { src: "https://example.invalid/a.png" }],
      ["an asset reference", { src: "asset:abc" }],
      ["null", { src: null }],
      ["missing", {}],
    ])("shows nothing for %s", (_what, props) => {
      expect(resolveInlineAsset({ props })).toBeNull();
    });
  });
});
