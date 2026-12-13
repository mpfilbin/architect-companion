// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { SketchContextMenu } from "../../../src/infrastructure/tldraw/Layers";
import { componentsFor } from "../../../src/infrastructure/tldraw/SketchCanvas";
import { SketchMainMenu } from "../../../src/infrastructure/tldraw/SketchMenu";

const menu = { onExport: () => {}, onDelete: () => {} };
const stencilPanel = () => () => {};

describe("Replacing the parts of tldraw's UI", () => {
  describe("when the editor is one you draw in, with layers", () => {
    const components = () => componentsFor({ layers: true, menu, mountStencilPanel: stencilPanel })!;

    it("replaces the context menu with one that has Move to layer", () => {
      expect(components().ContextMenu).toBe(SketchContextMenu);
    });

    it("replaces the main menu", () => {
      expect(components().MainMenu).toBe(SketchMainMenu);
    });

    it("replaces the toolbar", () => {
      expect(components().Toolbar).toBeDefined();
    });

    it("hands tldraw the same object on every render", () => {
      expect(componentsFor({ layers: true, menu })).toBe(componentsFor({ layers: true, menu }));
    });
  });

  describe("when the editor has no layers", () => {
    it("replaces only the main menu", () => {
      expect(componentsFor({ menu })).toEqual({ MainMenu: SketchMainMenu });
    });

    it("leaves tldraw's context menu alone", () => {
      expect(componentsFor({ mountStencilPanel: stencilPanel })?.ContextMenu).toBeUndefined();
    });
  });

  describe("when the sketch is the hidden export", () => {
    it("replaces nothing", () => {
      expect(componentsFor({})).toBeUndefined();
    });
  });
});
