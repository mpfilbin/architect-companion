// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { makeApp } from "../../support/vault";
import { render, unmountAll } from "../../support/svelte";

const island = { update: vi.fn(), exportSvg: vi.fn(), exportPng: vi.fn(), placePicture: vi.fn(), placeShapes: vi.fn(), captureSelection: vi.fn(), unmount: vi.fn() };
const mountSketch = vi.fn(() => island);
vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({ mountSketch: (...args: unknown[]) => mountSketch(...(args as [])) }));

const { default: SketchHost } = await import("../../../src/ui/sketches/SketchHost.svelte");

const props = (env: ReturnType<typeof makeApp>, extra: Record<string, unknown> = {}) => ({ app: env.app, snapshot: null, onchange: vi.fn(), onloaderror: vi.fn(), onready: vi.fn(), ...extra });
const mountOptions = () => (mountSketch.mock.calls[0] as unknown[])[1];

describe("The sketch host", () => {
  beforeEach(() => {
    resetObsidianStandIn();
    vi.clearAllMocks();
    document.body.classList.remove("theme-dark");
  });

  describe("when it mounts", () => {
    const mounted = () => {
      const env = makeApp();
      const onready = vi.fn();
      render(SketchHost, props(env, { snapshot: { document: {} }, onready }));
      return { env, onready };
    };

    it("mounts the island once", () => {
      mounted();
      expect(mountSketch).toHaveBeenCalledTimes(1);
    });

    it("passes the snapshot and the light theme", () => {
      mounted();
      expect(mountOptions()).toMatchObject({ snapshot: { document: {} }, colorScheme: "light" });
    });

    it("hands the island to onready", () => {
      expect(mounted().onready).toHaveBeenCalledWith(island);
    });

    it("follows css-change to the dark theme", () => {
      const { env } = mounted();
      document.body.classList.add("theme-dark");
      env.workspace.trigger("css-change");
      expect(island.update).toHaveBeenCalledWith({ colorScheme: "dark" });
    });
  });

  describe("when it unmounts", () => {
    const unmounted = () => {
      const env = makeApp();
      render(SketchHost, props(env));
      unmountAll();
      return env;
    };

    it("unmounts the island", () => {
      unmounted();
      expect(island.unmount).toHaveBeenCalledTimes(1);
    });

    it("stops following css-change", () => {
      const env = unmounted();
      env.workspace.trigger("css-change");
      expect(island.update).not.toHaveBeenCalled();
    });
  });

  describe("when the selection changes", () => {
    it("passes it on", () => {
      const env = makeApp();
      const onselectionchange = vi.fn();
      render(SketchHost, props(env, { onselectionchange }));
      (mountOptions() as { onSelectionChange(has: boolean): void }).onSelectionChange(true);
      expect(onselectionchange).toHaveBeenCalledWith(true);
      unmountAll();
    });
  });

  describe("when a stencil panel mounter is given", () => {
    it("offers it to the island", () => {
      const env = makeApp();
      const mountstencilpanel = vi.fn();
      render(SketchHost, props(env, { mountstencilpanel }));
      expect(mountOptions()).toMatchObject({ mountStencilPanel: mountstencilpanel });
      unmountAll();
    });
  });

  describe("when a license key is given", () => {
    it("mounts the island with it", () => {
      const env = makeApp();
      render(SketchHost, props(env, { licenseKey: "tldraw-key" }));
      expect(mountOptions()).toMatchObject({ licenseKey: "tldraw-key" });
      unmountAll();
    });
  });

  describe("when menu actions are given", () => {
    it("hands them to the island", () => {
      const env = makeApp();
      const menu = { onExport: vi.fn(), onDelete: vi.fn() };
      render(SketchHost, props(env, { menu }));
      expect(mountOptions()).toMatchObject({ menu });
      unmountAll();
    });
  });
});
