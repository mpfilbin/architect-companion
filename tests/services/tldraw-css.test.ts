// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { TLDRAW_STYLE_ID, acquireTldrawCss, releaseTldrawCss, removeTldrawCss } from "../../src/services/tldraw-css";

afterEach(() => removeTldrawCss());

const style = () => document.getElementById(TLDRAW_STYLE_ID);

describe("tldraw CSS injection", () => {
  it("injects once while any sketch is mounted, and removes it after the last", () => {
    expect(TLDRAW_STYLE_ID).toBe("ac-tldraw-css");
    acquireTldrawCss(".tl-x{}");
    acquireTldrawCss(".tl-x{}");
    expect(document.querySelectorAll(`#${TLDRAW_STYLE_ID}`)).toHaveLength(1);
    expect(style()?.textContent).toBe(".tl-x{}");
    releaseTldrawCss();
    expect(style()).not.toBeNull();
    releaseTldrawCss();
    expect(style()).toBeNull();
  });

  it("keeps a count and a style tag for each document, as a popped-out window has its own", () => {
    const popout = document.implementation.createHTMLDocument("popout");
    acquireTldrawCss(".tl-x{}");
    acquireTldrawCss(".tl-x{}", popout);
    expect(popout.getElementById(TLDRAW_STYLE_ID)?.textContent).toBe(".tl-x{}");
    releaseTldrawCss();
    expect(style()).toBeNull();
    expect(popout.getElementById(TLDRAW_STYLE_ID)).not.toBeNull();
    releaseTldrawCss(popout);
    expect(popout.getElementById(TLDRAW_STYLE_ID)).toBeNull();
  });

  it("removeTldrawCss with no document clears every document that has it", () => {
    const popout = document.implementation.createHTMLDocument("popout");
    acquireTldrawCss(".tl-x{}");
    acquireTldrawCss(".tl-x{}", popout);
    removeTldrawCss();
    expect(style()).toBeNull();
    expect(popout.getElementById(TLDRAW_STYLE_ID)).toBeNull();
  });

  it("removeTldrawCss clears it regardless of the count", () => {
    acquireTldrawCss(".tl-x{}");
    acquireTldrawCss(".tl-x{}");
    removeTldrawCss();
    expect(style()).toBeNull();
    acquireTldrawCss(".tl-y{}");
    expect(style()?.textContent).toBe(".tl-y{}");
  });
});
