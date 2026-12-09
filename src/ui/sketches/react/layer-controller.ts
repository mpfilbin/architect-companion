import { getIndices, type Editor, type TLAssetId, type TLShape, type TLShapeId } from "tldraw";
import { shapeLabel, type ShapeLabel } from "../../../domain/sketch-shape-label";
import {
  BASE_LAYER_ID,
  addLayer,
  defaultLayerName,
  isLayerHidden,
  isStacked,
  layerCounts,
  layerIdOf,
  moveLayer,
  readLayers,
  removeLayer,
  renameLayer,
  stackedOrder,
  toggleLayerHidden,
  withLayers,
  type SketchLayer,
} from "../../../domain/sketch-layers";

const isPageId = (id: string): boolean => id.startsWith("page:");

/**
 * How many times the order may be restored before the editor's changes settle. Each restack can set off tldraw's own
 * side effects, which may move shapes again; past this the order is left as it is rather than looping until tldraw
 * gives up and throws.
 */
const MAX_RESTACKS = 10;

/**
 * Tells tldraw which shapes are hidden: a top-level shape on a hidden layer. What is inside a group or frame goes
 * with it, which tldraw does for 'inherit'. tldraw caches the answer and reads the page record to compute it, so
 * hiding a layer updates every shape on it.
 */
export function layerVisibility(shape: TLShape, editor: Editor): "hidden" | "inherit" {
  if (!isPageId(shape.parentId)) return "inherit";
  const page = editor.getPage(shape.parentId as Parameters<Editor["getPage"]>[0]);
  return page && isLayerHidden(readLayers(page.meta), shape.meta.layerId) ? "hidden" : "inherit";
}

const controllers = new WeakMap<Editor, LayerController>();

/** The one controller of an editor, shared by the panel and by the side effects that keep the order. */
export function controllerFor(editor: Editor): LayerController {
  let controller = controllers.get(editor);
  if (!controller) controllers.set(editor, (controller = new LayerController(editor)));
  return controller;
}

/** A shape as the Layers panel lists it. */
export interface LayerShape extends ShapeLabel {
  id: string;
}

/** How far from the edge of the view a shape the panel reveals is brought, in screen pixels. */
const REVEAL_PADDING = 32;

/** Every change is one undo step (a stopping point, then the whole change in one run). */
export class LayerController {
  private active = BASE_LAYER_ID;
  private readonly listeners = new Set<() => void>();
  /**
   * Labels by shape record. tldraw replaces a record whenever the shape changes, so a label is worked out again only
   * for a shape that changed (or whose picture did), not for every shape on every change, such as each frame of a drag.
   */
  private readonly labels = new WeakMap<TLShape, { asset: unknown; label: ShapeLabel }>();

  constructor(
    private readonly editor: Editor,
    private readonly newId: () => string = () => `layer-${crypto.randomUUID().slice(0, 8)}`,
  ) {}

  /** The page's layers, bottom to top. Reads the page record, so inside useValue it follows changes. */
  layers = (): SketchLayer[] => readLayers(this.editor.getCurrentPage().meta);

  /** The layer new shapes go to. Not saved with the sketch. A layer that is gone reads as the Base layer. */
  activeId = (): string => layerIdOf(this.layers(), this.active);

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  setActive(id: string): void {
    this.active = id;
    this.listeners.forEach((listener) => listener());
  }

  /** The page's top-level shapes, bottom to top. */
  private topLevel(): TLShape[] {
    const pageId = this.editor.getCurrentPageId();
    return this.editor
      .getSortedChildIdsForParent(pageId)
      .map((id) => this.editor.getShape(id))
      .filter((shape): shape is TLShape => shape !== undefined);
  }

  counts = (): Record<string, number> => layerCounts(this.layers(), this.topLevel().map((shape) => shape.meta.layerId));

  /** Each layer's top-level shapes, top first as they draw, named for the panel. What is in a group or frame goes with it. */
  contents = (): Record<string, LayerShape[]> => {
    const layers = this.layers();
    const byLayer: Record<string, LayerShape[]> = Object.fromEntries(layers.map((layer) => [layer.id, []]));
    for (const shape of [...this.topLevel()].reverse()) byLayer[layerIdOf(layers, shape.meta.layerId)].push({ id: shape.id, ...this.label(shape) });
    return byLayer;
  };

  private label(shape: TLShape): ShapeLabel {
    const assetId = (shape.props as { assetId?: unknown } | undefined)?.assetId;
    const asset = typeof assetId === "string" ? this.editor.getAsset(assetId as TLAssetId) : undefined;
    const cached = this.labels.get(shape);
    if (cached && cached.asset === asset) return cached.label;
    let text: string | undefined;
    try {
      text = this.editor.getShapeUtil(shape).getText(shape);
    } catch {
      text = undefined; // a shape tldraw has no util for is still listed, by its kind
    }
    const label = shapeLabel(shape.type, shape.props, text, (asset?.props as { name?: unknown } | undefined)?.name);
    this.labels.set(shape, { asset, label });
    return label;
  }

  /**
   * Selects a shape and, when it is out of view, pans to it without changing the zoom. False when it cannot be
   * selected: it is gone, or on a hidden layer.
   */
  reveal(id: string): boolean {
    const shape = this.editor.getShape(id as TLShapeId);
    if (!shape || this.editor.isShapeHidden(shape)) return false;
    this.editor.select(shape.id);
    this.editor.zoomToSelectionIfOffscreen(REVEAL_PADDING, { animation: { duration: this.editor.options.animationMediumMs } });
    return true;
  }

  /**
   * The layer a shape is drawn with. An arrow bound to shapes is drawn with the highest layer among them: tldraw always
   * keeps a bound arrow just above the higher of the shapes it joins, and putting it anywhere else would only have
   * tldraw move it back, each undoing the other. Whether it is hidden still follows its own layer.
   */
  private drawnLayer(shape: TLShape, layers: SketchLayer[]): unknown {
    if (shape.type !== "arrow") return shape.meta.layerId;
    const rank = new Map(layers.map((layer, index) => [layer.id, index]));
    let highest: string | null = null;
    for (const binding of this.editor.getBindingsFromShape(shape.id, "arrow")) {
      // The bound shape, or the group or frame it is in, among the arrow's own siblings (as tldraw compares them).
      let sibling = this.editor.getShape(binding.toId);
      while (sibling && sibling.parentId !== shape.parentId) sibling = this.editor.getShape(sibling.parentId as TLShapeId);
      if (!sibling) continue;
      const id = layerIdOf(layers, sibling.meta.layerId);
      if (highest === null || (rank.get(id) ?? 0) > (rank.get(highest) ?? 0)) highest = id;
    }
    return highest ?? shape.meta.layerId;
  }

  private write(layers: SketchLayer[]): void {
    const page = this.editor.getCurrentPage();
    this.editor.updatePage({ id: page.id, meta: withLayers(page.meta, layers) as typeof page.meta });
  }

  /** Adds a layer above the active one and makes it active. Returns its id. */
  add(): string {
    const layers = this.layers();
    const layer = { id: this.newId(), name: defaultLayerName(layers), hidden: false };
    this.editor.markHistoryStoppingPoint("add layer");
    this.editor.run(() => this.write(addLayer(layers, this.activeId(), layer)));
    this.setActive(layer.id);
    return layer.id;
  }

  /** False when the name is blank, which is refused. */
  rename(id: string, name: string): boolean {
    const layers = this.layers();
    const next = renameLayer(layers, id, name);
    if (next === layers) return false;
    this.editor.markHistoryStoppingPoint("rename layer");
    this.editor.run(() => this.write(next));
    return true;
  }

  toggleHidden(id: string): void {
    this.editor.markHistoryStoppingPoint("show or hide layer");
    this.editor.run(() => this.write(toggleLayerHidden(this.layers(), id)));
  }

  move(id: string, by: 1 | -1): void {
    const layers = this.layers();
    const next = moveLayer(layers, id, by);
    if (next === layers) return;
    this.editor.markHistoryStoppingPoint("move layer");
    this.editor.run(() => this.write(next));
  }

  /** Removes a layer and its shapes, locked or not, in one undo step. Returns how many shapes went. The Base layer stays. */
  remove(id: string): number {
    const layers = this.layers();
    const next = removeLayer(layers, id);
    if (next === layers) return 0;
    const doomed = this.topLevel().filter((shape) => layerIdOf(layers, shape.meta.layerId) === id).map((shape) => shape.id);
    this.editor.markHistoryStoppingPoint("delete layer");
    this.editor.run(
      () => {
        if (doomed.length) this.editor.deleteShapes(doomed);
        this.write(next);
      },
      { ignoreShapeLock: true },
    );
    if (this.active === id) this.setActive(BASE_LAYER_ID);
    return doomed.length;
  }

  /** The selected shapes that can change layer: top-level ones (what is in a group or frame goes with it), not locked. */
  private selectedTopLevel(): TLShape[] {
    return this.editor.getSelectedShapes().filter((shape) => isPageId(shape.parentId) && !shape.isLocked);
  }

  /** The layers the selected top-level shapes are on, bottom to top; empty when there are none. */
  selectionLayers = (): string[] => {
    const layers = this.layers();
    const on = new Set(this.selectedTopLevel().map((shape) => layerIdOf(layers, shape.meta.layerId)));
    return layers.filter((layer) => on.has(layer.id)).map((layer) => layer.id);
  };

  /** Puts the selected top-level shapes on a layer. Returns how many moved. */
  moveSelectionTo(id: string): number {
    if (!this.layers().some((layer) => layer.id === id)) return 0;
    const shapes = this.selectedTopLevel();
    if (shapes.length === 0) return 0;
    this.editor.markHistoryStoppingPoint("move to layer");
    this.editor.run(() => this.editor.updateShapes(shapes.map((shape) => ({ id: shape.id, type: shape.type, meta: { ...shape.meta, layerId: id } }))));
    return shapes.length;
  }

  /** Re-indexes the top-level shapes so higher layers draw above lower ones, keeping the order within each layer. */
  restack(): void {
    const shapes = this.topLevel();
    const layers = this.layers();
    const items = shapes.map((shape) => ({ id: shape.id, layerId: this.drawnLayer(shape, layers) }));
    if (isStacked(items, layers)) return;
    const order = stackedOrder(items, layers) as TLShapeId[];
    const indices = getIndices(order.length);
    const byId = new Map(shapes.map((shape) => [shape.id, shape]));
    const changes = order.flatMap((id, position) => {
      const shape = byId.get(id)!;
      return shape.index === indices[position] ? [] : [{ id, type: shape.type, index: indices[position] }];
    });
    this.editor.run(() => this.editor.updateShapes(changes), { history: "ignore" });
  }

  /**
   * New shapes take the active layer unless they already name one (a duplicate, a paste, or an undo that brings
   * back what a deleted layer held: those shapes return before the layer does, so the name cannot be checked
   * against the list here; one the sketch does not have reads as the Base layer). The order is restored after any operation that added a shape, moved one to another layer or index, or
   * changed the layers. Only the user's own changes count: loading a file is left exactly as it is.
   */
  install(): () => void {
    const { sideEffects } = this.editor;
    let dirty = false;
    let restacking = false;
    // Restacks since the editor last settled: counted within one burst of changes, back to 0 after it.
    let rounds = 0;
    const stops = [
      sideEffects.registerBeforeCreateHandler("shape", (shape, source) => {
        if (source !== "user" || !isPageId(shape.parentId)) return shape;
        if (typeof shape.meta.layerId === "string" && shape.meta.layerId !== "") return shape;
        return { ...shape, meta: { ...shape.meta, layerId: this.activeId() } };
      }),
      sideEffects.registerAfterCreateHandler("shape", (_shape, source) => {
        if (source === "user") dirty = true;
      }),
      sideEffects.registerAfterChangeHandler("shape", (before, after, source) => {
        if (source !== "user") return;
        if (before.index !== after.index || before.parentId !== after.parentId || before.meta.layerId !== after.meta.layerId) dirty = true;
      }),
      sideEffects.registerAfterChangeHandler("page", (before, after, source) => {
        if (source === "user" && before.meta !== after.meta) dirty = true;
      }),
      sideEffects.registerOperationCompleteHandler(() => {
        if (!dirty || restacking) return;
        if (rounds >= MAX_RESTACKS) {
          dirty = false;
          return;
        }
        if (rounds++ === 0) queueMicrotask(() => (rounds = 0));
        restacking = true;
        try {
          this.restack();
        } finally {
          restacking = false;
          dirty = false;
        }
      }),
    ];
    return () => stops.forEach((stop) => stop());
  }
}
