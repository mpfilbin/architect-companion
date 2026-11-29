import { describe, expect, it, vi } from "vitest";
import { applySnapshot, resolveInlineAsset, type SnapshotStore } from "../../../src/ui/sketches/apply-snapshot";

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

describe("applySnapshot", () => {
  it("loads the sanitised snapshot as a remote change", () => {
    const { store, isMerging } = fakeStore([]);
    const load = vi.fn(() => expect(isMerging()).toBe(true));
    const snapshot = {
      store: { "asset:a": { id: "asset:a", typeName: "asset", type: "image", props: { src: "https://example.invalid/a.png" } } },
      schema: {},
    };
    expect(applySnapshot(store, snapshot, load)).toBe(true);
    expect(load).toHaveBeenCalledWith({
      store: { "asset:a": { id: "asset:a", typeName: "asset", type: "image", props: { src: null } } },
      schema: {},
    });
  });

  it("clears shapes, bindings and assets for an empty or unreadable file, as a remote change", () => {
    const { store, log } = fakeStore([
      { id: "document:document", typeName: "document" },
      { id: "page:p", typeName: "page" },
      { id: "shape:s", typeName: "shape" },
      { id: "binding:b", typeName: "binding" },
      { id: "asset:a", typeName: "asset" },
      { id: "instance", typeName: "instance" },
    ]);
    const load = vi.fn();
    expect(applySnapshot(store, null, load)).toBe(true);
    expect(load).not.toHaveBeenCalled();
    expect(log).toEqual(["remove shape:s,binding:b,asset:a merging=true"]);
  });

  it("reports a snapshot tldraw rejects", () => {
    const { store } = fakeStore([]);
    expect(applySnapshot(store, { store: {}, schema: {} }, () => { throw new Error("migration failed"); })).toBe(false);
  });
});

describe("resolveInlineAsset", () => {
  it("shows only data: URLs", () => {
    expect(resolveInlineAsset({ props: { src: "data:image/png;base64,AA==" } })).toBe("data:image/png;base64,AA==");
    expect(resolveInlineAsset({ props: { src: "https://example.invalid/a.png" } })).toBeNull();
    expect(resolveInlineAsset({ props: { src: "asset:abc" } })).toBeNull();
    expect(resolveInlineAsset({ props: { src: null } })).toBeNull();
    expect(resolveInlineAsset({ props: {} })).toBeNull();
  });
});
