// @vitest-environment jsdom
import { describe, expect, it, onTestFinished } from "vitest";
import { Editor, createShapeId, createTLStore, defaultBindingUtils, defaultShapeUtils, type TLShapeId } from "tldraw";
import { LayerController } from "../../../src/infrastructure/tldraw/layer-controller";

/**
 * tldraw's own editor, not a stand-in: tldraw keeps an arrow just above the higher of the shapes it is bound to, and
 * the layer order must not fight that rule (each undoing the other until tldraw gives up).
 */
function setup() {
  const container = document.createElement("div");
  document.body.append(container);
  const editor = new Editor({
    store: createTLStore({ shapeUtils: defaultShapeUtils, bindingUtils: defaultBindingUtils }),
    shapeUtils: defaultShapeUtils,
    bindingUtils: defaultBindingUtils,
    tools: [],
    getContainer: () => container,
  });
  let counter = 0;
  const controller = new LayerController(editor, () => `layer-${++counter}`);
  const stop = controller.install();
  onTestFinished(() => {
    stop();
    editor.dispose();
    container.remove();
  });

  const box = (name: string, x: number): TLShapeId => {
    const id = createShapeId(name);
    editor.createShape({ id, type: "geo", x, y: 0, props: { w: 100, h: 100 } });
    return id;
  };
  const arrowBetween = (name: string, from: TLShapeId, to: TLShapeId): TLShapeId => {
    const id = createShapeId(name);
    editor.createShape({ id, type: "arrow", x: 0, y: 0, props: { start: { x: 50, y: 50 }, end: { x: 250, y: 50 } } });
    for (const [terminal, target] of [["start", from], ["end", to]] as const) {
      editor.createBinding({
        type: "arrow",
        fromId: id,
        toId: target,
        props: { terminal, normalizedAnchor: { x: 0.5, y: 0.5 }, isExact: false, isPrecise: false, snap: "none" },
      });
    }
    return id;
  };
  return {
    editor, controller, box, arrowBetween,
    order: () => editor.getSortedChildIdsForParent(editor.getCurrentPageId()),
    layerOf: (id: TLShapeId) => editor.getShape(id)!.meta.layerId,
  };
}

describe("Layers and bound arrows", () => {
  describe("when a shape that a lower layer's arrow is bound to moves onto a higher layer", () => {
    const moved = () => {
      const world = setup();
      const a = world.box("a", 0);
      const b = world.box("b", 200);
      const arrow = world.arrowBetween("arrow", a, b);
      const up = world.controller.add();
      world.controller.setActive(up);
      const c = world.box("c", 400);
      world.editor.select(b);
      const move = () => world.controller.moveSelectionTo(up);
      return { ...world, a, b, c, arrow, up, move };
    };

    it("does not loop", () => {
      expect(moved().move).not.toThrow();
    });

    it("gives the shape the higher layer", () => {
      const { move, layerOf, b, up } = moved();
      move();
      expect(layerOf(b)).toBe(up);
    });

    it("leaves the arrow on its own layer", () => {
      const { move, layerOf, arrow } = moved();
      move();
      expect(layerOf(arrow)).toBe("base");
    });

    it("draws the arrow after the shapes it joins", () => {
      const { move, order, b, arrow } = moved();
      move();
      expect(order().indexOf(b)).toBeLessThan(order().indexOf(arrow));
    });

    it("draws the shape it joins from after the other", () => {
      const { move, order, a, b } = moved();
      move();
      expect(order().indexOf(a)).toBeLessThan(order().indexOf(b));
    });

    it("draws the higher layer's other shapes above the lower layer's", () => {
      const { move, order, a, c } = moved();
      move();
      expect(order().indexOf(a)).toBeLessThan(order().indexOf(c));
    });
  });

  describe("when an arrow moves onto a higher layer than the shapes it joins", () => {
    const moved = () => {
      const world = setup();
      const a = world.box("a", 0);
      const b = world.box("b", 200);
      const arrow = world.arrowBetween("arrow", a, b);
      const top = world.box("top", 400);
      const up = world.controller.add();
      world.editor.select(top);
      world.controller.moveSelectionTo(up);
      world.editor.select(arrow);
      return { ...world, arrow, up, move: () => world.controller.moveSelectionTo(up) };
    };

    it("does not loop", () => {
      expect(moved().move).not.toThrow();
    });

    it("gives the arrow the higher layer", () => {
      const { move, layerOf, arrow, up } = moved();
      move();
      expect(layerOf(arrow)).toBe(up);
    });
  });

  describe("when the layers move", () => {
    const moved = () => {
      const world = setup();
      const a = world.box("a", 0);
      const b = world.box("b", 200);
      const arrow = world.arrowBetween("arrow", a, b);
      const up = world.controller.add();
      world.editor.select(a);
      world.controller.moveSelectionTo(up);
      return { ...world, a, b, arrow, move: () => world.controller.move(up, -1) };
    };

    it("does not loop", () => {
      expect(moved().move).not.toThrow();
    });

    it("keeps the arrow above the shapes it joins", () => {
      const { move, order, a, b, arrow } = moved();
      move();
      expect(order().indexOf(arrow)).toBeGreaterThan(Math.max(order().indexOf(a), order().indexOf(b)));
    });
  });
});
