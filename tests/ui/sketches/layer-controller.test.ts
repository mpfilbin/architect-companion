import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("tldraw", () => ({ getIndices: (n: number) => Array.from({ length: n }, (_, i) => `a${i + 1}`) }));

import { BASE_LAYER_ID } from "../../../src/domain/sketch-layers";
import { LayerController, controllerFor, layerVisibility } from "../../../src/ui/sketches/react/layer-controller";

type Source = "user" | "remote";
interface FakeShape {
  id: string;
  type: string;
  parentId: string;
  index: string;
  meta: Record<string, unknown>;
}

/** Enough of tldraw's editor to run the layer rules: a page, its shapes, a selection, and the side effects. */
class FakeEditor {
  page = { id: "page:p", meta: {} as Record<string, unknown> };
  shapes: FakeShape[] = [];
  selected: string[] = [];
  marks: string[] = [];
  runs: unknown[] = [];
  deleted: string[][] = [];
  handlers = {
    beforeCreate: null as null | ((shape: FakeShape, source: Source) => FakeShape),
    afterCreate: null as null | ((shape: FakeShape, source: Source) => void),
    afterChangeShape: null as null | ((before: FakeShape, after: FakeShape, source: Source) => void),
    afterChangePage: null as null | ((before: unknown, after: unknown, source: Source) => void),
    complete: null as null | (() => void),
  };
  stopped = 0;
  sideEffects = {
    registerBeforeCreateHandler: (_type: string, handler: FakeEditor["handlers"]["beforeCreate"]) => ((this.handlers.beforeCreate = handler), () => void this.stopped++),
    registerAfterCreateHandler: (_type: string, handler: FakeEditor["handlers"]["afterCreate"]) => ((this.handlers.afterCreate = handler), () => void this.stopped++),
    registerAfterChangeHandler: (type: string, handler: never) => {
      if (type === "shape") this.handlers.afterChangeShape = handler;
      else this.handlers.afterChangePage = handler;
      return () => void this.stopped++;
    },
    registerOperationCompleteHandler: (handler: () => void) => ((this.handlers.complete = handler), () => void this.stopped++),
  };

  add(id: string, layerId?: string, parentId = "page:p"): FakeShape {
    const shape = { id, type: "geo", parentId, index: `a${this.shapes.length + 1}`, meta: layerId === undefined ? {} : { layerId } };
    this.shapes.push(shape);
    return shape;
  }
  getCurrentPage = () => this.page;
  getCurrentPageId = () => this.page.id;
  // Like tldraw's, it answers for any record id, so the caller has to check it is a page.
  getPage = (id: string) => (id === this.page.id ? this.page : (this.shapes.find((s) => s.id === id) as unknown));
  getShape = (id: string) => this.shapes.find((s) => s.id === id);
  getSortedChildIdsForParent = (parent: string) => this.shapes.filter((s) => s.parentId === parent).sort((a, b) => (a.index < b.index ? -1 : 1)).map((s) => s.id);
  getSelectedShapes = () => this.shapes.filter((s) => this.selected.includes(s.id));
  markHistoryStoppingPoint = (name: string) => void this.marks.push(name);
  run = (fn: () => void, options?: unknown) => {
    this.runs.push(options);
    fn();
  };
  updatePage = (partial: { meta: Record<string, unknown> }) => {
    const before = { ...this.page };
    this.page.meta = partial.meta;
    this.handlers.afterChangePage?.(before, this.page, "user");
  };
  updateShapes = (partials: Partial<FakeShape>[]) => {
    for (const partial of partials) {
      const shape = this.shapes.find((s) => s.id === partial.id)!;
      const before = { ...shape, meta: { ...shape.meta } };
      Object.assign(shape, partial);
      this.handlers.afterChangeShape?.(before, shape, "user");
    }
  };
  deleteShapes = (ids: string[]) => {
    this.deleted.push(ids);
    this.shapes = this.shapes.filter((s) => !ids.includes(s.id));
  };
}

let editor: FakeEditor;
let controller: LayerController;
let counter = 0;
const make = () => {
  editor = new FakeEditor();
  controller = new LayerController(editor as never, () => `new-${++counter}`);
};
const ids = () => controller.layers().map((l) => l.id);
const order = () => editor.getSortedChildIdsForParent("page:p");

beforeEach(() => {
  counter = 0;
  make();
});

describe("LayerController: the layers", () => {
  it("starts with the Base layer, active, and nothing written to the page", () => {
    expect(controller.layers()).toEqual([{ id: BASE_LAYER_ID, name: "Base layer", hidden: false }]);
    expect(controller.activeId()).toBe(BASE_LAYER_ID);
    expect(editor.page.meta).toEqual({});
  });

  it("adds a layer above the active one, names it, makes it active, and writes the Base layer too", () => {
    const first = controller.add();
    expect(first).toBe("new-1");
    expect(controller.layers().map((l) => l.name)).toEqual(["Base layer", "Layer 2"]);
    expect(controller.activeId()).toBe("new-1");
    expect(editor.marks).toEqual(["add layer"]);
    expect((editor.page.meta.layers as unknown[]).length).toBe(2);
    controller.setActive(BASE_LAYER_ID);
    controller.add();
    expect(ids()).toEqual(["base", "new-2", "new-1"]);
    expect(controller.layers()[1].name).toBe("Layer 3");
  });

  it("tells listeners when the active layer changes, until they stop listening", () => {
    const listener = vi.fn();
    const stop = controller.subscribe(listener);
    controller.setActive("x");
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    controller.setActive(BASE_LAYER_ID);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("reads an active layer that is gone as the Base layer", () => {
    controller.setActive("gone");
    expect(controller.activeId()).toBe(BASE_LAYER_ID);
  });

  it("renames, refusing a blank name without a history step, and keeps other page meta", () => {
    editor.page.meta = { other: 1 };
    const id = controller.add();
    editor.marks.length = 0;
    expect(controller.rename(id, "  Walls ")).toBe(true);
    expect(controller.layers()[1].name).toBe("Walls");
    expect(controller.rename(id, "  ")).toBe(false);
    expect(controller.layers()[1].name).toBe("Walls");
    expect(editor.marks).toEqual(["rename layer"]);
    expect(editor.page.meta.other).toBe(1);
  });

  it("shows, hides and moves layers, one history step each, and does nothing at the ends", () => {
    const id = controller.add();
    editor.marks.length = 0;
    controller.toggleHidden(id);
    expect(controller.layers()[1].hidden).toBe(true);
    controller.move(id, 1);
    expect(editor.marks).toEqual(["show or hide layer"]);
    controller.move(id, -1);
    expect(ids()).toEqual(["new-1", "base"]);
    expect(editor.marks).toEqual(["show or hide layer", "move layer"]);
    controller.move(id, -1);
    expect(editor.marks).toHaveLength(2);
  });

  it("is one controller for each editor", () => {
    expect(controllerFor(editor as never)).toBe(controllerFor(editor as never));
    expect(controllerFor(new FakeEditor() as never)).not.toBe(controllerFor(editor as never));
  });
});

describe("LayerController: shapes", () => {
  it("counts shapes on each layer, leaving out what is inside a group", () => {
    const id = controller.add();
    editor.add("s1", id);
    editor.add("s2");
    editor.add("s3", "gone");
    editor.add("inner", id, "shape:group");
    expect(controller.counts()).toEqual({ base: 2, [id]: 1 });
  });

  it("removes a layer and its shapes in one step, ignoring locks, and falls back to the Base layer", () => {
    const id = controller.add();
    editor.add("s1", id);
    editor.add("s2", id);
    editor.add("s3");
    editor.marks.length = 0;
    expect(controller.remove(id)).toBe(2);
    expect(editor.deleted).toEqual([["s1", "s2"]]);
    expect(ids()).toEqual(["base"]);
    expect(editor.marks).toEqual(["delete layer"]);
    expect(editor.runs.at(-1)).toEqual({ ignoreShapeLock: true });
    expect(controller.activeId()).toBe(BASE_LAYER_ID);
  });

  it("removes an empty layer without deleting anything, and keeps the active layer when another goes", () => {
    const keep = controller.add();
    controller.setActive(BASE_LAYER_ID);
    const empty = controller.add();
    controller.setActive(keep);
    expect(controller.remove(empty)).toBe(0);
    expect(editor.deleted).toEqual([]);
    expect(ids()).toEqual(["base", keep]);
    expect(controller.activeId()).toBe(keep);
  });

  it("never removes the Base layer or its shapes, nor an unknown layer", () => {
    editor.add("s1");
    editor.marks.length = 0;
    expect(controller.remove(BASE_LAYER_ID)).toBe(0);
    expect(controller.remove("gone")).toBe(0);
    expect(editor.shapes).toHaveLength(1);
    expect(editor.marks).toEqual([]);
  });

  it("moves the selected top-level shapes to a layer, keeping their other meta", () => {
    const id = controller.add();
    editor.add("s1").meta.colour = "red";
    editor.add("s2");
    editor.add("inner", undefined, "shape:group");
    editor.selected = ["s1", "inner"];
    editor.marks.length = 0;
    expect(controller.moveSelectionTo(id)).toBe(1);
    expect(editor.shapes.map((s) => s.meta.layerId)).toEqual([id, undefined, undefined]);
    expect(editor.shapes[0].meta.colour).toBe("red");
    expect(editor.marks).toEqual(["move to layer"]);
  });

  it("moves nothing when nothing is selected, only nested shapes are, or the layer is unknown", () => {
    const id = controller.add();
    editor.add("s1");
    editor.add("inner", undefined, "shape:group");
    editor.marks.length = 0;
    expect(controller.moveSelectionTo(id)).toBe(0);
    editor.selected = ["inner"];
    expect(controller.moveSelectionTo(id)).toBe(0);
    editor.selected = ["s1"];
    expect(controller.moveSelectionTo("gone")).toBe(0);
    expect(editor.marks).toEqual([]);
  });

  it("leaves locked shapes where they are, as tldraw would", () => {
    const id = controller.add();
    editor.add("free");
    (editor.add("locked") as FakeShape & { isLocked?: boolean }).isLocked = true;
    editor.selected = ["free", "locked"];
    expect(controller.moveSelectionTo(id)).toBe(1);
    expect(editor.shapes.map((s) => s.meta.layerId)).toEqual([id, undefined]);
    editor.selected = ["locked"];
    expect(controller.moveSelectionTo(id)).toBe(0);
  });

  it("says which layers the selected top-level shapes are on, bottom to top, and none for a gone layer", () => {
    const up = controller.add();
    editor.add("low");
    editor.add("high", up);
    editor.add("lost", "gone");
    editor.add("inner", up, "shape:group");
    expect(controller.selectionLayers()).toEqual([]);
    editor.selected = ["high", "low"];
    expect(controller.selectionLayers()).toEqual([BASE_LAYER_ID, up]);
    editor.selected = ["lost"];
    expect(controller.selectionLayers()).toEqual([BASE_LAYER_ID]);
    editor.selected = ["inner"];
    expect(controller.selectionLayers()).toEqual([]);
  });
});

describe("LayerController: order", () => {
  it("re-indexes the shapes so higher layers draw above, keeping the order within a layer, without a history step", () => {
    const up = controller.add();
    editor.add("top1", up);
    editor.add("low1");
    editor.add("top2", up);
    editor.add("low2");
    controller.restack();
    expect(order()).toEqual(["low1", "low2", "top1", "top2"]);
    expect(editor.runs.at(-1)).toEqual({ history: "ignore" });
  });

  it("changes nothing when the order is already right", () => {
    const up = controller.add();
    editor.add("low");
    editor.add("top", up);
    const before = editor.shapes.map((s) => s.index);
    const runs = editor.runs.length;
    controller.restack();
    expect(editor.shapes.map((s) => s.index)).toEqual(before);
    expect(editor.runs).toHaveLength(runs);
  });

  it("follows a layer that moves", () => {
    const up = controller.add();
    editor.add("low");
    editor.add("top", up);
    controller.restack();
    controller.move(up, -1);
    controller.restack();
    expect(order()).toEqual(["top", "low"]);
  });
});

describe("LayerController: side effects", () => {
  beforeEach(() => void controller.install());

  it("puts a new top-level shape on the active layer", () => {
    const id = controller.add();
    const shape = editor.handlers.beforeCreate!({ id: "s", type: "geo", parentId: "page:p", index: "a1", meta: { colour: "red" } }, "user");
    expect(shape.meta).toEqual({ colour: "red", layerId: id });
  });

  it("keeps a layer the shape already names, even one the sketch lacks, which is how undo brings back a deleted layer's shapes", () => {
    const id = controller.add();
    controller.setActive(BASE_LAYER_ID);
    const named = { id: "s", type: "geo", parentId: "page:p", index: "a1", meta: { layerId: id } };
    expect(editor.handlers.beforeCreate!(named, "user")).toBe(named);
    const absent = { ...named, meta: { layerId: "not-yet-restored" } };
    expect(editor.handlers.beforeCreate!(absent, "user")).toBe(absent);
  });

  it("gives a shape with no layer, or a blank or non-text one, the active layer", () => {
    const id = controller.add();
    for (const layerId of [undefined, "", 4, null]) {
      const shape = editor.handlers.beforeCreate!({ id: "s", type: "geo", parentId: "page:p", index: "a1", meta: layerId === undefined ? {} : { layerId } }, "user");
      expect(shape.meta.layerId, String(layerId)).toBe(id);
    }
  });

  it("leaves shapes inside a group, and everything loaded from a file, as they are", () => {
    controller.add();
    const nested = { id: "s", type: "geo", parentId: "shape:g", index: "a1", meta: {} };
    expect(editor.handlers.beforeCreate!(nested, "user")).toBe(nested);
    const loaded = { id: "s", type: "geo", parentId: "page:p", index: "a1", meta: {} };
    expect(editor.handlers.beforeCreate!(loaded, "remote")).toBe(loaded);
  });

  it("restores the order once, after the operation that broke it", () => {
    const up = controller.add();
    editor.add("low");
    editor.add("top", up);
    controller.restack();
    const created = editor.add("newLow", BASE_LAYER_ID);
    editor.handlers.afterCreate!(created, "user");
    const restack = vi.spyOn(controller, "restack");
    editor.handlers.complete!();
    expect(restack).toHaveBeenCalledTimes(1);
    expect(order()).toEqual(["low", "newLow", "top"]);
    editor.handlers.complete!();
    expect(restack).toHaveBeenCalledTimes(1);
  });

  it("restores the order after a shape changes layer or index, after a layer moves, and not after other changes", () => {
    const up = controller.add();
    const low = editor.add("low");
    editor.add("top", up);
    controller.restack();
    const restack = vi.spyOn(controller, "restack");

    editor.updateShapes([{ id: "low", meta: { layerId: up } }]);
    editor.handlers.complete!();
    expect(restack).toHaveBeenCalledTimes(1);

    editor.updateShapes([{ id: "low", index: "a9" }]);
    editor.handlers.complete!();
    expect(restack).toHaveBeenCalledTimes(2);

    controller.move(up, -1);
    editor.handlers.complete!();
    expect(restack).toHaveBeenCalledTimes(3);

    editor.handlers.afterChangeShape!(low, { ...low, meta: { ...low.meta, colour: "red" } }, "user");
    editor.handlers.complete!();
    expect(restack).toHaveBeenCalledTimes(3);
  });

  it("ignores changes that do not come from the user, so opening a file rewrites nothing", () => {
    const created = editor.add("s");
    editor.handlers.afterCreate!(created, "remote");
    editor.handlers.afterChangeShape!(created, { ...created, index: "a5" }, "remote");
    editor.handlers.afterChangePage!({ meta: {} }, { meta: { layers: [] } }, "remote");
    const restack = vi.spyOn(controller, "restack");
    editor.handlers.complete!();
    expect(restack).not.toHaveBeenCalled();
  });

  it("gives up restoring the order when the editor keeps undoing it, rather than loop, and tries again later", async () => {
    const up = controller.add();
    editor.add("top", up);
    editor.add("low");
    const restack = vi.spyOn(controller, "restack");
    // Something else (as tldraw does with a bound arrow) changes a shape again after every restack.
    for (let i = 0; i < 30; i++) {
      editor.handlers.afterChangeShape!(editor.shapes[0], { ...editor.shapes[0], index: `z${i}` }, "user");
      editor.handlers.complete!();
    }
    expect(restack).toHaveBeenCalledTimes(10);
    await Promise.resolve();
    editor.handlers.afterChangeShape!(editor.shapes[0], { ...editor.shapes[0], index: "z" }, "user");
    editor.handlers.complete!();
    expect(restack).toHaveBeenCalledTimes(11);
  });

  it("does not restack again for its own changes, and stops when torn down", () => {
    const up = controller.add();
    editor.add("top", up);
    const created = editor.add("low");
    editor.handlers.afterCreate!(created, "user");
    editor.handlers.complete!();
    expect(order()).toEqual(["low", "top"]);
    const restack = vi.spyOn(controller, "restack");
    editor.handlers.complete!();
    expect(restack).not.toHaveBeenCalled();

    const stop = new LayerController(editor as never).install();
    stop();
    expect(editor.stopped).toBe(5);
  });
});

describe("layerVisibility", () => {
  it("hides a top-level shape on a hidden layer, and nothing else", () => {
    const id = controller.add();
    editor.add("s1", id);
    editor.add("s2");
    editor.add("inner", id, "s1");
    const of = (shapeId: string) => layerVisibility(editor.getShape(shapeId) as never, editor as never);
    expect([of("s1"), of("s2"), of("inner")]).toEqual(["inherit", "inherit", "inherit"]);
    controller.toggleHidden(id);
    expect([of("s1"), of("s2"), of("inner")]).toEqual(["hidden", "inherit", "inherit"]);
    editor.add("s4", "gone");
    expect(of("s4")).toBe("inherit");
    controller.toggleHidden(BASE_LAYER_ID);
    expect([of("s2"), of("s4")]).toEqual(["hidden", "hidden"]);
  });
});
