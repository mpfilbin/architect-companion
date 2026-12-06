// @vitest-environment jsdom
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("tldraw", async () => {
  const { createElement } = await import("react");
  return {
    DefaultMainMenu: ({ children }: { children: unknown }) => createElement("div", { "data-menu": "main" }, children as never),
    DefaultMainMenuContent: () => createElement("div", { "data-menu": "default-content" }),
    TldrawUiMenuGroup: ({ id, children }: { id: string; children: unknown }) => createElement("section", { "data-group": id }, children as never),
    TldrawUiMenuItem: ({ id, label, onSelect }: { id: string; label: string; onSelect(): void }) => createElement("button", { "data-item": id, onClick: () => onSelect() }, label),
  };
});

import { SketchMainMenu, SketchMenuProvider, type SketchMenuActions } from "../../../src/ui/sketches/react/SketchMenu";

let el: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

const show = (actions?: SketchMenuActions) => act(() => root.render(createElement(SketchMenuProvider, { actions, children: createElement(Fragment, null, createElement(SketchMainMenu)) })));

describe("the sketch's menu", () => {
  it("puts Export and Delete before tldraw's own entries", () => {
    show({ onExport: vi.fn(), onDelete: vi.fn() });
    const items = [...el.querySelectorAll("[data-item]")].map((item) => [item.getAttribute("data-item"), item.textContent]);
    expect(items).toEqual([["ac-export", "Export…"], ["ac-delete", "Delete sketch…"]]);
    const children = [...el.querySelector("[data-menu=main]")!.children].map((child) => child.getAttribute("data-group") ?? child.getAttribute("data-menu"));
    expect(children).toEqual(["ac-sketch", "default-content"]);
  });

  it("calls the actions it was given", () => {
    const actions = { onExport: vi.fn(), onDelete: vi.fn() };
    show(actions);
    act(() => void el.querySelector<HTMLButtonElement>('[data-item="ac-export"]')!.click());
    expect([actions.onExport.mock.calls.length, actions.onDelete.mock.calls.length]).toEqual([1, 0]);
    act(() => void el.querySelector<HTMLButtonElement>('[data-item="ac-delete"]')!.click());
    expect([actions.onExport.mock.calls.length, actions.onDelete.mock.calls.length]).toEqual([1, 1]);
  });

  it("adds nothing without actions, leaving tldraw's menu as it is", () => {
    show();
    expect(el.querySelector("[data-item], [data-group]")).toBeNull();
    expect(el.querySelector("[data-menu=default-content]")).not.toBeNull();
  });
});
