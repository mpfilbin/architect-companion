// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { uiPortsContext } from "../../../src/ui/ports";
import SketchHost from "../../../src/ui/sketches/SketchHost.svelte";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { RecordingSketchCanvases } from "../../support/doubles/RecordingSketchCanvases";
import { StubDialogs } from "../../support/doubles/StubDialogs";
import { render, unmountAll } from "../../support/svelte";

let canvases: RecordingSketchCanvases;

const show = (extra: Record<string, unknown> = {}) =>
  render(
    SketchHost,
    { snapshot: null, onchange: vi.fn(), onloaderror: vi.fn(), onready: vi.fn(), ...extra },
    uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs(), sketchCanvases: canvases }),
  );

describe("The sketch host", () => {
  beforeEach(() => {
    canvases = new RecordingSketchCanvases();
  });

  describe("when it mounts", () => {
    it("asks for one canvas, in its own element", () => {
      const target = show();
      expect(canvases.mounts.map((mount) => mount.el)).toEqual([target.querySelector(".ac-sketch-host")]);
    });

    it("passes the snapshot, with layers on", () => {
      show({ snapshot: { document: {} } });
      expect(canvases.props).toMatchObject({ snapshot: { document: {} }, layers: true });
    });

    it("hands the island to onready", () => {
      const onready = vi.fn();
      show({ onready });
      expect(onready).toHaveBeenCalledWith(canvases.island);
    });

    it("leaves the theme to the canvas", () => {
      show();
      expect(canvases.props).not.toHaveProperty("colorScheme");
    });
  });

  describe("when it unmounts", () => {
    it("unmounts the island", () => {
      show();
      unmountAll();
      expect(canvases.island.unmount).toHaveBeenCalledTimes(1);
    });
  });

  describe("when the canvas reports", () => {
    it("passes a change on", () => {
      const onchange = vi.fn();
      show({ onchange });
      canvases.props.onChange({ a: 1 });
      expect(onchange).toHaveBeenCalledWith({ a: 1 });
    });

    it("passes a load error on", () => {
      const onloaderror = vi.fn();
      show({ onloaderror });
      canvases.props.onLoadError();
      expect(onloaderror).toHaveBeenCalledTimes(1);
    });

    it("passes the selection on", () => {
      const onselectionchange = vi.fn();
      show({ onselectionchange });
      canvases.props.onSelectionChange?.(true);
      expect(onselectionchange).toHaveBeenCalledWith(true);
    });

    it("passes a blocked license on", () => {
      const onlicenseblocked = vi.fn();
      show({ onlicenseblocked });
      canvases.props.onLicenseBlocked?.();
      expect(onlicenseblocked).toHaveBeenCalledTimes(1);
    });
  });

  describe("when a stencil panel mounter is given", () => {
    it("offers it to the island", () => {
      const mountstencilpanel = vi.fn();
      show({ mountstencilpanel });
      expect(canvases.props).toMatchObject({ mountStencilPanel: mountstencilpanel });
    });
  });

  describe("when a license key is given", () => {
    it("mounts the island with it", () => {
      show({ licenseKey: "tldraw-key" });
      expect(canvases.props).toMatchObject({ licenseKey: "tldraw-key" });
    });
  });

  describe("when menu actions are given", () => {
    it("hands them to the island", () => {
      const menu = { onExport: vi.fn(), onDelete: vi.fn() };
      show({ menu });
      expect(canvases.props).toMatchObject({ menu });
    });
  });
});
