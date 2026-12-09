// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { SketchContextMenu } from "../../../src/ui/sketches/react/Layers";
import { componentsFor } from "../../../src/ui/sketches/react/SketchCanvas";
import { SketchMainMenu } from "../../../src/ui/sketches/react/SketchMenu";

const menu = { onExport: () => {}, onDelete: () => {} };

describe("the parts of tldraw's UI a sketch editor replaces", () => {
  it("gives the editor you draw in the context menu with Move to layer, with the toolbar and main menu", () => {
    const components = componentsFor({ layers: true, menu, mountStencilPanel: () => () => {} })!;
    expect(components.ContextMenu).toBe(SketchContextMenu);
    expect(components.MainMenu).toBe(SketchMainMenu);
    expect(components.Toolbar).toBeDefined();
  });

  it("leaves tldraw's context menu alone in an editor without layers", () => {
    expect(componentsFor({ menu })).toEqual({ MainMenu: SketchMainMenu });
    expect(componentsFor({ mountStencilPanel: () => () => {} })?.ContextMenu).toBeUndefined();
  });

  it("replaces nothing in the hidden export", () => {
    expect(componentsFor({})).toBeUndefined();
  });

  it("hands tldraw the same object on every render", () => {
    expect(componentsFor({ layers: true, menu })).toBe(componentsFor({ layers: true, menu }));
  });
});
