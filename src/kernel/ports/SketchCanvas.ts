import type { ShapesSpec } from "../../domain/excalidraw-shapes";

/** Fills an element inside the editor with the stencil panel, which is not part of the canvas; returns its teardown. */
export type MountStencilPanel = (el: HTMLElement) => () => void;

/** What the sketch's menu does that the canvas's own does not: both open a dialog of the plugin's own. */
export interface SketchMenuActions {
  onExport(): void;
  onDelete(): void;
}

/** A stencil picture to place: an SVG and its natural size. */
export interface SketchPicture {
  svg: string;
  width: number;
  height: number;
  name: string;
}

/** The selected shapes as saveable content, with a small thumbnail and their size in page units. */
export interface SketchSelection {
  content: unknown;
  thumbnail: string;
  width: number;
  height: number;
}

export interface SketchCanvasProps {
  snapshot: unknown | null;
  /** The user's tldraw license key (a plugin setting); read when the editor mounts. */
  licenseKey?: string;
  onChange(snapshot: unknown): void;
  onLoadError(): void;
  /** Called when the selection becomes empty or non-empty. */
  onSelectionChange?(hasSelection: boolean): void;
  /** Called when tldraw removes the editor because it has no valid license key. */
  onLicenseBlocked?(): void;
  /** Given, the editor has a Stencils button that opens a panel filled by this. */
  mountStencilPanel?: MountStencilPanel;
  /** Given, tldraw's menu has Export and Delete entries that call these. */
  menu?: SketchMenuActions;
  /** The editor you draw in, with the Layers button and panel. The hidden export leaves it out. */
  layers?: boolean;
}

export interface SketchIsland {
  /** Shows another snapshot (a reload from disk). The colour scheme follows the app's theme without being asked. */
  update(props: { snapshot: unknown | null }): void;
  /** `darkMode` fixes the export's theme; by default it follows the user's tldraw preference. */
  exportSvg(options?: { darkMode?: boolean }): Promise<string | null>;
  /**
   * As exportSvg, `darkMode` fixes the export's theme; by default it follows the user's tldraw preference.
   * `scale` defaults to EXPORT_SCALE; tldraw's toImage multiplies it by `pixelRatio` (tldraw's default: 2).
   */
  exportPng(transparent: boolean, options?: { darkMode?: boolean; scale?: number; pixelRatio?: number }): Promise<ArrayBuffer | null>;
  /**
   * Places a picture as an inline image, at natural size but at most 160 units on its longest side. `at` is in
   * screen coordinates (a drop); without it the picture goes to the middle of the view. False before the editor is ready.
   */
  placePicture(picture: SketchPicture, at?: { x: number; y: number }): boolean;
  /**
   * Places saved shapes through the same sanitised path as a paste, handing tldraw a plain copy (it clones and
   * mutates what it is given). Resolves false before the editor is ready, or when tldraw refuses the content.
   */
  placeShapes(content: unknown, at?: { x: number; y: number }): Promise<boolean>;
  /** Whether the tldraw editor has mounted. The island exists a moment before it. */
  isReady(): boolean;
  /**
   * Completes shape descriptions with tldraw's defaults into saved-shapes content, or null before the editor is
   * ready or when it cannot. Nothing is placed on the canvas.
   */
  buildStencilContent(spec: ShapesSpec): unknown | null;
  /** The selected shapes as saveable content, or null when nothing is selected or the editor is not ready. */
  captureSelection(): Promise<SketchSelection | null>;
  /** Resolves once the tldraw editor has mounted. */
  whenReady(): Promise<void>;
  unmount(): void;
}


/** Makes sketch canvases: the drawing surface, with its menu, layers and stencil panel. */
export interface SketchCanvases {
  /** Mounts a canvas in `el`. The canvas follows the app's light or dark theme until it is unmounted. */
  mount(el: HTMLElement, props: SketchCanvasProps): SketchIsland;
}
