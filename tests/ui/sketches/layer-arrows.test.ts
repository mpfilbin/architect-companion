// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Editor, createShapeId, createTLStore, defaultBindingUtils, defaultShapeUtils, type TLShapeId } from "tldraw";
import { LayerController } from "../../../src/ui/sketches/react/layer-controller";

/**
 * tldraw's own editor, not a stand-in: tldraw keeps an arrow just above the higher of the shapes it is bound to, and
 * the layer order must not fight that rule (each undoing the other until tldraw gives up).
 */
let editor: Editor;
let controller: LayerController;
let stop: () => void;
let container: HTMLElement;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  editor = new Editor({
    store: createTLStore({ shapeUtils: defaultShapeUtils, bindingUtils: defaultBindingUtils }),
    shapeUtils: defaultShapeUtils,
    bindingUtils: defaultBindingUtils,
    tools: [],
    getContainer: () => container,
  });
  let counter = 0;
  controller = new LayerController(editor, () => `layer-${++counter}`);
  stop = controller.install();
});

afterEach(() => {
  stop();
  editor.dispose();
  container.remove();
});

function box(name: string, x: number): TLShapeId {
  const id = createShapeId(name);
  editor.createShape({ id, type: "geo", x, y: 0, props: { w: 100, h: 100 } });
  return id;
}

function arrowBetween(name: string, from: TLShapeId, to: TLShapeId): TLShapeId {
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
}

const order = () => editor.getSortedChildIdsForParent(editor.getCurrentPageId());
const layerOf = (id: TLShapeId) => editor.getShape(id)!.meta.layerId;

describe("layers and bound arrows", () => {
  it("moves a shape that a lower layer's arrow is bound to onto a higher layer, without looping", () => {
    const a = box("a", 0);
    const b = box("b", 200);
    const arrow = arrowBetween("arrow", a, b);
    const up = controller.add();
    controller.setActive(up);
    const c = box("c", 400);
    editor.select(b);
    expect(() => controller.moveSelectionTo(up)).not.toThrow();
    expect(layerOf(b)).toBe(up);
    // Each shape keeps the layer it was given; only the arrow's drawing order follows the shapes it joins.
    expect(layerOf(arrow)).toBe("base");
    expect(order().indexOf(a)).toBeLessThan(order().indexOf(b));
    expect(order().indexOf(b)).toBeLessThan(order().indexOf(arrow));
    expect(order().indexOf(a)).toBeLessThan(order().indexOf(c));
  });

  it("moves an arrow onto a higher layer than the shapes it joins, without looping", () => {
    const a = box("a", 0);
    const b = box("b", 200);
    const arrow = arrowBetween("arrow", a, b);
    const top = box("top", 400);
    const up = controller.add();
    editor.select(top);
    controller.moveSelectionTo(up);
    editor.select(arrow);
    expect(() => controller.moveSelectionTo(up)).not.toThrow();
    expect(layerOf(arrow)).toBe(up);
  });

  it("keeps an arrow with its shapes when the layers move", () => {
    const a = box("a", 0);
    const b = box("b", 200);
    const arrow = arrowBetween("arrow", a, b);
    const up = controller.add();
    editor.select(a);
    controller.moveSelectionTo(up);
    expect(() => controller.move(up, -1)).not.toThrow();
    expect(order().indexOf(arrow)).toBeGreaterThan(Math.max(order().indexOf(a), order().indexOf(b)));
  });
});
