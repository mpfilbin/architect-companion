/** Zoom and pan math for an image in a view. Kept free of the DOM, since jsdom does no layout. */

export interface Size { width: number; height: number }
export interface Point { x: number; y: number }
/** Image scale (1 = natural) and the offset of its top-left corner within the view, in px. */
export interface View { scale: number; x: number; y: number }

export const MAX_SCALE = 3;
export const ZOOM_STEP = 1.5;
export const PAN_STEP = 40;

/** The size of an image with this width-to-height ratio drawn as large as it can be within `box` without cropping. */
export function containedSize(ratio: number, box: Size): Size {
  if (!(ratio > 0) || box.width <= 0 || box.height <= 0) return { width: box.width, height: box.height };
  const width = Math.min(box.width, box.height * ratio);
  return { width, height: width / ratio };
}

/** The scale of the un-zoomed image: natural size, shrunk if needed to fit the width. */
export function fitScale(natural: Size, box: Size): number {
  return natural.width > 0 && box.width > 0 ? Math.min(1, box.width / natural.width) : 1;
}

const clamp = (value: number, low: number, high: number): number => Math.min(Math.max(value, low), high);

/** A larger image keeps covering the view; a smaller one stays inside it. */
function clampOffset(offset: number, slack: number): number {
  return clamp(offset, Math.min(0, slack), Math.max(0, slack));
}

export function clampView(view: View, natural: Size, box: Size): View {
  return {
    scale: view.scale,
    x: clampOffset(view.x, box.width - natural.width * view.scale),
    y: clampOffset(view.y, box.height - natural.height * view.scale),
  };
}

/** Zooms about `point`; null means "back to fitted". */
export function zoomAt(view: View, factor: number, point: Point, natural: Size, box: Size): View | null {
  if (natural.width <= 0 || natural.height <= 0) return null;
  const fit = fitScale(natural, box);
  const scale = clamp(view.scale * factor, fit, MAX_SCALE);
  if (scale <= fit * 1.001) return null;
  const ratio = scale / view.scale;
  return clampView({ scale, x: point.x - (point.x - view.x) * ratio, y: point.y - (point.y - view.y) * ratio }, natural, box);
}

export function panBy(view: View, dx: number, dy: number, natural: Size, box: Size): View {
  return clampView({ scale: view.scale, x: view.x + dx, y: view.y + dy }, natural, box);
}
