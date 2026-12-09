// @vitest-environment jsdom
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

import { LayersButton, LayersPanel, LayersProvider, SketchContextMenu } from "../../../src/ui/sketches/react/Layers";
import { controllerFor } from "../../../src/ui/sketches/react/layer-controller";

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

let el: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  focusMode.on = false;
  readonly.on = false;
  fake.selected = [];
  (fake as { editor?: unknown }).editor = makeEditor();
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

const editor = () => (fake as unknown as { editor: ReturnType<typeof makeEditor> }).editor;
const show = (enabled = true) =>
  act(() => root.render(createElement(LayersProvider, { enabled, children: createElement(Fragment, null, createElement(LayersButton), createElement(LayersPanel)) })));
const toggle = () => el.querySelector<HTMLButtonElement>(".ac-layers-toggle")!;
const open = () => {
  show();
  act(() => void toggle().click());
};
const rows = () => [...el.querySelectorAll<HTMLElement>(".ac-layer-row")];
const names = () => rows().map((row) => row.querySelector(".ac-layer-name")?.textContent);
const click = (target: Element | null) => act(() => void (target as HTMLElement).click());
const row = (name: string) => rows().find((r) => r.querySelector(".ac-layer-name")?.textContent === name)!;
const type = (input: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
const key = (target: Element, name: string) => act(() => void target.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })));

describe("the Layers button", () => {
  it("is absent where the editor has no layer UI, as in the hidden export", () => {
    show(false);
    expect(el.querySelector(".ac-layers-toggle, .ac-layers-panel")).toBeNull();
  });

  it("opens and closes the panel, and names itself for assistive technology", () => {
    show();
    expect(toggle().getAttribute("aria-label")).toBe("Layers");
    expect(toggle().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelector(".ac-layers-panel")).toBeNull();
    click(toggle());
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    expect(el.querySelector(".ac-layers-panel")).not.toBeNull();
    click(toggle());
    expect(el.querySelector(".ac-layers-panel")).toBeNull();
  });

  it("hides the panel in focus mode, with the rest of tldraw's UI", () => {
    open();
    expect(el.querySelector(".ac-layers-panel")).not.toBeNull();
    focusMode.on = true;
    show();
    expect(el.querySelector(".ac-layers-panel")).toBeNull();
  });
});

describe("the layer list", () => {
  it("starts with the Base layer alone, active, with no delete button and the Move up and down buttons disabled", () => {
    open();
    expect(names()).toEqual(["Base layer"]);
    expect(rows()[0].classList.contains("is-active")).toBe(true);
    expect(el.querySelector(".ac-layer-delete")).toBeNull();
    expect(el.querySelector<HTMLButtonElement>(".ac-layer-up")!.disabled).toBe(true);
    expect(el.querySelector<HTMLButtonElement>(".ac-layer-down")!.disabled).toBe(true);
  });

  it("adds a layer on top, makes it active, and puts its name in edit mode", () => {
    open();
    click(el.querySelector(".ac-layer-add"));
    expect(names()).toEqual([undefined, "Base layer"]); // the new row is showing a name input, not the name
    const input = el.querySelector<HTMLInputElement>(".ac-layer-name-input")!;
    expect(input.value).toBe("Layer 2");
    expect(rows()[0].classList.contains("is-active")).toBe(true);
    expect(rows()[1].classList.contains("is-active")).toBe(false);
  });

  it("lists layers as they draw: the top layer first", () => {
    open();
    click(el.querySelector(".ac-layer-add"));
    key(el.querySelector(".ac-layer-name-input")!, "Enter");
    click(el.querySelector(".ac-layer-add"));
    key(el.querySelector(".ac-layer-name-input")!, "Enter");
    expect(names()).toEqual(["Layer 3", "Layer 2", "Base layer"]);
  });

  it("renames with Enter or by leaving the box, cancels with Escape, and refuses a blank name", () => {
    open();
    click(el.querySelector(".ac-layer-rename"));
    let input = el.querySelector<HTMLInputElement>(".ac-layer-name-input")!;
    expect(input.value).toBe("Base layer");
    type(input, "Floor plan");
    key(input, "Enter");
    expect(names()).toEqual(["Floor plan"]);

    click(el.querySelector(".ac-layer-rename"));
    input = el.querySelector<HTMLInputElement>(".ac-layer-name-input")!;
    type(input, "Discarded");
    key(input, "Escape");
    expect(names()).toEqual(["Floor plan"]);

    click(el.querySelector(".ac-layer-rename"));
    input = el.querySelector<HTMLInputElement>(".ac-layer-name-input")!;
    type(input, "   ");
    key(input, "Enter");
    expect(names()).toEqual(["Floor plan"]);
  });

  it("marks the name box red while it is blank, and plain again once there is a name", () => {
    open();
    click(el.querySelector(".ac-layer-rename"));
    const input = el.querySelector<HTMLInputElement>(".ac-layer-name-input")!;
    expect(input.classList.contains("ac-invalid")).toBe(false);
    expect(input.getAttribute("aria-invalid")).toBe("false");
    type(input, "  ");
    expect(input.classList.contains("ac-invalid")).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    type(input, "Floor plan");
    expect(input.classList.contains("ac-invalid")).toBe(false);
    expect(input.getAttribute("aria-invalid")).toBe("false");
  });

  it("renames on a double-click of the name, which starts from the current name", () => {
    open();
    act(() => void el.querySelector(".ac-layer-name")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    expect(el.querySelector<HTMLInputElement>(".ac-layer-name-input")!.value).toBe("Base layer");
  });

  it("makes a clicked layer active", () => {
    open();
    click(el.querySelector(".ac-layer-add"));
    key(el.querySelector(".ac-layer-name-input")!, "Enter");
    click(row("Base layer").querySelector(".ac-layer-name"));
    expect(row("Base layer").classList.contains("is-active")).toBe(true);
    expect(row("Layer 2").classList.contains("is-active")).toBe(false);
    expect(controllerFor(editor() as never).activeId()).toBe("base");
  });

  it("shows and hides a layer from its eye, saying so to assistive technology", () => {
    open();
    const eye = () => el.querySelector<HTMLButtonElement>(".ac-layer-eye")!;
    expect(eye().getAttribute("aria-label")).toBe("Hide Base layer");
    click(eye());
    expect(eye().getAttribute("aria-label")).toBe("Show Base layer");
    expect(rows()[0].classList.contains("is-hidden")).toBe(true);
    click(eye());
    expect(rows()[0].classList.contains("is-hidden")).toBe(false);
  });

  it("moves a layer up or down, and disables the buttons at the ends", () => {
    open();
    click(el.querySelector(".ac-layer-add"));
    key(el.querySelector(".ac-layer-name-input")!, "Enter");
    expect(row("Layer 2").querySelector<HTMLButtonElement>(".ac-layer-up")!.disabled).toBe(true);
    expect(row("Base layer").querySelector<HTMLButtonElement>(".ac-layer-down")!.disabled).toBe(true);
    click(row("Base layer").querySelector(".ac-layer-up"));
    expect(names()).toEqual(["Base layer", "Layer 2"]);
    click(row("Base layer").querySelector(".ac-layer-down"));
    expect(names()).toEqual(["Layer 2", "Base layer"]);
  });

  it("shows how many shapes each layer holds", () => {
    editor().addShape("s1");
    editor().addShape("s2");
    open();
    click(el.querySelector(".ac-layer-add"));
    key(el.querySelector(".ac-layer-name-input")!, "Enter");
    expect(row("Base layer").querySelector(".ac-layer-count")!.textContent).toBe("2");
    expect(row("Layer 2").querySelector(".ac-layer-count")!.textContent).toBe("0");
    expect(row("Base layer").querySelector(".ac-layer-count")!.getAttribute("aria-label")).toBe("2 shapes");
  });

  it("moves the selection to a layer, and only offers it when something is selected", () => {
    editor().addShape("s1");
    open();
    click(el.querySelector(".ac-layer-add"));
    key(el.querySelector(".ac-layer-name-input")!, "Enter");
    const here = () => row("Layer 2").querySelector<HTMLButtonElement>(".ac-layer-here")!;
    expect(here().disabled).toBe(true);
    fake.selected = ["s1"];
    act(() => fake.notify());
    expect(here().disabled).toBe(false);
    click(here());
    expect(row("Layer 2").querySelector(".ac-layer-count")!.textContent).toBe("1");
    expect(row("Base layer").querySelector(".ac-layer-count")!.textContent).toBe("0");
  });
});

describe("deleting a layer", () => {
  function withLayer(shapes: number) {
    open();
    click(el.querySelector(".ac-layer-add"));
    key(el.querySelector(".ac-layer-name-input")!, "Enter");
    const id = controllerFor(editor() as never).activeId();
    for (let i = 0; i < shapes; i++) editor().addShape(`s${i}`, id);
    show();
  }

  it("asks first, saying how many shapes go with it, and does nothing on Cancel", () => {
    withLayer(2);
    click(row("Layer 2").querySelector(".ac-layer-delete"));
    expect(el.querySelector(".ac-layer-confirm")!.textContent).toBe("Delete Layer 2 and its 2 shapes?");
    click(el.querySelector(".ac-layer-confirm-cancel"));
    expect(names()).toEqual(["Layer 2", "Base layer"]);
    expect(editor().shapes()).toHaveLength(2);
  });

  it("deletes the layer and its shapes on confirming, and the Base layer becomes active", () => {
    withLayer(2);
    click(row("Layer 2").querySelector(".ac-layer-delete"));
    click(el.querySelector(".ac-layer-confirm-delete"));
    expect(names()).toEqual(["Base layer"]);
    expect(editor().shapes()).toHaveLength(0);
    expect(rows()[0].classList.contains("is-active")).toBe(true);
  });

  it("uses the singular for one shape, and does not mention shapes for an empty layer", () => {
    withLayer(1);
    click(row("Layer 2").querySelector(".ac-layer-delete"));
    expect(el.querySelector(".ac-layer-confirm")!.textContent).toBe("Delete Layer 2 and its 1 shape?");
    click(el.querySelector(".ac-layer-confirm-cancel"));
    withLayerEmpty();
  });

  function withLayerEmpty() {
    editor().deleteShapes(editor().shapes().map((s) => s.id));
    show();
    click(row("Layer 2").querySelector(".ac-layer-delete"));
    expect(el.querySelector(".ac-layer-confirm")!.textContent).toBe("Delete Layer 2?");
  }
});

describe("keyboard", () => {
  it("keeps Escape inside the panel, where tldraw would take it to cancel on the canvas", () => {
    open();
    const outside = vi.fn();
    document.body.addEventListener("keydown", outside);
    click(el.querySelector(".ac-layer-rename"));
    key(el.querySelector(".ac-layer-name-input")!, "Escape");
    expect(outside).not.toHaveBeenCalled();
    key(el.querySelector(".ac-layer-name")!, "a");
    expect(outside).toHaveBeenCalledTimes(1);
    document.body.removeEventListener("keydown", outside);
  });
});

describe("Move to layer, in the canvas's context menu", () => {
  const menu = (enabled = true) => act(() => root.render(createElement(LayersProvider, { enabled, children: createElement(SketchContextMenu) })));
  const submenu = () => el.querySelector<HTMLElement>("[data-submenu='ac-move-to-layer']");
  const targets = () => [...el.querySelectorAll<HTMLButtonElement>("[data-group='ac-layer-targets'] button")];
  const labels = () => targets().map((button) => button.textContent);
  const target = (label: string) => targets().find((button) => button.textContent === label)!;
  /** A sketch with a second layer and a shape on each layer. */
  const sketch = () => {
    const up = controllerFor(editor() as never).add();
    editor().addShape("low");
    editor().addShape("high", up);
    return up;
  };

  it("comes before tldraw's own entries, which are left as they are", () => {
    sketch();
    fake.selected = ["low"];
    menu();
    expect(submenu()?.getAttribute("aria-label")).toBe("Move to layer");
    const order = [...el.querySelectorAll("[data-submenu], [data-item='tldraw-edit']")].map((node) => node.getAttribute("data-submenu") ?? node.getAttribute("data-item"));
    expect(order).toEqual(["ac-move-to-layer", "tldraw-edit"]);
  });

  it("lists the layers top first, greys out the one the selection is on, and moves the selection on a click", () => {
    const up = sketch();
    fake.selected = ["low"];
    menu();
    expect(labels()).toEqual(["Layer 2", "Base layer"]);
    expect(target("Base layer").disabled).toBe(true);
    expect(target("Layer 2").disabled).toBe(false);
    click(target("Layer 2"));
    expect(editor().getShape("low")!.meta.layerId).toBe(up);
    act(() => fake.notify());
    expect(target("Layer 2").disabled).toBe(true);
    expect(target("Base layer").disabled).toBe(false);
  });

  it("offers every layer when the selection is spread over more than one", () => {
    sketch();
    fake.selected = ["low", "high"];
    menu();
    expect(targets().map((button) => button.disabled)).toEqual([false, false]);
  });

  it("says when a layer is hidden, and shortens a long name", () => {
    const up = sketch();
    controllerFor(editor() as never).toggleHidden(up);
    controllerFor(editor() as never).rename(up, "A layer with a name much longer than thirty letters");
    fake.selected = ["low"];
    menu();
    expect(labels()[0]).toBe("A layer with a name much longe… (hidden)");
  });

  it("is not there with nothing to move, only one layer, read-only, or no layer UI", () => {
    sketch();
    menu();
    expect(submenu()).toBeNull(); // nothing selected
    fake.selected = ["low"];
    readonly.on = true;
    menu();
    expect(submenu()).toBeNull();
    readonly.on = false;
    menu(false);
    expect(submenu()).toBeNull();
    expect(el.querySelector("[data-item='tldraw-edit']")).not.toBeNull(); // tldraw's menu is still there
  });

  it("is not there in a sketch with only the Base layer", () => {
    editor().addShape("only");
    fake.selected = ["only"];
    menu();
    expect(submenu()).toBeNull();
  });
});

describe("the shapes on a layer", () => {
  const expandButton = (name: string) => row(name).querySelector<HTMLButtonElement>(".ac-layer-expand")!;
  const shapeList = (name: string) => {
    const id = expandButton(name).getAttribute("aria-controls");
    return id ? document.getElementById(id) : null;
  };
  const listed = (name: string) => [...(shapeList(name)?.querySelectorAll<HTMLButtonElement>(".ac-layer-shape") ?? [])];
  const titles = (name: string) => listed(name).map((button) => button.querySelector(".ac-layer-shape-title")?.textContent);

  it("are listed under a layer when it is opened, top first, by their text or their kind", () => {
    const up = controllerFor(editor() as never).add();
    editor().addShape("plain");
    editor().addShape("labelled", undefined, "Payment gateway");
    editor().addShape("high", up, "Cache");
    open();
    expect(expandButton("Base layer").getAttribute("aria-expanded")).toBe("false");
    expect(shapeList("Base layer")).toBeNull();
    click(expandButton("Base layer"));
    expect(expandButton("Base layer").getAttribute("aria-expanded")).toBe("true");
    expect(shapeList("Base layer")?.getAttribute("aria-label")).toBe("Shapes on Base layer");
    expect(titles("Base layer")).toEqual(["Payment gateway", "Rectangle"]);
    // The kind follows text; a shape named by its kind does not repeat it.
    expect(listed("Base layer").map((button) => button.querySelector(".ac-layer-shape-kind")?.textContent ?? null)).toEqual(["Rectangle", null]);
    expect(shapeList("Layer 2")).toBeNull();
    click(expandButton("Base layer"));
    expect(shapeList("Base layer")).toBeNull();
  });

  it("cannot be opened on an empty layer", () => {
    open();
    expect(expandButton("Base layer").disabled).toBe(true);
  });

  it("selects a shape on a click, asks tldraw to bring it into view, and shows which are selected", () => {
    editor().addShape("one", undefined, "One");
    editor().addShape("two", undefined, "Two");
    open();
    click(expandButton("Base layer"));
    const two = () => listed("Base layer").find((button) => button.textContent?.startsWith("Two"))!;
    expect(two().getAttribute("aria-current")).toBeNull();
    click(two());
    expect(fake.selected).toEqual(["two"]);
    expect(editor().zoomToSelectionIfOffscreen).toHaveBeenCalledWith(32, { animation: { duration: 320 } });
    expect(two().getAttribute("aria-current")).toBe("true");
    expect(two().classList.contains("is-selected")).toBe(true);
  });

  it("lists a hidden layer's shapes without letting them be selected", () => {
    const up = controllerFor(editor() as never).add();
    editor().addShape("high", up, "Cache");
    controllerFor(editor() as never).toggleHidden(up);
    open();
    click(expandButton("Layer 2"));
    expect(titles("Layer 2")).toEqual(["Cache"]);
    expect(listed("Layer 2")[0].disabled).toBe(true);
  });

  it("follows a shape that moves to another layer, while both are open", () => {
    const up = controllerFor(editor() as never).add();
    editor().addShape("s", undefined, "Moving");
    editor().addShape("t", up, "Staying");
    open();
    click(expandButton("Base layer"));
    click(expandButton("Layer 2"));
    fake.selected = ["s"];
    act(() => fake.notify());
    click(row("Layer 2").querySelector(".ac-layer-here"));
    // The order within the layer is the restack's, which this stand-in does not run.
    expect(titles("Layer 2").sort()).toEqual(["Moving", "Staying"]);
    // The Base layer is empty now: its list closes, and its toggle is off.
    expect(shapeList("Base layer")).toBeNull();
    expect(expandButton("Base layer").disabled).toBe(true);
  });
});
