// @vitest-environment jsdom
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ZoomableImage from "../../../src/ui/diagrams/ZoomableImage.svelte";
import { click, render } from "../../support/svelte";

let resized: () => void = () => {};
beforeEach(() => vi.stubGlobal("ResizeObserver", class { constructor(callback: () => void) { resized = callback; } observe() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

const define = (el: Element, values: Record<string, number>) => {
  for (const [key, value] of Object.entries(values)) Object.defineProperty(el, key, { value, writable: true, configurable: true });
};

function setup(natural = { width: 1000, height: 500 }) {
  const target = render(ZoomableImage, { src: "data:image/svg+xml;base64,AA==", alt: "Rendered diagram" });
  const view = target.querySelector<HTMLElement>(".ac-zoom-view")!;
  const img = target.querySelector<HTMLImageElement>("img.ac-diagram-image")!;
  define(view, { clientWidth: 500, clientHeight: 400, offsetWidth: 500, offsetHeight: 400, scrollTop: 0, scrollLeft: 0 });
  define(img, { naturalWidth: natural.width, naturalHeight: natural.height });
  const button = (name: string) => target.querySelector<HTMLButtonElement>(`.ac-zoom-${name}`)!;
  const send = (event: Event) => { view.dispatchEvent(event); flushSync(); return event; };
  const mouse = (type: string, clientX = 0, clientY = 0) => send(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true, cancelable: true }));
  const wheel = (init: WheelEventInit) => send(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }));
  const key = (name: string, init: KeyboardEventInit = {}) => send(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
  // jsdom's CSS serializer drops a zero second argument: translate(-125px, 0px) reads back as translate(-125px).
  const style = () => [img.style.width, img.style.transform.replace(/^translate\(([^,)]+)\)$/, "translate($1, 0px)")];
  return { view, img, button, mouse, wheel, key, style };
}

const FITTED = ["", ""];

describe("ZoomableImage", () => {
  it("starts fitted and zooms with the buttons, about the middle", () => {
    const { view, button, style } = setup();
    expect(style()).toEqual(FITTED);
    expect(button("out").disabled).toBe(true);
    expect(button("reset").disabled).toBe(true);
    click(button("in"));
    expect(style()).toEqual(["750px", "translate(-125px, 0px)"]);
    expect(view.classList.contains("is-zoomed")).toBe(true);
    click(button("reset"));
    expect(style()).toEqual(FITTED);
    for (let i = 0; i < 10 && !button("in").disabled; i++) click(button("in"));
    expect(style()[0]).toBe("3000px");
    expect(button("in").disabled).toBe(true);
  });

  it("toggles on double-click", () => {
    const { mouse, style } = setup();
    mouse("dblclick");
    expect(style()).toEqual(["1000px", "translate(0px, 0px)"]);
    mouse("dblclick");
    expect(style()).toEqual(FITTED);
  });

  it("zooms on Ctrl or Command scroll, never on a plain scroll", () => {
    const { wheel, style } = setup();
    expect(wheel({ deltaY: -100 }).defaultPrevented).toBe(false);
    expect(style()).toEqual(FITTED);
    expect(wheel({ deltaY: -100, ctrlKey: true }).defaultPrevented).toBe(true);
    expect(parseFloat(style()[0])).toBeGreaterThan(500);
    wheel({ deltaY: 100, metaKey: true });
    expect(style()).toEqual(FITTED);
  });

  it("drags only while zoomed, and not out of view", () => {
    const { mouse, style } = setup();
    mouse("pointerdown", 100, 100);
    mouse("pointermove", 60, 80);
    expect(style()).toEqual(FITTED);
    mouse("pointerup");
    mouse("dblclick");
    mouse("pointerdown", 100, 100);
    mouse("pointermove", 60, 80);
    expect(style()[1]).toBe("translate(-40px, -20px)");
    mouse("pointermove", -9999, -9999);
    expect(style()[1]).toBe("translate(-500px, -100px)");
    mouse("pointerup");
    mouse("pointermove", 500, 500);
    expect(style()[1]).toBe("translate(-500px, -100px)");
  });

  it("works from the keyboard, leaving shortcuts and fitted scrolling alone", () => {
    const { view, key, style } = setup();
    expect(view.getAttribute("tabindex")).toBe("0");
    expect(key("ArrowDown").defaultPrevented).toBe(false);
    expect(key("+", { metaKey: true }).defaultPrevented).toBe(false);
    expect(style()).toEqual(FITTED);
    key("+");
    expect(style()).toEqual(["750px", "translate(-125px, 0px)"]);
    key("ArrowRight");
    expect(style()[1]).toBe("translate(-165px, 0px)");
    key("0");
    expect(style()).toEqual(FITTED);
    key("=");
    key("-");
    expect(style()).toEqual(FITTED);
  });

  it("is a labelled group, so screen readers keep their own navigation", () => {
    const { view } = setup();
    expect(view.getAttribute("role")).toBe("group");
    expect(view.getAttribute("aria-label")).toBe("Diagram preview: plus and minus zoom, 0 resets, arrow keys move");
  });

  it("keeps the point under the pointer when a scrolled, tall diagram is zoomed", () => {
    const { view, mouse, style } = setup({ width: 500, height: 2000 });
    view.scrollTop = 100;
    mouse("dblclick");
    expect(style()).toEqual(["1000px", "translate(0px, -200px)"]);
    expect(view.scrollTop).toBe(0);
  });

  it("ignores zoom for an image with no natural size", () => {
    const { button, style } = setup({ width: 0, height: 0 });
    click(button("in"));
    expect(style()).toEqual(FITTED);
  });

  it("treats the shown size as natural for an SVG that declares none", () => {
    // A browser reports a placeholder size for such an SVG, and shows it at the full width.
    const { img, button, style } = setup({ width: 300, height: 150 });
    define(img, { clientWidth: 500, clientHeight: 250 });
    click(button("in"));
    expect(style()[0]).toBe("750px");
    define(img, { clientWidth: 750, clientHeight: 375 });
    click(button("in"));
    expect(style()[0]).toBe("1125px");
    click(button("out"));
    click(button("out"));
    expect(style()).toEqual(FITTED);
  });

  it("returns to fitted when the pane is resized, but not when only a scrollbar goes", () => {
    const { view, mouse, style } = setup();
    mouse("dblclick");
    define(view, { clientWidth: 515 });
    resized();
    flushSync();
    expect(style()[0]).toBe("1000px");
    define(view, { offsetWidth: 600 });
    resized();
    flushSync();
    expect(style()).toEqual(FITTED);
  });
});
