// @vitest-environment jsdom
import { describe, expect, it, onTestFinished, vi } from "vitest";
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
import { LayerController, layerVisibility } from "../../../src/infrastructure/tldraw/layer-controller";

/** tldraw's own editor, so shape text, image names and hidden layers come from tldraw itself. */
function setup() {
  const container = document.createElement("div");
  // jsdom does no layout: an 800 by 600 view.
  container.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, toJSON: () => ({}) });
  document.body.append(container);
  const editor = new Editor({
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
  const controller = new LayerController(editor, () => `layer-${++counter}`);
  const stop = controller.install();
  onTestFinished(() => {
    stop();
    editor.dispose();
    container.remove();
  });
  const box = (name: string, x: number, text = ""): TLShapeId => {
    const id = createShapeId(name);
    editor.createShape({ id, type: "geo", x, y: 0, props: { geo: "diamond", w: 100, h: 100, richText: toRichText(text) } });
    return id;
  };
  return { editor, controller, box };
}

describe("What the Layers panel lists", () => {
  describe("when layers have shapes", () => {
    const listed = () => {
      const world = setup();
      const first = world.box("first", 0, "Condition");
      const second = world.box("second", 200);
      const up = world.controller.add();
      world.controller.setActive(up);
      const note = createShapeId("note");
      world.editor.createShape({ id: note, type: "note", x: 400, y: 0, props: { richText: toRichText("Remember\nthis") } });
      return { contents: world.controller.contents(), first, second, up, note };
    };

    it("lists a layer's top-level shapes, top first, by their text or their kind", () => {
      const { contents, first, second } = listed();
      expect(contents[BASE_LAYER_ID]).toEqual([
        { id: second, title: "Diamond", kind: "Diamond" },
        { id: first, title: "Condition", kind: "Diamond" },
      ]);
    });

    it("titles a shape with the first line of its text", () => {
      const { contents, up, note } = listed();
      expect(contents[up]).toEqual([{ id: note, title: "Remember", kind: "Sticky note" }]);
    });
  });

  describe("when a layer has an image and a group", () => {
    const listed = () => {
      const world = setup();
      const assetId = AssetRecordType.createId("pic");
      world.editor.createAssets([{ id: assetId, typeName: "asset", type: "image", meta: {}, props: { w: 10, h: 10, name: "Slack", isAnimated: false, mimeType: "image/svg+xml", src: "data:image/svg+xml;base64,PHN2Zy8+" } }]);
      const image = createShapeId("image");
      world.editor.createShape({ id: image, type: "image", x: 0, y: 0, props: { assetId, w: 10, h: 10 } });
      world.editor.groupShapes([world.box("a", 200), world.box("b", 400)]);
      return { shapes: world.controller.contents()[BASE_LAYER_ID], image };
    };

    it("lists a group as one shape", () => {
      expect(listed().shapes.map((shape) => shape.title)).toEqual(["Group", "Slack"]);
    });

    it("names an image by its picture", () => {
      const { shapes, image } = listed();
      expect(shapes[1]).toEqual({ id: image, title: "Slack", kind: "Image" });
    });
  });

  describe("when the sketch changes", () => {
    const watched = () => {
      const world = setup();
      const first = world.box("first", 0, "One");
      world.box("second", 200, "Two");
      const getText = vi.spyOn(world.editor.getShapeUtil("geo"), "getText");
      world.controller.contents();
      return { ...world, first, getText };
    };

    it("works out each shape's text once", () => {
      expect(watched().getText).toHaveBeenCalledTimes(2);
    });

    it("does not work it out again when nothing changed", () => {
      const { controller, getText } = watched();
      controller.contents();
      expect(getText).toHaveBeenCalledTimes(2);
    });

    it("works out only the moved shape's text again, as each frame of a drag does", () => {
      const { editor, controller, first, getText } = watched();
      editor.updateShapes([{ id: first, type: "geo", x: 50 }]);
      controller.contents();
      expect(getText).toHaveBeenCalledTimes(3);
    });

    it("shows a shape's new text", () => {
      const { editor, controller, first } = watched();
      editor.updateShapes([{ id: first, type: "geo", props: { richText: toRichText("Renamed") } }]);
      expect(controller.contents()[BASE_LAYER_ID].map((shape) => shape.title)).toContain("Renamed");
    });
  });

  describe("when a shape moves to another layer", () => {
    const moved = () => {
      const world = setup();
      const shape = world.box("shape", 0);
      const up = world.controller.add();
      world.editor.select(shape);
      world.controller.moveSelectionTo(up);
      return { contents: world.controller.contents(), shape, up };
    };

    it("leaves the old layer", () => {
      expect(moved().contents[BASE_LAYER_ID]).toEqual([]);
    });

    it("joins the new layer", () => {
      const { contents, shape, up } = moved();
      expect(contents[up].map((listed) => listed.id)).toEqual([shape]);
    });
  });
});

describe("Revealing a shape from the panel", () => {
  describe("when the shape is in view", () => {
    const revealed = () => {
      const world = setup();
      const near = world.box("near", 100);
      const pan = vi.spyOn(world.editor, "zoomToSelectionIfOffscreen");
      const camera = world.editor.getCamera();
      return { ...world, near, pan, camera, result: world.controller.reveal(near) };
    };

    it("succeeds", () => {
      expect(revealed().result).toBe(true);
    });

    it("selects it", () => {
      const { editor, near } = revealed();
      expect(editor.getSelectedShapeIds()).toEqual([near]);
    });

    it("leaves the camera where it was", () => {
      const { editor, camera } = revealed();
      expect(editor.getCamera()).toEqual(camera);
    });
  });

  describe("when the shape is out of view", () => {
    const revealed = () => {
      const world = setup();
      const far = world.box("far", 5000);
      const pan = vi.spyOn(world.editor, "zoomToSelectionIfOffscreen");
      return { ...world, far, pan, result: world.controller.reveal(far) };
    };

    it("succeeds", () => {
      expect(revealed().result).toBe(true);
    });

    it("selects it", () => {
      const { editor, far } = revealed();
      expect(editor.getSelectedShapeIds()).toEqual([far]);
    });

    it("is out of view to begin with", () => {
      const { editor, far } = revealed();
      expect(editor.getViewportPageBounds().contains(editor.getShapePageBounds(far)!)).toBe(false);
    });

    // tldraw's pan to the selection moves the camera without changing its zoom, and animates.
    it("asks tldraw to pan to it, animated", () => {
      const { editor, pan } = revealed();
      expect(pan).toHaveBeenLastCalledWith(32, { animation: { duration: editor.options.animationMediumMs } });
    });
  });

  describe("when the shape is on a hidden layer", () => {
    const hidden = () => {
      const world = setup();
      const shape = world.box("shape", 0);
      const up = world.controller.add();
      world.editor.select(shape);
      world.controller.moveSelectionTo(up);
      world.editor.selectNone();
      world.controller.toggleHidden(up);
      return { ...world, shape };
    };

    it("does not reveal it", () => {
      const { controller, shape } = hidden();
      expect(controller.reveal(shape)).toBe(false);
    });

    it("selects nothing", () => {
      const { controller, editor, shape } = hidden();
      controller.reveal(shape);
      expect(editor.getSelectedShapeIds()).toEqual([]);
    });
  });

  describe("when the shape is gone", () => {
    it("does not reveal it", () => {
      expect(setup().controller.reveal("shape:gone")).toBe(false);
    });
  });
});
