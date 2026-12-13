/**
 * Layers in a sketch. tldraw has none, so a layer is a name that top-level shapes carry (`shape.meta.layerId`),
 * kept in an ordered list on the page record (`page.meta.layers`, bottom to top). These rules are plain data: the
 * editor glue in infrastructure/tldraw/layer-controller.ts applies them.
 */

/** The layer every sketch has. A shape with no layer, or one that names a layer that is gone, is on it. */
export const BASE_LAYER_ID = "base";
export const BASE_LAYER_NAME = "Base layer";

export interface SketchLayer {
  id: string;
  name: string;
  hidden: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The layers a page's `meta` describes, bottom to top. Entries that are not layers, and repeated ids, are left
 * out; the Base layer is added at the bottom when missing, so a sketch from before layers has exactly one.
 */
export function readLayers(meta: unknown): SketchLayer[] {
  const raw = isRecord(meta) && Array.isArray(meta.layers) ? meta.layers : [];
  const seen = new Set<string>();
  const layers: SketchLayer[] = [];
  for (const entry of raw) {
    if (!isRecord(entry) || typeof entry.id !== "string" || entry.id === "" || seen.has(entry.id)) continue;
    seen.add(entry.id);
    const fallback = entry.id === BASE_LAYER_ID ? BASE_LAYER_NAME : "Layer";
    layers.push({ id: entry.id, name: typeof entry.name === "string" && entry.name.trim() ? entry.name : fallback, hidden: entry.hidden === true });
  }
  if (!seen.has(BASE_LAYER_ID)) layers.unshift({ id: BASE_LAYER_ID, name: BASE_LAYER_NAME, hidden: false });
  return layers;
}

/** `meta` with its layers replaced, keeping everything else in it. */
export function withLayers(meta: unknown, layers: SketchLayer[]): Record<string, unknown> {
  return { ...(isRecord(meta) ? meta : {}), layers: layers.map((layer) => ({ id: layer.id, name: layer.name, hidden: layer.hidden })) };
}

/** The layer a shape is on: the one it names, or the Base layer when that is missing or gone. */
export function layerIdOf(layers: SketchLayer[], layerId: unknown): string {
  return typeof layerId === "string" && layers.some((layer) => layer.id === layerId) ? layerId : BASE_LAYER_ID;
}

export function isLayerHidden(layers: SketchLayer[], layerId: unknown): boolean {
  const id = layerIdOf(layers, layerId);
  return layers.find((layer) => layer.id === id)?.hidden === true;
}

/** "Layer 2", "Layer 3" and so on: the next number that no layer's name already uses. */
export function defaultLayerName(layers: SketchLayer[]): string {
  const names = new Set(layers.map((layer) => layer.name));
  let number = layers.length + 1;
  while (names.has(`Layer ${number}`)) number += 1;
  return `Layer ${number}`;
}

/** A new layer just above `aboveId` (or on top when that is not a layer). */
export function addLayer(layers: SketchLayer[], aboveId: string, layer: SketchLayer): SketchLayer[] {
  const at = layers.findIndex((existing) => existing.id === aboveId);
  const index = at === -1 ? layers.length : at + 1;
  return [...layers.slice(0, index), layer, ...layers.slice(index)];
}

/** The same list when the name is blank (it is refused) or the layer is unknown. Names are trimmed and may repeat. */
export function renameLayer(layers: SketchLayer[], id: string, name: string): SketchLayer[] {
  const trimmed = name.trim();
  if (!trimmed || !layers.some((layer) => layer.id === id)) return layers;
  return layers.map((layer) => (layer.id === id ? { ...layer, name: trimmed } : layer));
}

export function toggleLayerHidden(layers: SketchLayer[], id: string): SketchLayer[] {
  return layers.map((layer) => (layer.id === id ? { ...layer, hidden: !layer.hidden } : layer));
}

/** The same list for the Base layer, which cannot be removed, and for a layer that does not exist. */
export function removeLayer(layers: SketchLayer[], id: string): SketchLayer[] {
  if (id === BASE_LAYER_ID || !layers.some((layer) => layer.id === id)) return layers;
  return layers.filter((layer) => layer.id !== id);
}

/** One place up (+1, drawn later) or down (-1) in the list; the same list at either end. */
export function moveLayer(layers: SketchLayer[], id: string, by: 1 | -1): SketchLayer[] {
  const from = layers.findIndex((layer) => layer.id === id);
  const to = from + by;
  if (from === -1 || to < 0 || to >= layers.length) return layers;
  const next = [...layers];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** How many of the given shapes (by the layer each names) are on each layer. */
export function layerCounts(layers: SketchLayer[], shapeLayerIds: unknown[]): Record<string, number> {
  const counts = Object.fromEntries(layers.map((layer) => [layer.id, 0]));
  for (const layerId of shapeLayerIds) counts[layerIdOf(layers, layerId)] += 1;
  return counts;
}

export interface Stacked {
  id: string;
  layerId: unknown;
}

/**
 * The shapes, bottom to top, in the order the layers require: by layer from the bottom, and in the order they were
 * given within each layer.
 */
export function stackedOrder(shapes: Stacked[], layers: SketchLayer[]): string[] {
  const rank = new Map(layers.map((layer, index) => [layer.id, index]));
  return shapes
    .map((shape, position) => ({ id: shape.id, rank: rank.get(layerIdOf(layers, shape.layerId)) ?? 0, position }))
    .sort((a, b) => a.rank - b.rank || a.position - b.position)
    .map((entry) => entry.id);
}

/** Whether the shapes, given bottom to top, already follow the layers' order. */
export function isStacked(shapes: Stacked[], layers: SketchLayer[]): boolean {
  const order = stackedOrder(shapes, layers);
  return order.every((id, index) => id === shapes[index].id);
}
