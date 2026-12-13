// @vitest-environment jsdom
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, onTestFinished, vi } from "vitest";

const focusMode = vi.hoisted(() => ({ on: false }));
const readonly = vi.hoisted(() => ({ on: false }));
const fake = vi.hoisted(() => ({ selected: [] as string[], version: 0, listeners: new Set<() => void>(), notify() { this.version++; this.listeners.forEach((l) => l()); } }));
vi.mock("tldraw", async () => {
  const { createElement, useSyncExternalStore } = await import("react");
  return {
    getIndices: (n: number) => Array.from({ length: n }, (_, i) => `a${i + 1}`),
    useEditor: () => fake.editor,
    // Reactive like tldraw's: reads again after the editor changes.
    useValue: (_name: string, read: () => unknown) => {
      useSyncExternalStore((listener) => (fake.listeners.add(listener), () => fake.listeners.delete(listener)), () => fake.version);
      return read();
    },
    TldrawUiToolbarButton: ({ type: _type, ...props }: { type: string }) => createElement("button", props),
    DefaultToolbar: ({ children }: { children: unknown }) => createElement("div", null, children as never),
    DefaultToolbarContent: () => createElement("button", { "data-tool": "select" }),
    useReadonly: () => readonly.on,
    // tldraw's menu parts, as plain elements: a submenu is a labelled list, an item a button that calls onSelect.
    DefaultContextMenu: ({ children }: { children: unknown }) => createElement("div", { "data-menu": "context" }, children as never),
    DefaultContextMenuContent: () => createElement("button", { "data-item": "tldraw-edit" }, "Edit"),
    TldrawUiMenuGroup: ({ id, children }: { id: string; children: unknown }) => createElement("div", { "data-group": id }, children as never),
    TldrawUiMenuSubmenu: ({ id, label, children }: { id: string; label: string; children: unknown }) =>
      createElement("div", { "data-submenu": id, "aria-label": label }, children as never),
    TldrawUiMenuItem: ({ id, label, disabled, onSelect }: { id: string; label: string; disabled?: boolean; onSelect: (source: string) => void }) =>
      createElement("button", { "data-item": id, disabled, onClick: () => onSelect("context-menu") }, label),
  };
});

import { LayersButton, LayersPanel, LayersProvider, SketchContextMenu } from "../../../src/infrastructure/tldraw/Layers";
import { controllerFor } from "../../../src/infrastructure/tldraw/layer-controller";

interface Shape {
  id: string;
  type: string;
  parentId: string;
  index: string;
  meta: Record<string, unknown>;
  props?: Record<string, unknown>;
}

/** The part of tldraw's editor the panel and controller read, with one page. */
function makeEditor() {
  const page = { id: "page:p", meta: {} as Record<string, unknown> };
  let shapes: Shape[] = [];
  const editor = {
    shapes: () => shapes,
    addShape: (id: string, layerId?: string, text = "") =>
      void shapes.push({ id, type: "geo", parentId: "page:p", index: `a${shapes.length + 1}`, meta: layerId ? { layerId } : {}, props: { geo: "rectangle", text } }),
    // A shape's text, as tldraw's shape utils give it.
    getShapeUtil: () => ({ getText: (shape: Shape) => shape.props?.text as string | undefined }),
    getAsset: () => undefined,
    isShapeHidden: (shape: Shape) => {
      const layers = (page.meta.layers ?? []) as { id: string; hidden: boolean }[];
      return layers.some((layer) => layer.id === shape.meta.layerId && layer.hidden);
    },
    select: (id: string) => {
      fake.selected = [id];
      fake.notify();
    },
    zoomToSelectionIfOffscreen: vi.fn(),
    options: { animationMediumMs: 320 },
    getInstanceState: () => ({ isFocusMode: focusMode.on }),
    getCurrentPage: () => page,
    getCurrentPageId: () => page.id,
    getPage: () => page,
    getShape: (id: string) => shapes.find((s) => s.id === id),
    getSortedChildIdsForParent: () => shapes.map((s) => s.id),
    getSelectedShapeIds: () => fake.selected,
    getSelectedShapes: () => shapes.filter((s) => fake.selected.includes(s.id)),
    markHistoryStoppingPoint: vi.fn(),
    run: (fn: () => void) => {
      fn();
      fake.notify();
    },
    updatePage: (partial: { meta: Record<string, unknown> }) => void (page.meta = partial.meta),
    updateShapes: (partials: Partial<Shape>[]) => partials.forEach((p) => Object.assign(shapes.find((s) => s.id === p.id)!, p)),
    deleteShapes: (ids: string[]) => void (shapes = shapes.filter((s) => !ids.includes(s.id))),
  };
  return editor;
}

type Editor = ReturnType<typeof makeEditor>;

/** A fresh editor and root with the layer UI helpers; torn down when the test finishes. */
function harness() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  focusMode.on = false;
  readonly.on = false;
  fake.selected = [];
  const editor = makeEditor();
  (fake as { editor?: unknown }).editor = editor;
  const el = document.body.appendChild(document.createElement("div"));
  const root: Root = createRoot(el);
  onTestFinished(() => {
    act(() => root.unmount());
    el.remove();
    vi.unstubAllGlobals();
  });

  const show = (enabled = true) =>
    act(() => root.render(createElement(LayersProvider, { enabled, children: createElement(Fragment, null, createElement(LayersButton), createElement(LayersPanel)) })));
  const toggle = () => el.querySelector<HTMLButtonElement>(".ac-layers-toggle")!;
  const click = (target: Element | null) => act(() => void (target as HTMLElement).click());
  const rows = () => [...el.querySelectorAll<HTMLElement>(".ac-layer-row")];
  const row = (name: string) => rows().find((r) => r.querySelector(".ac-layer-name")?.textContent === name)!;
  const key = (target: Element, name: string) => act(() => void target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })));
  const open = () => {
    show();
    click(toggle());
  };
  const addLayer = () => {
    click(el.querySelector(".ac-layer-add"));
    key(el.querySelector(".ac-layer-name-input")!, "Enter");
  };
  return {
    el,
    editor,
    show,
    toggle,
    open,
    click,
    rows,
    row,
    key,
    addLayer,
    names: () => rows().map((r) => r.querySelector(".ac-layer-name")?.textContent),
    type: (input: HTMLInputElement, value: string) =>
      act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    menu: (enabled = true) => act(() => root.render(createElement(LayersProvider, { enabled, children: createElement(SketchContextMenu) }))),
  };
}
type Harness = ReturnType<typeof harness>;

/** The panel open, with a second layer ("Layer 2") added on top of the Base layer. */
function twoLayers() {
  const ui = harness();
  ui.open();
  ui.addLayer();
  return ui;
}
const nameInput = (ui: Harness) => ui.el.querySelector<HTMLInputElement>(".ac-layer-name-input")!;
const invalidMarks = (input: HTMLInputElement) => [input.classList.contains("ac-invalid"), input.getAttribute("aria-invalid")];

describe("The Layers button", () => {
  describe("where the editor has no layer UI, as in the hidden export", () => {
    it("is absent", () => {
      const ui = harness();
      ui.show(false);
      expect(ui.el.querySelector(".ac-layers-toggle, .ac-layers-panel")).toBeNull();
    });
  });

  describe("when shown", () => {
    it("names itself for assistive technology", () => {
      const ui = harness();
      ui.show();
      expect(ui.toggle().getAttribute("aria-label")).toBe("Layers");
    });

    it("hides its icon from assistive technology", () => {
      const ui = harness();
      ui.show();
      expect(ui.toggle().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    });

    it("starts with the panel closed", () => {
      const ui = harness();
      ui.show();
      expect(ui.el.querySelector(".ac-layers-panel")).toBeNull();
    });

    describe("and pressed", () => {
      it("opens the panel", () => {
        const ui = harness();
        ui.open();
        expect(ui.el.querySelector(".ac-layers-panel")).not.toBeNull();
      });

      it("says it is pressed", () => {
        const ui = harness();
        ui.open();
        expect(ui.toggle().getAttribute("aria-pressed")).toBe("true");
      });

      it("closes the panel when pressed again", () => {
        const ui = harness();
        ui.open();
        ui.click(ui.toggle());
        expect(ui.el.querySelector(".ac-layers-panel")).toBeNull();
      });
    });
  });

  describe("in focus mode", () => {
    it("hides the panel, with the rest of tldraw's UI", () => {
      const ui = harness();
      ui.open();
      focusMode.on = true;
      ui.show();
      expect(ui.el.querySelector(".ac-layers-panel")).toBeNull();
    });
  });
});

describe("The layer list", () => {
  describe("when new", () => {
    const fresh = () => {
      const ui = harness();
      ui.open();
      return ui;
    };

    it("holds the Base layer alone", () => {
      expect(fresh().names()).toEqual(["Base layer"]);
    });

    it("has it active", () => {
      expect(fresh().rows()[0].classList.contains("is-active")).toBe(true);
    });

    it("has no delete button", () => {
      expect(fresh().el.querySelector(".ac-layer-delete")).toBeNull();
    });

    it("disables Move up", () => {
      expect(fresh().el.querySelector<HTMLButtonElement>(".ac-layer-up")!.disabled).toBe(true);
    });

    it("disables Move down", () => {
      expect(fresh().el.querySelector<HTMLButtonElement>(".ac-layer-down")!.disabled).toBe(true);
    });
  });

  describe("when a layer is added", () => {
    const added = () => {
      const ui = harness();
      ui.open();
      ui.click(ui.el.querySelector(".ac-layer-add"));
      return ui;
    };

    it("puts it on top, showing a name box instead of the name", () => {
      expect(added().names()).toEqual([undefined, "Base layer"]);
    });

    it("starts its name as Layer 2", () => {
      expect(nameInput(added()).value).toBe("Layer 2");
    });

    it("makes it active", () => {
      expect(added().rows()[0].classList.contains("is-active")).toBe(true);
    });

    it("leaves the Base layer inactive", () => {
      expect(added().rows()[1].classList.contains("is-active")).toBe(false);
    });
  });

  describe("when several are added", () => {
    it("lists them as they draw: the top layer first", () => {
      const ui = twoLayers();
      ui.addLayer();
      expect(ui.names()).toEqual(["Layer 3", "Layer 2", "Base layer"]);
    });
  });

  describe("when a layer is renamed", () => {
    const renaming = () => {
      const ui = harness();
      ui.open();
      ui.click(ui.el.querySelector(".ac-layer-rename"));
      return ui;
    };

    it("starts from the current name", () => {
      expect(nameInput(renaming()).value).toBe("Base layer");
    });

    it("takes the new name with Enter", () => {
      const ui = renaming();
      ui.type(nameInput(ui), "Floor plan");
      ui.key(nameInput(ui), "Enter");
      expect(ui.names()).toEqual(["Floor plan"]);
    });

    it("keeps the old name with Escape", () => {
      const ui = renaming();
      ui.type(nameInput(ui), "Discarded");
      ui.key(nameInput(ui), "Escape");
      expect(ui.names()).toEqual(["Base layer"]);
    });

    it("refuses a blank name", () => {
      const ui = renaming();
      ui.type(nameInput(ui), "   ");
      ui.key(nameInput(ui), "Enter");
      expect(ui.names()).toEqual(["Base layer"]);
    });

    it("starts from the current name on a double-click of the name", () => {
      const ui = harness();
      ui.open();
      act(() => void ui.el.querySelector(".ac-layer-name")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
      expect(nameInput(ui).value).toBe("Base layer");
    });

    describe("the name box", () => {
      it("is plain while it has a name", () => {
        expect(invalidMarks(nameInput(renaming()))).toEqual([false, "false"]);
      });

      it("is marked red while it is blank", () => {
        const ui = renaming();
        ui.type(nameInput(ui), "  ");
        expect(invalidMarks(nameInput(ui))).toEqual([true, "true"]);
      });

      it("is plain again once there is a name", () => {
        const ui = renaming();
        ui.type(nameInput(ui), "  ");
        ui.type(nameInput(ui), "Floor plan");
        expect(invalidMarks(nameInput(ui))).toEqual([false, "false"]);
      });
    });
  });

  describe("when a layer is clicked", () => {
    const clicked = () => {
      const ui = twoLayers();
      ui.click(ui.row("Base layer").querySelector(".ac-layer-name"));
      return ui;
    };

    it("makes it active", () => {
      expect(clicked().row("Base layer").classList.contains("is-active")).toBe(true);
    });

    it("makes the other inactive", () => {
      expect(clicked().row("Layer 2").classList.contains("is-active")).toBe(false);
    });

    it("tells the controller", () => {
      expect(controllerFor(clicked().editor as never).activeId()).toBe("base");
    });
  });

  describe("the eye", () => {
    const eyed = () => {
      const ui = harness();
      ui.open();
      return { ui, eye: () => ui.el.querySelector<HTMLButtonElement>(".ac-layer-eye")! };
    };

    it("offers to hide a shown layer", () => {
      expect(eyed().eye().getAttribute("aria-label")).toBe("Hide Base layer");
    });

    it("offers to show a hidden layer", () => {
      const { ui, eye } = eyed();
      ui.click(eye());
      expect(eye().getAttribute("aria-label")).toBe("Show Base layer");
    });

    it("marks a hidden layer's row", () => {
      const { ui, eye } = eyed();
      ui.click(eye());
      expect(ui.rows()[0].classList.contains("is-hidden")).toBe(true);
    });

    it("unmarks it when shown again", () => {
      const { ui, eye } = eyed();
      ui.click(eye());
      ui.click(eye());
      expect(ui.rows()[0].classList.contains("is-hidden")).toBe(false);
    });
  });

  describe("moving a layer", () => {
    it("disables Move up for the top layer", () => {
      const ui = twoLayers();
      expect(ui.row("Layer 2").querySelector<HTMLButtonElement>(".ac-layer-up")!.disabled).toBe(true);
    });

    it("disables Move down for the bottom layer", () => {
      const ui = twoLayers();
      expect(ui.row("Base layer").querySelector<HTMLButtonElement>(".ac-layer-down")!.disabled).toBe(true);
    });

    it("moves a layer up", () => {
      const ui = twoLayers();
      ui.click(ui.row("Base layer").querySelector(".ac-layer-up"));
      expect(ui.names()).toEqual(["Base layer", "Layer 2"]);
    });

    it("moves a layer back down", () => {
      const ui = twoLayers();
      ui.click(ui.row("Base layer").querySelector(".ac-layer-up"));
      ui.click(ui.row("Base layer").querySelector(".ac-layer-down"));
      expect(ui.names()).toEqual(["Layer 2", "Base layer"]);
    });
  });

  describe("the shape counts", () => {
    const counted = () => {
      const ui = harness();
      ui.editor.addShape("s1");
      ui.editor.addShape("s2");
      ui.open();
      ui.addLayer();
      return ui;
    };
    const count = (ui: Harness, name: string) => ui.row(name).querySelector(".ac-layer-count")!;

    it("shows how many shapes a layer holds", () => {
      expect(count(counted(), "Base layer").textContent).toBe("2");
    });

    it("shows zero for an empty layer", () => {
      expect(count(counted(), "Layer 2").textContent).toBe("0");
    });

    it("labels the count for assistive technology", () => {
      expect(count(counted(), "Base layer").getAttribute("aria-label")).toBe("2 shapes");
    });
  });

  describe("moving the selection to a layer", () => {
    const selecting = () => {
      const ui = harness();
      ui.editor.addShape("s1");
      ui.open();
      ui.addLayer();
      return { ui, here: () => ui.row("Layer 2").querySelector<HTMLButtonElement>(".ac-layer-here")! };
    };

    it("is not offered while nothing is selected", () => {
      expect(selecting().here().disabled).toBe(true);
    });

    it("is offered once something is", () => {
      const { here } = selecting();
      fake.selected = ["s1"];
      act(() => fake.notify());
      expect(here().disabled).toBe(false);
    });

    describe("when chosen", () => {
      const moved = () => {
        const { ui, here } = selecting();
        fake.selected = ["s1"];
        act(() => fake.notify());
        ui.click(here());
        return ui;
      };

      it("adds the shape to that layer", () => {
        expect(moved().row("Layer 2").querySelector(".ac-layer-count")!.textContent).toBe("1");
      });

      it("takes it from the other", () => {
        expect(moved().row("Base layer").querySelector(".ac-layer-count")!.textContent).toBe("0");
      });
    });
  });
});

describe("Deleting a layer", () => {
  /** Two layers, with the given number of shapes on the second. */
  function withShapes(shapes: number) {
    const ui = twoLayers();
    const id = controllerFor(ui.editor as never).activeId();
    for (let i = 0; i < shapes; i++) ui.editor.addShape(`s${i}`, id);
    ui.show();
    return ui;
  }
  const asked = (shapes: number) => {
    const ui = withShapes(shapes);
    ui.click(ui.row("Layer 2").querySelector(".ac-layer-delete"));
    return ui;
  };

  describe("when asked", () => {
    it("says how many shapes go with it", () => {
      expect(asked(2).el.querySelector(".ac-layer-confirm")!.textContent).toBe("Delete Layer 2 and its 2 shapes?");
    });

    it("uses the singular for one shape", () => {
      expect(asked(1).el.querySelector(".ac-layer-confirm")!.textContent).toBe("Delete Layer 2 and its 1 shape?");
    });

    it("does not mention shapes for an empty layer", () => {
      expect(asked(0).el.querySelector(".ac-layer-confirm")!.textContent).toBe("Delete Layer 2?");
    });
  });

  describe("and cancelled", () => {
    const cancelled = () => {
      const ui = asked(2);
      ui.click(ui.el.querySelector(".ac-layer-confirm-cancel"));
      return ui;
    };

    it("keeps the layer", () => {
      expect(cancelled().names()).toEqual(["Layer 2", "Base layer"]);
    });

    it("keeps its shapes", () => {
      expect(cancelled().editor.shapes()).toHaveLength(2);
    });
  });

  describe("and confirmed", () => {
    const confirmed = () => {
      const ui = asked(2);
      ui.click(ui.el.querySelector(".ac-layer-confirm-delete"));
      return ui;
    };

    it("deletes the layer", () => {
      expect(confirmed().names()).toEqual(["Base layer"]);
    });

    it("deletes its shapes", () => {
      expect(confirmed().editor.shapes()).toHaveLength(0);
    });

    it("makes the Base layer active", () => {
      expect(confirmed().rows()[0].classList.contains("is-active")).toBe(true);
    });
  });
});

describe("The layer panel's keyboard handling", () => {
  const listening = () => {
    const ui = harness();
    ui.open();
    const outside = vi.fn();
    document.body.addEventListener("keydown", outside);
    onTestFinished(() => document.body.removeEventListener("keydown", outside));
    return { ui, outside };
  };

  it("keeps Escape inside the panel, where tldraw would take it to cancel on the canvas", () => {
    const { ui, outside } = listening();
    ui.click(ui.el.querySelector(".ac-layer-rename"));
    ui.key(nameInput(ui), "Escape");
    expect(outside).not.toHaveBeenCalled();
  });

  it("lets other keys through", () => {
    const { ui, outside } = listening();
    ui.key(ui.el.querySelector(".ac-layer-name")!, "a");
    expect(outside).toHaveBeenCalledTimes(1);
  });
});

describe("Move to layer, in the canvas's context menu", () => {
  const submenu = (ui: Harness) => ui.el.querySelector<HTMLElement>("[data-submenu='ac-move-to-layer']");
  const targets = (ui: Harness) => [...ui.el.querySelectorAll<HTMLButtonElement>("[data-group='ac-layer-targets'] button")];
  const labels = (ui: Harness) => targets(ui).map((button) => button.textContent);
  const target = (ui: Harness, label: string) => targets(ui).find((button) => button.textContent === label)!;
  /** A sketch with a second layer and a shape on each layer. */
  const sketch = () => {
    const ui = harness();
    const up = controllerFor(ui.editor as never).add();
    ui.editor.addShape("low");
    ui.editor.addShape("high", up);
    return { ui, up };
  };
  const selecting = (ids: string[]) => {
    const world = sketch();
    fake.selected = ids;
    world.ui.menu();
    return world;
  };

  describe("with something selected", () => {
    it("is a submenu labelled Move to layer", () => {
      expect(submenu(selecting(["low"]).ui)?.getAttribute("aria-label")).toBe("Move to layer");
    });

    it("comes before tldraw's own entries, which are left as they are", () => {
      const { ui } = selecting(["low"]);
      const order = [...ui.el.querySelectorAll("[data-submenu], [data-item='tldraw-edit']")].map((node) => node.getAttribute("data-submenu") ?? node.getAttribute("data-item"));
      expect(order).toEqual(["ac-move-to-layer", "tldraw-edit"]);
    });

    it("lists the layers top first", () => {
      expect(labels(selecting(["low"]).ui)).toEqual(["Layer 2", "Base layer"]);
    });

    it("greys out the layer the selection is on", () => {
      expect(target(selecting(["low"]).ui, "Base layer").disabled).toBe(true);
    });

    it("offers the other layer", () => {
      expect(target(selecting(["low"]).ui, "Layer 2").disabled).toBe(false);
    });

    describe("and a layer is clicked", () => {
      const moved = () => {
        const world = selecting(["low"]);
        world.ui.click(target(world.ui, "Layer 2"));
        return world;
      };

      it("moves the selection to it", () => {
        const { ui, up } = moved();
        expect(ui.editor.getShape("low")!.meta.layerId).toBe(up);
      });

      it("greys out its new layer", () => {
        const { ui } = moved();
        act(() => fake.notify());
        expect(target(ui, "Layer 2").disabled).toBe(true);
      });

      it("offers the layer it left", () => {
        const { ui } = moved();
        act(() => fake.notify());
        expect(target(ui, "Base layer").disabled).toBe(false);
      });
    });
  });

  describe("with a selection spread over more than one layer", () => {
    it("offers every layer", () => {
      expect(targets(selecting(["low", "high"]).ui).map((button) => button.disabled)).toEqual([false, false]);
    });
  });

  describe("when a layer is hidden and has a long name", () => {
    it("says it is hidden, and shortens the name", () => {
      const { ui, up } = sketch();
      controllerFor(ui.editor as never).toggleHidden(up);
      controllerFor(ui.editor as never).rename(up, "A layer with a name much longer than thirty letters");
      fake.selected = ["low"];
      ui.menu();
      expect(labels(ui)[0]).toBe("A layer with a name much longe… (hidden)");
    });
  });

  describe("when there is nothing to offer", () => {
    it("is not there with nothing selected", () => {
      const { ui } = sketch();
      ui.menu();
      expect(submenu(ui)).toBeNull();
    });

    it("is not there when read-only", () => {
      const { ui } = sketch();
      fake.selected = ["low"];
      readonly.on = true;
      ui.menu();
      expect(submenu(ui)).toBeNull();
    });

    it("is not there without the layer UI", () => {
      const { ui } = sketch();
      fake.selected = ["low"];
      ui.menu(false);
      expect(submenu(ui)).toBeNull();
    });

    it("leaves tldraw's menu there without the layer UI", () => {
      const { ui } = sketch();
      fake.selected = ["low"];
      ui.menu(false);
      expect(ui.el.querySelector("[data-item='tldraw-edit']")).not.toBeNull();
    });

    it("is not there in a sketch with only the Base layer", () => {
      const ui = harness();
      ui.editor.addShape("only");
      fake.selected = ["only"];
      ui.menu();
      expect(submenu(ui)).toBeNull();
    });
  });
});

describe("The shapes on a layer", () => {
  const expandButton = (ui: Harness, name: string) => ui.row(name).querySelector<HTMLButtonElement>(".ac-layer-expand")!;
  const shapeList = (ui: Harness, name: string) => {
    const id = expandButton(ui, name).getAttribute("aria-controls");
    return id ? document.getElementById(id) : null;
  };
  const listed = (ui: Harness, name: string) => [...(shapeList(ui, name)?.querySelectorAll<HTMLButtonElement>(".ac-layer-shape") ?? [])];
  const titles = (ui: Harness, name: string) => listed(ui, name).map((button) => button.querySelector(".ac-layer-shape-title")?.textContent);

  describe("when a layer is opened", () => {
    const populated = () => {
      const ui = harness();
      const up = controllerFor(ui.editor as never).add();
      ui.editor.addShape("plain");
      ui.editor.addShape("labelled", undefined, "Payment gateway");
      ui.editor.addShape("high", up, "Cache");
      ui.open();
      return ui;
    };
    const opened = () => {
      const ui = populated();
      ui.click(expandButton(ui, "Base layer"));
      return ui;
    };

    it("starts closed", () => {
      expect(expandButton(populated(), "Base layer").getAttribute("aria-expanded")).toBe("false");
    });

    it("lists nothing while closed", () => {
      expect(shapeList(populated(), "Base layer")).toBeNull();
    });

    it("says it is expanded", () => {
      expect(expandButton(opened(), "Base layer").getAttribute("aria-expanded")).toBe("true");
    });

    it("labels the list with the layer's name", () => {
      expect(shapeList(opened(), "Base layer")?.getAttribute("aria-label")).toBe("Shapes on Base layer");
    });

    it("lists the shapes top first, by their text or their kind", () => {
      expect(titles(opened(), "Base layer")).toEqual(["Payment gateway", "Rectangle"]);
    });

    it("shows the kind after text, but does not repeat it for a shape named by its kind", () => {
      const ui = opened();
      expect(listed(ui, "Base layer").map((button) => button.querySelector(".ac-layer-shape-kind")?.textContent ?? null)).toEqual(["Rectangle", null]);
    });

    it("leaves other layers closed", () => {
      expect(shapeList(opened(), "Layer 2")).toBeNull();
    });

    it("closes again when pressed again", () => {
      const ui = opened();
      ui.click(expandButton(ui, "Base layer"));
      expect(shapeList(ui, "Base layer")).toBeNull();
    });
  });

  describe("on an empty layer", () => {
    it("cannot be opened", () => {
      const ui = harness();
      ui.open();
      expect(expandButton(ui, "Base layer").disabled).toBe(true);
    });
  });

  describe("when a shape is clicked", () => {
    const clicked = () => {
      const ui = harness();
      ui.editor.addShape("one", undefined, "One");
      ui.editor.addShape("two", undefined, "Two");
      ui.open();
      ui.click(expandButton(ui, "Base layer"));
      const two = () => listed(ui, "Base layer").find((button) => button.textContent?.startsWith("Two"))!;
      return { ui, two };
    };

    it("is not current at first", () => {
      expect(clicked().two().getAttribute("aria-current")).toBeNull();
    });

    it("selects it", () => {
      const { ui, two } = clicked();
      ui.click(two());
      expect(fake.selected).toEqual(["two"]);
    });

    it("asks tldraw to bring it into view", () => {
      const { ui, two } = clicked();
      ui.click(two());
      expect(ui.editor.zoomToSelectionIfOffscreen).toHaveBeenCalledWith(32, { animation: { duration: 320 } });
    });

    it("marks it as current", () => {
      const { ui, two } = clicked();
      ui.click(two());
      expect(two().getAttribute("aria-current")).toBe("true");
    });

    it("marks it as selected", () => {
      const { ui, two } = clicked();
      ui.click(two());
      expect(two().classList.contains("is-selected")).toBe(true);
    });
  });

  describe("on a hidden layer", () => {
    const hidden = () => {
      const ui = harness();
      const up = controllerFor(ui.editor as never).add();
      ui.editor.addShape("high", up, "Cache");
      controllerFor(ui.editor as never).toggleHidden(up);
      ui.open();
      ui.click(expandButton(ui, "Layer 2"));
      return ui;
    };

    it("are listed", () => {
      expect(titles(hidden(), "Layer 2")).toEqual(["Cache"]);
    });

    it("cannot be selected", () => {
      expect(listed(hidden(), "Layer 2")[0].disabled).toBe(true);
    });
  });

  describe("when a shape moves to another layer while both are open", () => {
    const moved = () => {
      const ui = harness();
      const up = controllerFor(ui.editor as never).add();
      ui.editor.addShape("s", undefined, "Moving");
      ui.editor.addShape("t", up, "Staying");
      ui.open();
      ui.click(expandButton(ui, "Base layer"));
      ui.click(expandButton(ui, "Layer 2"));
      fake.selected = ["s"];
      act(() => fake.notify());
      ui.click(ui.row("Layer 2").querySelector(".ac-layer-here"));
      return ui;
    };

    // The order within the layer is the restack's, which this stand-in does not run.
    it("follows it into the other list", () => {
      expect(titles(moved(), "Layer 2").sort()).toEqual(["Moving", "Staying"]);
    });

    it("closes the emptied layer's list", () => {
      expect(shapeList(moved(), "Base layer")).toBeNull();
    });

    it("turns its toggle off", () => {
      expect(expandButton(moved(), "Base layer").disabled).toBe(true);
    });
  });
});
