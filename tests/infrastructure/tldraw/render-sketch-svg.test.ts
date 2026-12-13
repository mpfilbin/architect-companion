// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

const PNG = new Uint8Array([137, 80, 78, 71]).buffer;
const hoisted = vi.hoisted(() => ({ behaviour: { loadError: false, mounts: 0, lastProps: {} as Record<string, unknown>, island: undefined as unknown } }));
vi.mock("../../../src/infrastructure/tldraw/mountSketch", () => ({
  mountSketch: (_el: HTMLElement, props: { onLoadError(): void }) => {
    const { behaviour } = hoisted;
    behaviour.mounts += 1;
    behaviour.lastProps = props as unknown as Record<string, unknown>;
    if (behaviour.loadError) props.onLoadError();
    return behaviour.island;
  },
}));

import { renderSketchPng, renderSketchSvg } from "../../../src/infrastructure/tldraw/render-sketch-svg";

type Island = { whenReady: ReturnType<typeof vi.fn>; exportSvg: ReturnType<typeof vi.fn>; exportPng: ReturnType<typeof vi.fn>; unmount: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };

/** A fresh island and a clean page, for the test that asks. The mocked mountSketch hands out this island. */
function setup(options: { loadError?: boolean } = {}) {
  document.body.innerHTML = "";
  const island: Island = {
    whenReady: vi.fn().mockResolvedValue(undefined),
    exportSvg: vi.fn().mockResolvedValue("<svg/>"),
    exportPng: vi.fn().mockResolvedValue(PNG),
    unmount: vi.fn(),
    update: vi.fn(),
  };
  hoisted.behaviour.island = island;
  hoisted.behaviour.loadError = options.loadError ?? false;
  hoisted.behaviour.mounts = 0;
  hoisted.behaviour.lastProps = {};
  return { island, mounts: () => hoisted.behaviour.mounts, props: () => hoisted.behaviour.lastProps, leftover: () => document.querySelector(".ac-offscreen-sketch") };
}
const never = () => new Promise(() => {});

describe("Giving the hidden editor a license key", () => {
  describe("when a key is given", () => {
    it("passes it for the SVG export", async () => {
      const { props } = setup();
      await renderSketchSvg({ document: {} }, undefined, "tldraw-key");
      expect(props()).toHaveProperty("licenseKey", "tldraw-key");
    });

    it("passes it for the PNG export", async () => {
      const { props } = setup();
      await renderSketchPng({ document: {} }, undefined, "other-key");
      expect(props()).toHaveProperty("licenseKey", "other-key");
    });
  });

  describe("when none is given", () => {
    it("leaves it out", async () => {
      const { props } = setup();
      await renderSketchSvg({ document: {} });
      expect(props().licenseKey).toBeUndefined();
    });
  });
});

describe("Rendering a sketch as SVG", () => {
  describe("when the sketch renders", () => {
    it("returns the SVG", async () => {
      setup();
      expect(await renderSketchSvg({ document: {} })).toBe("<svg/>");
    });

    it("tears the editor down", async () => {
      const { island } = setup();
      await renderSketchSvg({ document: {} });
      expect(island.unmount).toHaveBeenCalledTimes(1);
    });

    it("leaves nothing on the page", async () => {
      const { leftover } = setup();
      await renderSketchSvg({ document: {} });
      expect(leftover()).toBeNull();
    });

    it("renders light, without touching tldraw's shared colour-scheme preference", async () => {
      const { props } = setup();
      await renderSketchSvg({ document: {} });
      expect(props()).not.toHaveProperty("colorScheme");
    });

    it("exports with dark mode off", async () => {
      const { island } = setup();
      await renderSketchSvg({ document: {} });
      expect(island.exportSvg).toHaveBeenCalledWith({ darkMode: false });
    });
  });

  describe("when the sketch fails to load", () => {
    it("returns null", async () => {
      setup({ loadError: true });
      expect(await renderSketchSvg({})).toBeNull();
    });

    it("still tears down", async () => {
      const { island } = setup({ loadError: true });
      await renderSketchSvg({});
      expect(island.unmount).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the canvas is empty", () => {
    it("returns null", async () => {
      const { island } = setup();
      island.exportSvg.mockResolvedValue(null);
      expect(await renderSketchSvg({})).toBeNull();
    });

    it("still tears down", async () => {
      const { island } = setup();
      island.exportSvg.mockResolvedValue(null);
      await renderSketchSvg({});
      expect(island.unmount).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the sketch is empty or unparseable", () => {
    it("returns null at once", async () => {
      const { island } = setup();
      island.whenReady.mockReturnValue(never());
      expect(await renderSketchSvg(null)).toBeNull();
    });

    it("mounts nothing", async () => {
      const { mounts } = setup();
      await renderSketchSvg(null);
      expect(mounts()).toBe(0);
    });

    it("leaves nothing on the page", async () => {
      const { leftover } = setup();
      await renderSketchSvg(null);
      expect(leftover()).toBeNull();
    });
  });

  describe("when the editor never becomes ready", () => {
    const stuck = async () => {
      const world = setup();
      world.island.whenReady.mockReturnValue(never());
      return { ...world, result: await renderSketchSvg({}, 20) };
    };

    it("times out", async () => {
      expect((await stuck()).result).toBeNull();
    });

    it("tears down", async () => {
      expect((await stuck()).island.unmount).toHaveBeenCalledTimes(1);
    });

    it("leaves nothing on the page", async () => {
      expect((await stuck()).leftover()).toBeNull();
    });
  });

  describe("when the export never settles", () => {
    const stuck = async () => {
      const world = setup();
      world.island.exportSvg.mockReturnValue(never());
      return { ...world, result: await renderSketchSvg({}, 20) };
    };

    it("times out", async () => {
      expect((await stuck()).result).toBeNull();
    });

    it("tears down", async () => {
      expect((await stuck()).island.unmount).toHaveBeenCalledTimes(1);
    });

    it("leaves nothing on the page", async () => {
      expect((await stuck()).leftover()).toBeNull();
    });

    it("lets later exports run", async () => {
      const { island } = await stuck();
      island.exportSvg.mockResolvedValue("<svg/>");
      expect(await renderSketchSvg({})).toBe("<svg/>");
    });
  });

  describe("when several are asked for at once", () => {
    it("runs them one at a time", async () => {
      const { island } = setup();
      let active = 0;
      let peak = 0;
      island.exportSvg.mockImplementation(async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active -= 1;
        return "<svg/>";
      });
      await Promise.all([renderSketchSvg({}), renderSketchSvg({}), renderSketchSvg({})]);
      expect(peak).toBe(1);
    });
  });
});

describe("Rendering a sketch as PNG", () => {
  describe("when the sketch renders", () => {
    it("returns the PNG", async () => {
      setup();
      expect(await renderSketchPng({ document: {} })).toBe(PNG);
    });

    it("renders light, without touching tldraw's shared colour-scheme preference", async () => {
      const { props } = setup();
      await renderSketchPng({ document: {} });
      expect(props()).not.toHaveProperty("colorScheme");
    });

    it("exports an opaque PNG at scale 1 and pixel ratio 2", async () => {
      const { island } = setup();
      await renderSketchPng({ document: {} });
      expect(island.exportPng).toHaveBeenCalledWith(false, { darkMode: false, scale: 1, pixelRatio: 2 });
    });

    it("tears the editor down", async () => {
      const { island } = setup();
      await renderSketchPng({ document: {} });
      expect(island.unmount).toHaveBeenCalledTimes(1);
    });

    it("leaves nothing on the page", async () => {
      const { leftover } = setup();
      await renderSketchPng({ document: {} });
      expect(leftover()).toBeNull();
    });
  });

  describe("when the sketch fails to load", () => {
    it("returns null", async () => {
      setup({ loadError: true });
      expect(await renderSketchPng({})).toBeNull();
    });

    it("does not export", async () => {
      const { island } = setup({ loadError: true });
      await renderSketchPng({});
      expect(island.exportPng).not.toHaveBeenCalled();
    });

    it("still tears down", async () => {
      const { island } = setup({ loadError: true });
      await renderSketchPng({});
      expect(island.unmount).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the canvas is empty", () => {
    it("returns null", async () => {
      const { island } = setup();
      island.exportPng.mockResolvedValue(null);
      expect(await renderSketchPng({})).toBeNull();
    });

    it("still tears down", async () => {
      const { island } = setup();
      island.exportPng.mockResolvedValue(null);
      await renderSketchPng({});
      expect(island.unmount).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the sketch is empty or unparseable", () => {
    it("returns null", async () => {
      setup();
      expect(await renderSketchPng(null)).toBeNull();
    });

    it("mounts nothing", async () => {
      const { mounts } = setup();
      await renderSketchPng(null);
      expect(mounts()).toBe(0);
    });

    it("leaves nothing on the page", async () => {
      const { leftover } = setup();
      await renderSketchPng(null);
      expect(leftover()).toBeNull();
    });
  });

  describe("when the export never settles", () => {
    const stuck = async () => {
      const world = setup();
      world.island.exportPng.mockReturnValue(never());
      return { ...world, result: await renderSketchPng({}, 20) };
    };

    it("times out", async () => {
      expect((await stuck()).result).toBeNull();
    });

    it("tears down", async () => {
      expect((await stuck()).island.unmount).toHaveBeenCalledTimes(1);
    });

    it("leaves nothing on the page", async () => {
      expect((await stuck()).leftover()).toBeNull();
    });

    it("lets later exports run", async () => {
      const { island } = await stuck();
      island.exportPng.mockResolvedValue(PNG);
      expect(await renderSketchPng({})).toBe(PNG);
    });
  });

  describe("when SVG and PNG exports are asked for at once", () => {
    it("shares one queue, running them one at a time", async () => {
      const { island } = setup();
      let active = 0;
      let peak = 0;
      const busy = async <T,>(value: T) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active -= 1;
        return value;
      };
      island.exportSvg.mockImplementation(() => busy("<svg/>"));
      island.exportPng.mockImplementation(() => busy(PNG));
      await Promise.all([renderSketchSvg({}), renderSketchPng({}), renderSketchSvg({}), renderSketchPng({})]);
      expect(peak).toBe(1);
    });
  });
});
