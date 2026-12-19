// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TLDRAW_STYLE_ID, acquireTldrawCss, releaseTldrawCss, removeTldrawCss } from "../../../src/infrastructure/tldraw/tldraw-css";

const style = (doc: Document = document) => doc.getElementById(TLDRAW_STYLE_ID);
const popoutDocument = () => document.implementation.createHTMLDocument("popout");

describe("Injecting tldraw's CSS", () => {
  afterEach(() => removeTldrawCss());

  describe("Naming the style tag", () => {
    it("uses the id ac-tldraw-css", () => {
      expect(TLDRAW_STYLE_ID).toBe("ac-tldraw-css");
    });
  });

  describe("when two sketches are mounted", () => {
    beforeEach(() => {
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}");
    });

    it("injects one style tag", () => {
      expect(document.querySelectorAll(`#${TLDRAW_STYLE_ID}`)).toHaveLength(1);
    });

    it("fills it with the CSS", () => {
      expect(style()?.textContent).toBe(".tl-x{}");
    });

    describe("when one is released", () => {
      beforeEach(() => releaseTldrawCss());

      it("keeps the tag", () => {
        expect(style()).not.toBeNull();
      });
    });

    describe("when both are released", () => {
      beforeEach(() => {
        releaseTldrawCss();
        releaseTldrawCss();
      });

      it("removes the tag", () => {
        expect(style()).toBeNull();
      });
    });
  });

  describe("when a sketch is also mounted in a popped-out window", () => {
    let popout: Document;

    beforeEach(() => {
      popout = popoutDocument();
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}", popout);
    });

    it("gives the popped-out document its own style tag", () => {
      expect(style(popout)?.textContent).toBe(".tl-x{}");
    });

    describe("when the main document's sketch is released", () => {
      beforeEach(() => releaseTldrawCss());

      it("removes the main document's tag", () => {
        expect(style()).toBeNull();
      });

      it("keeps the popped-out tag", () => {
        expect(style(popout)).not.toBeNull();
      });
    });

    describe("when the popped-out sketch is released", () => {
      beforeEach(() => releaseTldrawCss(popout));

      it("removes the popped-out tag", () => {
        expect(style(popout)).toBeNull();
      });
    });

    describe("when the CSS is removed with no document", () => {
      beforeEach(() => removeTldrawCss());

      it("clears every document that has it", () => {
        expect([style(), style(popout)]).toEqual([null, null]);
      });
    });
  });

  describe("when the CSS is removed while sketches are still mounted", () => {
    beforeEach(() => {
      acquireTldrawCss(".tl-x{}");
      acquireTldrawCss(".tl-x{}");
      removeTldrawCss();
    });

    it("clears it regardless of the count", () => {
      expect(style()).toBeNull();
    });

    describe("when a sketch mounts again", () => {
      beforeEach(() => acquireTldrawCss(".tl-y{}"));

      it("injects the new CSS", () => {
        expect(style()?.textContent).toBe(".tl-y{}");
      });
    });
  });
});
