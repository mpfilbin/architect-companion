import { sanitizeSketchSnapshot } from "../../domain/sketches";

/**
 * The part of tldraw's TLStore that applySnapshot uses. Structural, so this file needs no tldraw import and
 * tests can pass a stand-in (tldraw lives only under infrastructure/tldraw/).
 */
export interface SnapshotStore {
  /** Changes made inside `fn` reach listeners with source "remote", not "user" (@tldraw/store Store.mergeRemoteChanges). */
  mergeRemoteChanges(fn: () => void): void;
  allRecords(): readonly { id: string; typeName: string }[];
  remove(ids: string[]): void;
}

/** Record types that make up a sketch's content; pages, the document record and session state stay. */
const CONTENT_TYPES = new Set(["shape", "binding", "asset"]);

/**
 * Replaces the canvas with `snapshot` (sanitised: no network, C-15), or clears it when `snapshot` is null.
 * Runs as a remote change, so the editor's user-change listener doesn't write the file straight back.
 * Returns false when tldraw rejects the snapshot (e.g. a schema mismatch).
 */
export function applySnapshot(store: SnapshotStore, snapshot: unknown | null, load: (snapshot: unknown) => void): boolean {
  try {
    store.mergeRemoteChanges(() => {
      if (snapshot === null) {
        store.remove(store.allRecords().filter((record) => CONTENT_TYPES.has(record.typeName)).map((record) => record.id));
      } else {
        load(sanitizeSketchSnapshot(snapshot));
      }
    });
    return true;
  } catch {
    return false;
  }
}

/** The asset store's resolve(): only inline data: URLs are ever shown, so no image or video is fetched (C-15). */
export function resolveInlineAsset(asset: { props: object }): string | null {
  const src = "src" in asset.props ? asset.props.src : null;
  return typeof src === "string" && /^data:/i.test(src.trim()) ? src : null;
}
