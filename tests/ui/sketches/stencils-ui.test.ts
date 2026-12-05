// @vitest-environment jsdom
import { act, createElement, Fragment } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const focusMode = vi.hoisted(() => ({ on: false }));
vi.mock("tldraw", async () => {
  const { createElement } = await import("react");
  return {
    useEditor: () => ({ getInstanceState: () => ({ isFocusMode: focusMode.on }) }),
    useValue: (_name: string, read: () => unknown) => read(),
    TldrawUiToolbarButton: ({ type: _type, ...props }: { type: string }) => createElement("button", props),
    DefaultToolbar: ({ children, ...limits }: { children: unknown }) => createElement("div", { "data-toolbar": JSON.stringify(limits) }, children as never),
    DefaultToolbarContent: () => createElement("button", { "data-tool": "select" }),
  };
});

import { StencilsPanel, StencilsProvider, StencilsToolbar, type MountStencilPanel } from "../../../src/ui/sketches/react/Stencils";

let el: HTMLDivElement;
let root: Root;
const teardown = vi.fn();
const mountPanel = vi.fn((target: HTMLElement) => {
  target.innerHTML = "<input>";
  return teardown;
});

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  focusMode.on = false;
  vi.clearAllMocks();
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.unstubAllGlobals();
});

const show = (mount?: MountStencilPanel) =>
  act(() => root.render(createElement(StencilsProvider, { mountPanel: mount, children: createElement(Fragment, null, createElement(StencilsToolbar), createElement(StencilsPanel)) })));
const toggle = () => el.querySelector<HTMLButtonElement>(".ac-stencils-toggle")!;
const click = () => act(() => void toggle().click());
const slot = () => el.querySelector<HTMLElement>(".ac-stencil-slot");

describe("stencils inside the editor", () => {
  it("shows nothing when there is no panel to fill, as in the hidden export", () => {
    show();
    expect(el.querySelector(".ac-stencils-toggle, .ac-stencil-slot")).toBeNull();
  });

  it("opens the panel from the button, and tears it down on closing", () => {
    show(mountPanel);
    expect(toggle().getAttribute("aria-label")).toBe("Stencils");
    expect(toggle().querySelector("svg")?.getAttribute("aria-hidden")).toBe("true"); // the label names the button
    expect(slot()).toBeNull();
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
    click();
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    expect(mountPanel).toHaveBeenCalledTimes(1);
    expect(mountPanel).toHaveBeenCalledWith(slot());
    show(mountPanel); // a re-render keeps the same panel
    expect(mountPanel).toHaveBeenCalledTimes(1);
    click();
    expect(slot()).toBeNull();
    expect(teardown).toHaveBeenCalledTimes(1);
  });

  it("puts the button first in tldraw's toolbar, outside the buttons that get number keys", () => {
    show(mountPanel);
    const toolbar = el.querySelector<HTMLElement>("[data-toolbar]")!;
    expect([...toolbar.children].map((child) => child.tagName)).toEqual(["DIV", "BUTTON"]);
    expect(toolbar.firstElementChild!.contains(toggle())).toBe(true);
    expect(JSON.parse(toolbar.dataset.toolbar!)).toEqual({ maxItems: 9, maxSizePx: 510 });
  });

  it("tears the panel down with the editor", () => {
    show(mountPanel);
    click();
    act(() => root.unmount());
    expect(teardown).toHaveBeenCalledTimes(1);
  });

  it("hides the panel in focus mode", () => {
    show(mountPanel);
    click();
    focusMode.on = true;
    show(mountPanel);
    expect(slot()).toBeNull();
    expect(teardown).toHaveBeenCalledTimes(1);
  });

  it("keeps Escape inside the panel, and lets other keys through", () => {
    show(mountPanel);
    click();
    const heard: string[] = [];
    el.addEventListener("keydown", (event) => heard.push(event.key));
    for (const key of ["Escape", "a"]) slot()!.querySelector("input")!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    expect(heard).toEqual(["a"]);
  });
});
