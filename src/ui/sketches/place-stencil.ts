import { base64Utf8 } from "../../kernel/encoding";
import type { StencilItem } from "../../domain/stencils";
import type { SketchIsland } from "../../kernel/ports/SketchCanvas";

/** The drag payload type: JSON `{ group, id }` naming a stencil. */
export const STENCIL_DRAG_TYPE = "application/x-ac-stencil";

/** What an <img> shows for a stencil. A picture's SVG is only ever an image, never markup in the page. */
export function thumbnailUrl(item: StencilItem): string {
  return item.kind === "shapes" ? item.thumbnail : `data:image/svg+xml;base64,${base64Utf8(item.svg)}`;
}

/** Places a stencil on the canvas (at a screen point, or the middle of the view). False when the editor is not ready or refuses it. */
export async function placeStencil(island: SketchIsland | null, item: StencilItem, at?: { x: number; y: number }): Promise<boolean> {
  if (!island) return false;
  if (item.kind === "shapes") return at ? island.placeShapes(item.content, at) : island.placeShapes(item.content);
  const picture = { name: item.name, svg: item.svg, width: item.width, height: item.height };
  return at ? island.placePicture(picture, at) : island.placePicture(picture);
}
