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

import { SketchMainMenu, SketchMenuProvider, type SketchMenuActions } from "../../../src/infrastructure/tldraw/SketchMenu";

describe("The sketch's menu", () => {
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
  const press = (item: string) => act(() => void el.querySelector<HTMLButtonElement>(`[data-item="${item}"]`)!.click());

  describe("when it has actions", () => {
    it("has Export and Delete entries", () => {
      show({ onExport: vi.fn(), onDelete: vi.fn() });
      expect([...el.querySelectorAll("[data-item]")].map((item) => [item.getAttribute("data-item"), item.textContent])).toEqual([["ac-export", "Export…"], ["ac-delete", "Delete sketch…"]]);
    });

    it("puts them before tldraw's own entries", () => {
      show({ onExport: vi.fn(), onDelete: vi.fn() });
      expect([...el.querySelector("[data-menu=main]")!.children].map((child) => child.getAttribute("data-group") ?? child.getAttribute("data-menu"))).toEqual(["ac-sketch", "default-content"]);
    });

    it("calls the export action for Export", () => {
      const actions = { onExport: vi.fn(), onDelete: vi.fn() };
      show(actions);
      press("ac-export");
      expect(actions.onExport).toHaveBeenCalledTimes(1);
    });

    it("does not call the delete action for Export", () => {
      const actions = { onExport: vi.fn(), onDelete: vi.fn() };
      show(actions);
      press("ac-export");
      expect(actions.onDelete).not.toHaveBeenCalled();
    });

    it("calls the delete action for Delete", () => {
      const actions = { onExport: vi.fn(), onDelete: vi.fn() };
      show(actions);
      press("ac-delete");
      expect(actions.onDelete).toHaveBeenCalledTimes(1);
    });
  });

  describe("when it has no actions", () => {
    it("adds nothing", () => {
      show();
      expect(el.querySelector("[data-item], [data-group]")).toBeNull();
    });

    it("leaves tldraw's menu as it is", () => {
      show();
      expect(el.querySelector("[data-menu=default-content]")).not.toBeNull();
    });
  });
});
