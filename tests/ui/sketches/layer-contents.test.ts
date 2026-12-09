// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AssetRecordType,
  Editor,
  createShapeId,
  createTLStore,
  defaultAddFontsFromNode,
  defaultBindingUtils,
  defaultShapeUtils,
  tipTapDefaultExtensions,
  toRichText,
  type TLShapeId,
} from "tldraw";
import { BASE_LAYER_ID } from "../../../src/domain/sketch-layers";
import { LayerController, layerVisibility } from "../../../src/ui/sketches/react/layer-controller";

/** tldraw's own editor, so shape text, image names and hidden layers come from tldraw itself. */
let editor: Editor;
let controller: LayerController;
let stop: () => void;
let container: HTMLElement;

beforeEach(() => {
  container = document.createElement("div");
  // jsdom does no layout: an 800 by 600 view.
  container.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON: () => ({}) });
  document.body.append(container);
  editor = new Editor({
    store: createTLStore({ shapeUtils: defaultShapeUtils, bindingUtils: defaultBindingUtils }),
    shapeUtils: defaultShapeUtils,
    bindingUtils: defaultBindingUtils,
    tools: [],
    getContainer: () => container,
    getShapeVisibility: layerVisibility,
    // What <Tldraw> sets up, so tldraw can read a shape's rich text.
    textOptions: { tipTapConfig: { extensions: tipTapDefaultExtensions }, addFontsFromNode: defaultAddFontsFromNode },
  });
  editor.updateViewportScreenBounds(container);
  let counter = 0;
  controller = new LayerController(editor, () => `layer-${++counter}`);
  stop = controller.install();
});

afterEach(() => {
  stop();
  editor.dispose();
  container.remove();
});

function box(name: string, x: number, text = ""): TLShapeId {
  const id = createShapeId(name);
  editor.createShape({ id, type: "geo", x, y: 0, props: { geo: "diamond", w: 100, h: 100, richText: toRichText(text) } });
  return id;
}

describe("what the Layers panel lists", () => {
  it("lists each layer's top-level shapes, top first, by their text or their kind", () => {
    const first = box("first", 0, "Condition");
    const second = box("second", 200);
    const up = controller.add();
    controller.setActive(up);
    const note = createShapeId("note");
    editor.createShape({ id: note, type: "note", x: 400, y: 0, props: { richText: toRichText("Remember\nthis") } });
    const contents = controller.contents();
    expect(contents[BASE_LAYER_ID]).toEqual([
      { id: second, title: "Diamond", kind: "Diamond" },
      { id: first, title: "Condition", kind: "Diamond" },
    ]);
    expect(contents[up]).toEqual([{ id: note, title: "Remember", kind: "Sticky note" }]);
  });

  it("names an image by its picture, and lists a group as one shape", () => {
    const assetId = AssetRecordType.createId("pic");
    editor.createAssets([{ id: assetId, typeName: "asset", type: "image", meta: {}, props: { w: 10, h: 10, name: "Slack", isAnimated: false, mimeType: "image/svg+xml", src: "data:image/svg+xml;base64,PHN2Zy8+" } }]);
    const image = createShapeId("image");
    editor.createShape({ id: image, type: "image", x: 0, y: 0, props: { assetId, w: 10, h: 10 } });
    const a = box("a", 200);
    const b = box("b", 400);
    editor.groupShapes([a, b]);
    const listed = controller.contents()[BASE_LAYER_ID];
    expect(listed.map((shape) => shape.title)).toEqual(["Group", "Slack"]);
    expect(listed[1]).toEqual({ id: image, title: "Slack", kind: "Image" });
  });

  it("works out a shape's text again only when that shape changed, not on every change to the sketch", () => {
    const first = box("first", 0, "One");
    box("second", 200, "Two");
    const getText = vi.spyOn(editor.getShapeUtil("geo"), "getText");
    controller.contents();
    expect(getText).toHaveBeenCalledTimes(2);
    controller.contents();
    expect(getText).toHaveBeenCalledTimes(2);
    // Moving one shape, as each frame of a drag does, relabels that shape alone.
    editor.updateShapes([{ id: first, type: "geo", x: 50 }]);
    controller.contents();
    expect(getText).toHaveBeenCalledTimes(3);
    editor.updateShapes([{ id: first, type: "geo", props: { richText: toRichText("Renamed") } }]);
    expect(controller.contents()[BASE_LAYER_ID].map((shape) => shape.title)).toContain("Renamed");
  });

  it("follows a shape that moves to another layer", () => {
    const shape = box("shape", 0);
    const up = controller.add();
    editor.select(shape);
    controller.moveSelectionTo(up);
    expect(controller.contents()[BASE_LAYER_ID]).toEqual([]);
    expect(controller.contents()[up].map((listed) => listed.id)).toEqual([shape]);
  });
});

describe("revealing a shape from the panel", () => {
  it("selects it, and asks tldraw to pan to it only when it is out of view, keeping the zoom", () => {
    const near = box("near", 100);
    const far = box("far", 5000);
    const pan = vi.spyOn(editor, "zoomToSelectionIfOffscreen");
    const camera = editor.getCamera();
    expect(controller.reveal(near)).toBe(true);
    expect(editor.getSelectedShapeIds()).toEqual([near]);
    // In view already: tldraw's call leaves the camera where it was.
    expect(editor.getCamera()).toEqual(camera);
    expect(controller.reveal(far)).toBe(true);
    expect(editor.getSelectedShapeIds()).toEqual([far]);
    expect(editor.getViewportPageBounds().contains(editor.getShapePageBounds(far)!)).toBe(false);
    // tldraw's pan to the selection, which moves the camera without changing its zoom, and animates.
    expect(pan).toHaveBeenLastCalledWith(32, { animation: { duration: editor.options.animationMediumMs } });
  });

  it("does not select a shape on a hidden layer, nor one that is gone", () => {
    const shape = box("shape", 0);
    const up = controller.add();
    editor.select(shape);
    controller.moveSelectionTo(up);
    editor.selectNone();
    controller.toggleHidden(up);
    expect(controller.reveal(shape)).toBe(false);
    expect(controller.reveal("shape:gone")).toBe(false);
    expect(editor.getSelectedShapeIds()).toEqual([]);
  });
});
