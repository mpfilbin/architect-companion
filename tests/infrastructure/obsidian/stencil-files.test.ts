// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { browserStencilFiles } from "../../../src/infrastructure/obsidian/stencil-files";
import type { PickedFile } from "../../../src/sketches/ports/StencilFiles";

const pickerInput = () => document.querySelector<HTMLInputElement>("input[type=file]") as HTMLInputElement;

describe("The browser's stencil files", () => {
  describe("Reading the size of an SVG", () => {
    describe("when the text is an SVG", () => {
      it.each([
        ["its width and height", '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"/>', 24, 12],
        ["its viewBox", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 150"/>', 300, 150],
        ["no size", '<svg xmlns="http://www.w3.org/2000/svg"/>', 800, 600],
        ["an absurd viewBox", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1e999 10"/>', 800, 600],
      ])("returns a usable size from %s", (_case, svg, width, height) => {
        expect(browserStencilFiles.svgSize(svg)).toEqual({ width, height });
      });
    });

    describe("when the text is not an SVG", () => {
      it.each(["<svg", "<html/>", "not xml"])("returns null for %s", (text) => {
        expect(browserStencilFiles.svgSize(text)).toBeNull();
      });
    });
  });

  describe("Picking files", () => {
    afterEach(() => document.body.replaceChildren());

    describe("when the picker opens", () => {
      let input: HTMLInputElement;

      beforeEach(() => {
        void browserStencilFiles.pick(".svg", true);
        input = pickerInput();
      });

      it("asks for the accepted types", () => {
        expect(input.accept).toBe(".svg");
      });

      it("allows several files when asked to", () => {
        expect(input.multiple).toBe(true);
      });
    });

    describe("when the user picks a file", () => {
      let picked: PickedFile[];

      beforeEach(async () => {
        const result = browserStencilFiles.pick(".svg", false);
        const input = pickerInput();
        Object.defineProperty(input, "files", { value: [new File(["<svg/>"], "box.svg")] });
        input.dispatchEvent(new Event("change"));
        picked = await result;
      });

      it("gives back the file's name", () => {
        expect(picked.map((file) => file.name)).toEqual(["box.svg"]);
      });

      it("gives back the file's size", () => {
        expect(picked[0]?.size).toBe(6);
      });

      it("reads the file's text", async () => {
        expect(await picked[0]?.text()).toBe("<svg/>");
      });

      it("removes the file input", () => {
        expect(pickerInput()).toBeNull();
      });
    });

    describe("when the user cancels", () => {
      let picked: PickedFile[];

      beforeEach(async () => {
        const result = browserStencilFiles.pick(".svg", false);
        pickerInput().dispatchEvent(new Event("cancel"));
        picked = await result;
      });

      it("gives back no files", () => {
        expect(picked).toEqual([]);
      });

      it("removes the file input", () => {
        expect(pickerInput()).toBeNull();
      });
    });
  });
});
