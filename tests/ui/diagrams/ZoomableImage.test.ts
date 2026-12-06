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
    expect(style()).toEqual(["750px", "translate(-125px, 12.5px)"]);
    expect(view.classList.contains("is-zoomed")).toBe(true);
    click(button("reset"));
    expect(style()).toEqual(FITTED);
    for (let i = 0; i < 10 && !button("in").disabled; i++) click(button("in"));
    expect(style()[0]).toBe("1500px");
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
    expect(style()).toEqual(["750px", "translate(-125px, 12.5px)"]);
    key("ArrowRight");
    expect(style()[1]).toBe("translate(-165px, 12.5px)");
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

  it("zooms from where the fitted image is drawn, centred, so the middle stays in the middle", () => {
    // 500 by 2000 in a 500 by 400 view is shown 100 wide and 400 tall, centred (left edge at 200).
    const tall = setup({ width: 500, height: 2000 });
    tall.mouse("dblclick", 250, 200);
    expect(tall.style()).toEqual(["200px", "translate(150px, -200px)"]);
    tall.mouse("dblclick", 250, 200);
    expect(tall.style()).toEqual(FITTED);
    // A wide one, 2000 by 100, is shown 500 by 25, centred (top edge at 187.5).
    const wide = setup({ width: 2000, height: 100 });
    wide.mouse("dblclick", 250, 200);
    expect(wide.style()).toEqual(["1000px", "translate(-250px, 175px)"]);
  });

  it("ignores zoom for an image with no natural size", () => {
    const { button, style } = setup({ width: 0, height: 0 });
    click(button("in"));
    expect(style()).toEqual(FITTED);
  });

  it("zooms from the size the image is shown at, however its size compares with the view", () => {
    // Fitted, the image fills the view as large as it can be without being cropped, small or large.
    const small = setup({ width: 100, height: 50 });
    click(small.button("in"));
    expect(small.style()[0]).toBe("750px");

    // A short, wide view: 1000 by 500 is shown 200 wide, so one step in is 300.
    const short = setup();
    define(short.view, { clientWidth: 500, clientHeight: 100 });
    click(short.button("in"));
    expect(short.style()[0]).toBe("300px");
    click(short.button("out"));
    expect(short.style()).toEqual(FITTED);
  });

  it("fills the view when fitted, by a class the styles act on, and leaves that class while zoomed", () => {
    const { view, button } = setup();
    expect(view.classList.contains("is-zoomed")).toBe(false);
    click(button("in"));
    expect(view.classList.contains("is-zoomed")).toBe(true);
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
