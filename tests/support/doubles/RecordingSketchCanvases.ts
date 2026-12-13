import { vi } from "vitest";
import type { SketchCanvasProps, SketchCanvases, SketchIsland } from "../../../src/kernel/ports/SketchCanvas";

/** A canvas island whose every call is a spy. */
export function stubIsland(): SketchIsland {
  return {
    update: vi.fn(),
    exportSvg: vi.fn(async () => null),
    exportPng: vi.fn(async () => null),
    placePicture: vi.fn(() => true),
    placeShapes: vi.fn(async () => true),
    isReady: vi.fn(() => true),
    buildStencilContent: vi.fn(() => null),
    captureSelection: vi.fn(async () => null),
    whenReady: vi.fn(async () => {}),
    unmount: vi.fn(),
  };
}

/** Mounts nothing: it keeps what each canvas was asked for and hands back a spy island. */
export class RecordingSketchCanvases implements SketchCanvases {
  readonly mounts: { el: HTMLElement; props: SketchCanvasProps }[] = [];
  readonly island = stubIsland();

  mount(el: HTMLElement, props: SketchCanvasProps): SketchIsland {
    this.mounts.push({ el, props });
    return this.island;
  }

  /** What the first canvas was mounted with. */
  get props(): SketchCanvasProps {
    return this.mounts[0]!.props;
  }
}
