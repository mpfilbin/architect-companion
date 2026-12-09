// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { TLDRAW_STYLE_ID, acquireTldrawCss, releaseTldrawCss, removeTldrawCss } from "../../src/services/tldraw-css";

const style = (doc: Document = document) => doc.getElementById(TLDRAW_STYLE_ID);
const popoutDocument = () => document.implementation.createHTMLDocument("popout");

describe("Injecting tldraw's CSS", () => {
  afterEach(() => removeTldrawCss());

  it("uses the style id ac-tldraw-css", () => {
    expect(TLDRAW_STYLE_ID).toBe("ac-tldraw-css");
  });

  describe("when two sketches are mounted", () => {
    it("injects one style tag", () => {
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}");
      expect(document.querySelectorAll(`#${TLDRAW_STYLE_ID}`)).toHaveLength(1);
    });

    it("fills it with the CSS", () => {
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}");
      expect(style()?.textContent).toBe(".tl-x{}");
    });

    it("keeps it after the first is released", () => {
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}");
      releaseTldrawCss();
      expect(style()).not.toBeNull();
    });

    it("removes it after the last is released", () => {
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}");
      releaseTldrawCss();
      releaseTldrawCss();
      expect(style()).toBeNull();
    });
  });

  describe("when a sketch is also mounted in a popped-out window", () => {
    it("gives the popped-out document its own style tag", () => {
      const popout = popoutDocument();
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}", popout);
      expect(style(popout)?.textContent).toBe(".tl-x{}");
    });

    it("removes the main document's tag when its own count reaches zero", () => {
      const popout = popoutDocument();
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}", popout);
      releaseTldrawCss();
      expect(style()).toBeNull();
    });

    it("keeps the popped-out tag when only the main document releases", () => {
      const popout = popoutDocument();
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}", popout);
      releaseTldrawCss();
      expect(style(popout)).not.toBeNull();
    });

    it("removes the popped-out tag when it releases", () => {
      const popout = popoutDocument();
      acquireTldrawCss(".tl-x{}", popout);
      releaseTldrawCss(popout);
      expect(style(popout)).toBeNull();
    });
  });

  describe("when the CSS is removed with no document", () => {
    it("clears every document that has it", () => {
      const popout = popoutDocument();
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}", popout);
      removeTldrawCss();
      expect([style(), style(popout)]).toEqual([null, null]);
    });
  });

  describe("when the CSS is removed while sketches are still mounted", () => {
    it("clears it regardless of the count", () => {
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}");
      removeTldrawCss();
      expect(style()).toBeNull();
    });

    it("injects again, with the new CSS, the next time one mounts", () => {
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}");
      removeTldrawCss();
      acquireTldrawCss(".tl-y{}");
      expect(style()?.textContent).toBe(".tl-y{}");
    });
  });
});
