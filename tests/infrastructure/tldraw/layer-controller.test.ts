import { describe, expect, it, vi } from "vitest";

vi.mock("tldraw", () => ({ getIndices: (n: number) => Array.from({ length: n }, (_, i) => `a${i + 1}`) }));

import { BASE_LAYER_ID } from "../../../src/domain/sketch-layers";
import { LayerController, controllerFor, layerVisibility } from "../../../src/infrastructure/tldraw/layer-controller";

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

/** A fresh editor and controller, with ids counted from 1. */
function setup() {
  let counter = 0;
  const editor = new FakeEditor();
  const controller = new LayerController(editor as never, () => `new-${++counter}`);
  return {
    editor,
    controller,
    ids: () => controller.layers().map((l) => l.id),
    order: () => editor.getSortedChildIdsForParent("page:p"),
  };
}

describe("The layer controller's layers", () => {
  describe("when new", () => {
    it("has only the Base layer", () => {
      expect(setup().controller.layers()).toEqual([{ id: BASE_LAYER_ID, name: "Base layer", hidden: false }]);
    });

    it("has it active", () => {
      expect(setup().controller.activeId()).toBe(BASE_LAYER_ID);
    });

    it("writes nothing to the page", () => {
      expect(setup().editor.page.meta).toEqual({});
    });
  });

  describe("when a layer is added", () => {
    const added = () => {
      const world = setup();
      return { ...world, id: world.controller.add() };
    };

    it("returns its id", () => {
      expect(added().id).toBe("new-1");
    });

    it("names it after its place", () => {
      expect(added().controller.layers().map((l) => l.name)).toEqual(["Base layer", "Layer 2"]);
    });

    it("makes it active", () => {
      expect(added().controller.activeId()).toBe("new-1");
    });

    it("takes one history step", () => {
      expect(added().editor.marks).toEqual(["add layer"]);
    });

    it("writes the Base layer to the page too", () => {
      expect((added().editor.page.meta.layers as unknown[]).length).toBe(2);
    });

    describe("while another layer is active", () => {
      const second = () => {
        const world = added();
        world.controller.setActive(BASE_LAYER_ID);
        world.controller.add();
        return world;
      };

      it("goes above the active one", () => {
        expect(second().ids()).toEqual(["base", "new-2", "new-1"]);
      });

      it("is named after its place", () => {
        expect(second().controller.layers()[1].name).toBe("Layer 3");
      });
    });
  });

  describe("when the active layer changes", () => {
    it("tells the listeners", () => {
      const { controller } = setup();
      const listener = vi.fn();
      controller.subscribe(listener);
      controller.setActive("x");
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("stops telling one that stopped listening", () => {
      const { controller } = setup();
      const listener = vi.fn();
      const stop = controller.subscribe(listener);
      controller.setActive("x");
      stop();
      controller.setActive(BASE_LAYER_ID);
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the active layer is gone", () => {
    it("reads as the Base layer", () => {
      const { controller } = setup();
      controller.setActive("gone");
      expect(controller.activeId()).toBe(BASE_LAYER_ID);
    });
  });

  describe("when a layer is renamed", () => {
    const named = () => {
      const world = setup();
      world.editor.page.meta = { other: 1 };
      const id = world.controller.add();
      world.editor.marks.length = 0;
      return { ...world, id };
    };

    it("trims the name", () => {
      const { controller, id } = named();
      controller.rename(id, "  Walls ");
      expect(controller.layers()[1].name).toBe("Walls");
    });

    it("says it worked", () => {
      const { controller, id } = named();
      expect(controller.rename(id, "  Walls ")).toBe(true);
    });

    it("takes one history step", () => {
      const { controller, editor, id } = named();
      controller.rename(id, "  Walls ");
      expect(editor.marks).toEqual(["rename layer"]);
    });

    it("keeps the page's other meta", () => {
      const { controller, editor, id } = named();
      controller.rename(id, "  Walls ");
      expect(editor.page.meta.other).toBe(1);
    });

    describe("to a blank name", () => {
      it("refuses", () => {
        const { controller, id } = named();
        expect(controller.rename(id, "  ")).toBe(false);
      });

      it("keeps the old name", () => {
        const { controller, id } = named();
        controller.rename(id, "Walls");
        controller.rename(id, "  ");
        expect(controller.layers()[1].name).toBe("Walls");
      });

      it("takes no history step", () => {
        const { controller, editor, id } = named();
        controller.rename(id, "  ");
        expect(editor.marks).toEqual([]);
      });
    });
  });

  describe("when a layer is hidden or moved", () => {
    const layered = () => {
      const world = setup();
      const id = world.controller.add();
      world.editor.marks.length = 0;
      return { ...world, id };
    };

    it("toggles hidden", () => {
      const { controller, id } = layered();
      controller.toggleHidden(id);
      expect(controller.layers()[1].hidden).toBe(true);
    });

    it("takes a history step for showing or hiding", () => {
      const { controller, editor, id } = layered();
      controller.toggleHidden(id);
      expect(editor.marks).toEqual(["show or hide layer"]);
    });

    it("moves down", () => {
      const { controller, ids, id } = layered();
      controller.move(id, -1);
      expect(ids()).toEqual(["new-1", "base"]);
    });

    it("takes a history step for moving", () => {
      const { controller, editor, id } = layered();
      controller.move(id, -1);
      expect(editor.marks).toEqual(["move layer"]);
    });

    it("does nothing past the top", () => {
      const { controller, editor, id } = layered();
      controller.move(id, 1);
      expect(editor.marks).toEqual([]);
    });

    it("does nothing past the bottom", () => {
      const { controller, editor, id } = layered();
      controller.move(id, -1);
      controller.move(id, -1);
      expect(editor.marks).toHaveLength(1);
    });
  });

  describe("for each editor", () => {
    it("is one controller", () => {
      const { editor } = setup();
      expect(controllerFor(editor as never)).toBe(controllerFor(editor as never));
    });

    it("is a different one for another editor", () => {
      const { editor } = setup();
      expect(controllerFor(new FakeEditor() as never)).not.toBe(controllerFor(editor as never));
    });
  });
});

describe("The layer controller's shapes", () => {
  describe("when counting", () => {
    it("counts the shapes on each layer, leaving out what is inside a group", () => {
      const { controller, editor } = setup();
      const id = controller.add();
      editor.add("s1", id);
      editor.add("s2");
      editor.add("s3", "gone");
      editor.add("inner", id, "shape:group");
      expect(controller.counts()).toEqual({ base: 2, [id]: 1 });
    });
  });

  describe("when a layer with shapes is removed", () => {
    const removed = () => {
      const world = setup();
      const id = world.controller.add();
      world.editor.add("s1", id);
      world.editor.add("s2", id);
      world.editor.add("s3");
      world.editor.marks.length = 0;
      return { ...world, id, count: world.controller.remove(id) };
    };

    it("counts what it deleted", () => {
      expect(removed().count).toBe(2);
    });

    it("deletes the layer's shapes in one go", () => {
      expect(removed().editor.deleted).toEqual([["s1", "s2"]]);
    });

    it("removes the layer", () => {
      expect(removed().ids()).toEqual(["base"]);
    });

    it("takes one history step", () => {
      expect(removed().editor.marks).toEqual(["delete layer"]);
    });

    it("ignores locks", () => {
      expect(removed().editor.runs.at(-1)).toEqual({ ignoreShapeLock: true });
    });

    it("falls back to the Base layer", () => {
      expect(removed().controller.activeId()).toBe(BASE_LAYER_ID);
    });
  });

  describe("when an empty layer is removed while another is active", () => {
    const removed = () => {
      const world = setup();
      const keep = world.controller.add();
      world.controller.setActive(BASE_LAYER_ID);
      const empty = world.controller.add();
      world.controller.setActive(keep);
      return { ...world, keep, count: world.controller.remove(empty) };
    };

    it("deletes nothing", () => {
      expect(removed().count).toBe(0);
    });

    it("deletes no shapes", () => {
      expect(removed().editor.deleted).toEqual([]);
    });

    it("keeps the other layer", () => {
      const { ids, keep } = removed();
      expect(ids()).toEqual(["base", keep]);
    });

    it("keeps the active layer", () => {
      const { controller, keep } = removed();
      expect(controller.activeId()).toBe(keep);
    });
  });

  describe("when the Base layer or an unknown layer is removed", () => {
    const attempted = () => {
      const world = setup();
      world.editor.add("s1");
      world.editor.marks.length = 0;
      return world;
    };

    it("never removes the Base layer", () => {
      expect(attempted().controller.remove(BASE_LAYER_ID)).toBe(0);
    });

    it("never removes an unknown layer", () => {
      expect(attempted().controller.remove("gone")).toBe(0);
    });

    it("keeps the shapes", () => {
      const { controller, editor } = attempted();
      controller.remove(BASE_LAYER_ID);
      expect(editor.shapes).toHaveLength(1);
    });

    it("takes no history step", () => {
      const { controller, editor } = attempted();
      controller.remove(BASE_LAYER_ID);
      controller.remove("gone");
      expect(editor.marks).toEqual([]);
    });
  });

  describe("when the selection moves to a layer", () => {
    const moved = () => {
      const world = setup();
      const id = world.controller.add();
      world.editor.add("s1").meta.colour = "red";
      world.editor.add("s2");
      world.editor.add("inner", undefined, "shape:group");
      world.editor.selected = ["s1", "inner"];
      world.editor.marks.length = 0;
      return { ...world, id, count: world.controller.moveSelectionTo(id) };
    };

    it("counts the top-level shapes it moved", () => {
      expect(moved().count).toBe(1);
    });

    it("moves only the selected top-level shapes", () => {
      const { editor, id } = moved();
      expect(editor.shapes.map((s) => s.meta.layerId)).toEqual([id, undefined, undefined]);
    });

    it("keeps their other meta", () => {
      expect(moved().editor.shapes[0].meta.colour).toBe("red");
    });

    it("takes one history step", () => {
      expect(moved().editor.marks).toEqual(["move to layer"]);
    });
  });

  describe("when there is nothing to move", () => {
    const world = () => {
      const w = setup();
      const id = w.controller.add();
      w.editor.add("s1");
      w.editor.add("inner", undefined, "shape:group");
      w.editor.marks.length = 0;
      return { ...w, id };
    };

    it("moves nothing when nothing is selected", () => {
      const { controller, id } = world();
      expect(controller.moveSelectionTo(id)).toBe(0);
    });

    it("moves nothing when only nested shapes are selected", () => {
      const { controller, editor, id } = world();
      editor.selected = ["inner"];
      expect(controller.moveSelectionTo(id)).toBe(0);
    });

    it("moves nothing to an unknown layer", () => {
      const { controller, editor } = world();
      editor.selected = ["s1"];
      expect(controller.moveSelectionTo("gone")).toBe(0);
    });

    it("takes no history step", () => {
      const { controller, editor, id } = world();
      controller.moveSelectionTo(id);
      expect(editor.marks).toEqual([]);
    });
  });

  describe("when a selected shape is locked", () => {
    const locked = () => {
      const world = setup();
      const id = world.controller.add();
      world.editor.add("free");
      (world.editor.add("locked") as FakeShape & { isLocked?: boolean }).isLocked = true;
      world.editor.selected = ["free", "locked"];
      return { ...world, id };
    };

    it("moves only the free one, as tldraw would", () => {
      const { controller, id } = locked();
      expect(controller.moveSelectionTo(id)).toBe(1);
    });

    it("leaves the locked one where it is", () => {
      const { controller, editor, id } = locked();
      controller.moveSelectionTo(id);
      expect(editor.shapes.map((s) => s.meta.layerId)).toEqual([id, undefined]);
    });

    it("moves nothing when only it is selected", () => {
      const { controller, editor, id } = locked();
      editor.selected = ["locked"];
      expect(controller.moveSelectionTo(id)).toBe(0);
    });
  });

  describe("when asked which layers the selection is on", () => {
    const placed = () => {
      const world = setup();
      const up = world.controller.add();
      world.editor.add("low");
      world.editor.add("high", up);
      world.editor.add("lost", "gone");
      world.editor.add("inner", up, "shape:group");
      return { ...world, up };
    };

    it("says none when nothing is selected", () => {
      expect(placed().controller.selectionLayers()).toEqual([]);
    });

    it("lists them bottom to top", () => {
      const { controller, editor, up } = placed();
      editor.selected = ["high", "low"];
      expect(controller.selectionLayers()).toEqual([BASE_LAYER_ID, up]);
    });

    it("reads a gone layer as the Base layer", () => {
      const { controller, editor } = placed();
      editor.selected = ["lost"];
      expect(controller.selectionLayers()).toEqual([BASE_LAYER_ID]);
    });

    it("leaves out nested shapes", () => {
      const { controller, editor } = placed();
      editor.selected = ["inner"];
      expect(controller.selectionLayers()).toEqual([]);
    });
  });
});

describe("The layer controller's order", () => {
  describe("when the shapes are re-indexed", () => {
    const stacked = () => {
      const world = setup();
      const up = world.controller.add();
      world.editor.add("top1", up);
      world.editor.add("low1");
      world.editor.add("top2", up);
      world.editor.add("low2");
      world.controller.restack();
      return world;
    };

    it("draws higher layers above, keeping the order within a layer", () => {
      expect(stacked().order()).toEqual(["low1", "low2", "top1", "top2"]);
    });

    it("takes no history step", () => {
      expect(stacked().editor.runs.at(-1)).toEqual({ history: "ignore" });
    });
  });

  describe("when the order is already right", () => {
    const right = () => {
      const world = setup();
      const up = world.controller.add();
      world.editor.add("low");
      world.editor.add("top", up);
      const before = world.editor.shapes.map((s) => s.index);
      const runs = world.editor.runs.length;
      world.controller.restack();
      return { ...world, before, runs };
    };

    it("changes no index", () => {
      const { editor, before } = right();
      expect(editor.shapes.map((s) => s.index)).toEqual(before);
    });

    it("runs nothing", () => {
      const { editor, runs } = right();
      expect(editor.runs).toHaveLength(runs);
    });
  });

  describe("when a layer moves", () => {
    it("follows it", () => {
      const { controller, editor, order } = setup();
      const up = controller.add();
      editor.add("low");
      editor.add("top", up);
      controller.restack();
      controller.move(up, -1);
      controller.restack();
      expect(order()).toEqual(["top", "low"]);
    });
  });
});

describe("The layer controller's side effects", () => {
  /** A controller with its side effects installed. */
  function installed() {
    const world = setup();
    world.controller.install();
    return world;
  }
  const shapeOf = (parentId: string, meta: Record<string, unknown> = {}) => ({ id: "s", type: "geo", parentId, index: "a1", meta });

  describe("when a new top-level shape is created", () => {
    it("puts it on the active layer", () => {
      const { controller, editor } = installed();
      const id = controller.add();
      const shape = editor.handlers.beforeCreate!(shapeOf("page:p", { colour: "red" }), "user");
      expect(shape.meta).toEqual({ colour: "red", layerId: id });
    });

    describe("naming a layer", () => {
      const named = () => {
        const world = installed();
        const id = world.controller.add();
        world.controller.setActive(BASE_LAYER_ID);
        return { ...world, id };
      };

      // Which is how undo brings back a deleted layer's shapes.
      it("keeps a layer the sketch has", () => {
        const { editor, id } = named();
        const shape = shapeOf("page:p", { layerId: id });
        expect(editor.handlers.beforeCreate!(shape, "user")).toBe(shape);
      });

      it("keeps a layer the sketch lacks", () => {
        const { editor } = named();
        const shape = shapeOf("page:p", { layerId: "not-yet-restored" });
        expect(editor.handlers.beforeCreate!(shape, "user")).toBe(shape);
      });
    });

    describe.each([
      ["no layer", undefined],
      ["a blank layer", ""],
      ["a layer that is not text", 4],
      ["a null layer", null],
    ])("with %s", (_name, layerId) => {
      it("gives it the active layer", () => {
        const { controller, editor } = installed();
        const id = controller.add();
        const shape = editor.handlers.beforeCreate!(shapeOf("page:p", layerId === undefined ? {} : { layerId }), "user");
        expect(shape.meta.layerId).toBe(id);
      });
    });
  });

  describe("when a shape is created that is not a new top-level one", () => {
    it("leaves one inside a group as it is", () => {
      const { controller, editor } = installed();
      controller.add();
      const nested = shapeOf("shape:g");
      expect(editor.handlers.beforeCreate!(nested, "user")).toBe(nested);
    });

    it("leaves one loaded from a file as it is", () => {
      const { controller, editor } = installed();
      controller.add();
      const loaded = shapeOf("page:p");
      expect(editor.handlers.beforeCreate!(loaded, "remote")).toBe(loaded);
    });
  });

  describe("when an operation broke the order", () => {
    const broken = () => {
      const world = installed();
      const up = world.controller.add();
      world.editor.add("low");
      world.editor.add("top", up);
      world.controller.restack();
      const created = world.editor.add("newLow", BASE_LAYER_ID);
      world.editor.handlers.afterCreate!(created, "user");
      const restack = vi.spyOn(world.controller, "restack");
      world.editor.handlers.complete!();
      return { ...world, restack };
    };

    it("restores the order once the operation completes", () => {
      expect(broken().restack).toHaveBeenCalledTimes(1);
    });

    it("puts the new shape with its layer", () => {
      expect(broken().order()).toEqual(["low", "newLow", "top"]);
    });

    it("does not restore it again at the next completion", () => {
      const { editor, restack } = broken();
      editor.handlers.complete!();
      expect(restack).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a shape or layer changes", () => {
    const stacked = () => {
      const world = installed();
      const up = world.controller.add();
      const low = world.editor.add("low");
      world.editor.add("top", up);
      world.controller.restack();
      world.editor.handlers.complete!(); // settle the change the setup's own restack made
      const restack = vi.spyOn(world.controller, "restack");
      return { ...world, up, low, restack };
    };

    it("restores the order after a shape changes layer", () => {
      const { editor, up, restack } = stacked();
      editor.updateShapes([{ id: "low", meta: { layerId: up } }]);
      editor.handlers.complete!();
      expect(restack).toHaveBeenCalledTimes(1);
    });

    it("restores the order after a shape changes index", () => {
      const { editor, restack } = stacked();
      editor.updateShapes([{ id: "low", index: "a9" }]);
      editor.handlers.complete!();
      expect(restack).toHaveBeenCalledTimes(1);
    });

    it("restores the order after a layer moves", () => {
      const { controller, editor, up, restack } = stacked();
      controller.move(up, -1);
      editor.handlers.complete!();
      expect(restack).toHaveBeenCalledTimes(1);
    });

    it("leaves the order alone after other changes", () => {
      const { editor, low, restack } = stacked();
      editor.handlers.afterChangeShape!(low, { ...low, meta: { ...low.meta, colour: "red" } }, "user");
      editor.handlers.complete!();
      expect(restack).not.toHaveBeenCalled();
    });
  });

  describe("when a change does not come from the user", () => {
    it("rewrites nothing, so opening a file leaves it as it was", () => {
      const { controller, editor } = installed();
      const created = editor.add("s");
      editor.handlers.afterCreate!(created, "remote");
      editor.handlers.afterChangeShape!(created, { ...created, index: "a5" }, "remote");
      editor.handlers.afterChangePage!({ meta: {} }, { meta: { layers: [] } }, "remote");
      const restack = vi.spyOn(controller, "restack");
      editor.handlers.complete!();
      expect(restack).not.toHaveBeenCalled();
    });
  });

  describe("when the editor keeps undoing the order", () => {
    // Something else (as tldraw does with a bound arrow) changes a shape again after every restack.
    const looping = () => {
      const world = installed();
      const up = world.controller.add();
      world.editor.add("top", up);
      world.editor.add("low");
      const restack = vi.spyOn(world.controller, "restack");
      for (let i = 0; i < 30; i++) {
        world.editor.handlers.afterChangeShape!(world.editor.shapes[0], { ...world.editor.shapes[0], index: `z${i}` }, "user");
        world.editor.handlers.complete!();
      }
      return { ...world, restack };
    };

    it("gives up, rather than loop", () => {
      expect(looping().restack).toHaveBeenCalledTimes(10);
    });

    it("tries again later", async () => {
      const { editor, restack } = looping();
      await Promise.resolve();
      editor.handlers.afterChangeShape!(editor.shapes[0], { ...editor.shapes[0], index: "z" }, "user");
      editor.handlers.complete!();
      expect(restack).toHaveBeenCalledTimes(11);
    });
  });

  describe("when it restacks for its own changes", () => {
    const restacked = () => {
      const world = installed();
      const up = world.controller.add();
      world.editor.add("top", up);
      const created = world.editor.add("low");
      world.editor.handlers.afterCreate!(created, "user");
      world.editor.handlers.complete!();
      return world;
    };

    it("puts the order right", () => {
      expect(restacked().order()).toEqual(["low", "top"]);
    });

    it("does not restack again for them", () => {
      const { controller, editor } = restacked();
      const restack = vi.spyOn(controller, "restack");
      editor.handlers.complete!();
      expect(restack).not.toHaveBeenCalled();
    });
  });

  describe("when torn down", () => {
    it("stops every handler it registered", () => {
      const { editor } = setup();
      new LayerController(editor as never).install()();
      expect(editor.stopped).toBe(5);
    });
  });
});

describe("The layer visibility of a shape", () => {
  const shown = () => {
    const world = setup();
    const id = world.controller.add();
    world.editor.add("s1", id);
    world.editor.add("s2");
    world.editor.add("inner", id, "s1");
    return { ...world, id, of: (shapeId: string) => layerVisibility(world.editor.getShape(shapeId) as never, world.editor as never) };
  };

  describe("while its layer is shown", () => {
    it.each(["s1", "s2", "inner"])("inherits for %s", (shape) => {
      expect(shown().of(shape)).toBe("inherit");
    });
  });

  describe("when a layer is hidden", () => {
    const hidden = () => {
      const world = shown();
      world.controller.toggleHidden(world.id);
      return world;
    };

    it("hides a top-level shape on it", () => {
      expect(hidden().of("s1")).toBe("hidden");
    });

    it("leaves a shape on another layer", () => {
      expect(hidden().of("s2")).toBe("inherit");
    });

    it("leaves a shape inside a group", () => {
      expect(hidden().of("inner")).toBe("inherit");
    });
  });

  describe("when a shape's layer is gone", () => {
    it("inherits", () => {
      const world = shown();
      world.editor.add("s4", "gone");
      expect(world.of("s4")).toBe("inherit");
    });
  });

  describe("when the Base layer is hidden", () => {
    const hiddenBase = () => {
      const world = shown();
      world.editor.add("s4", "gone");
      world.controller.toggleHidden(BASE_LAYER_ID);
      return world;
    };

    it("hides a shape on it", () => {
      expect(hiddenBase().of("s2")).toBe("hidden");
    });

    it("hides a shape whose layer is gone, which counts as Base", () => {
      expect(hiddenBase().of("s4")).toBe("hidden");
    });
  });
});
