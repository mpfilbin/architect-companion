/** Where a diagram's source editor sits: beside the diagram (left of it), or below it. */
export type DiagramEditorLayout = "beside" | "below";

/** How much of the editor's area the source takes: never so little that it vanishes, nor so much that the diagram does. */
export const MIN_SHARE = 0.15;
export const MAX_SHARE = 0.85;
export const DEFAULT_SHARE = 0.5;
/** What an arrow key on the divider moves it by, as a part of the area. */
export const KEY_STEP = 0.02;

/** The source's share kept within its limits; anything that is not a number gives the default. */
export function clampShare(share: unknown): number {
  if (typeof share !== "number" || !Number.isFinite(share)) return DEFAULT_SHARE;
  return Math.min(Math.max(share, MIN_SHARE), MAX_SHARE);
}

/** The source's share of each layout, remembered separately since the two shapes want different sizes. */
export interface DiagramEditorSplit {
  beside: number;
  below: number;
}

export const DEFAULT_SPLIT: DiagramEditorSplit = { beside: DEFAULT_SHARE, below: DEFAULT_SHARE };

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * The source's share when the divider is dragged to `pointer`, in an editor area at `box`. Beside, the source is
 * on the left; below, it is at the bottom.
 */
export function shareAtPointer(layout: DiagramEditorLayout, pointer: { x: number; y: number }, box: Box): number {
  if (box.width <= 0 || box.height <= 0) return DEFAULT_SHARE;
  const raw = layout === "beside" ? (pointer.x - box.left) / box.width : (box.top + box.height - pointer.y) / box.height;
  return clampShare(raw);
}

/**
 * The share after a key on the divider, or null when the key does nothing there. An arrow moves the divider the way
 * it points: left or right beside, up or down below. Home and End give the source the least or the most.
 */
export function shareAfterKey(layout: DiagramEditorLayout, share: number, key: string): number | null {
  if (key === "Home") return MIN_SHARE;
  if (key === "End") return MAX_SHARE;
  // Beside, the source is to the left of the divider; below, it is under it.
  const grows = layout === "beside" ? "ArrowRight" : "ArrowUp";
  const shrinks = layout === "beside" ? "ArrowLeft" : "ArrowDown";
  if (key === grows) return clampShare(share + KEY_STEP);
  if (key === shrinks) return clampShare(share - KEY_STEP);
  return null;
}
