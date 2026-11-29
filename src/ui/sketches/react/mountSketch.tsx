import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "tldraw";
import { acquireTldrawCss, releaseTldrawCss, removeTldrawCss } from "../../../services/tldraw-css";
import { SketchCanvas, applySnapshot, type ColorScheme } from "./SketchCanvas";
import { TLDRAW_CSS } from "./tldraw-css-text";

export type { ColorScheme };

export interface SketchIslandProps {
  snapshot: unknown | null;
  /** Omit to leave tldraw's shared user preferences untouched (see SketchCanvasProps.colorScheme). */
  colorScheme?: ColorScheme;
  /** The user's tldraw license key (a plugin setting); read when the editor mounts. */
  licenseKey?: string;
  onChange(snapshot: unknown): void;
  onLoadError(): void;
}

export interface SketchIsland {
  update(props: Partial<{ snapshot: unknown | null; colorScheme: ColorScheme }>): void;
  /** `darkMode` fixes the export's theme; by default it follows the user's tldraw preference. */
  exportSvg(options?: { darkMode?: boolean }): Promise<string | null>;
  /**
   * As exportSvg, `darkMode` fixes the export's theme; by default it follows the user's tldraw preference.
   * `scale` defaults to EXPORT_SCALE; tldraw's toImage multiplies it by `pixelRatio` (tldraw's default: 2).
   */
  exportPng(transparent: boolean, options?: { darkMode?: boolean; scale?: number; pixelRatio?: number }): Promise<ArrayBuffer | null>;
  /** Resolves once the tldraw editor has mounted. */
  whenReady(): Promise<void>;
  unmount(): void;
}

const EXPORT_SCALE = 2;
const mounted = new Set<() => void>();

/** The only bridge from Svelte to React/tldraw (spec §4). */
export function mountSketch(el: HTMLElement, props: SketchIslandProps): SketchIsland {
  acquireTldrawCss(TLDRAW_CSS);
  el.classList.add("ac-sketch");
  const root: Root = createRoot(el);
  let editor: Editor | null = null;
  let markReady: () => void = () => {};
  const ready = new Promise<void>((resolve) => (markReady = resolve));
  root.render(
    <SketchCanvas
      snapshot={props.snapshot}
      colorScheme={props.colorScheme}
      licenseKey={props.licenseKey}
      onReady={(next) => {
        editor = next;
        markReady();
      }}
      onChange={(snapshot) => props.onChange(snapshot)}
      onLoadError={() => props.onLoadError()}
    />,
  );

  const teardown = () => {
    if (!mounted.delete(teardown)) return;
    root.unmount();
    releaseTldrawCss();
  };
  mounted.add(teardown);

  const shapeIds = () => (editor ? [...editor.getCurrentPageShapeIds()] : []);

  return {
    update(next) {
      if (!editor) return;
      if ("snapshot" in next && !applySnapshot(editor, next.snapshot ?? null)) props.onLoadError();
      if (next.colorScheme) editor.user.updateUserPreferences({ colorScheme: next.colorScheme });
    },
    async exportSvg(options) {
      const ids = shapeIds();
      if (!editor || ids.length === 0) return null;
      const result = await (options ? editor.getSvgString(ids, options) : editor.getSvgString(ids));
      return result?.svg ?? null;
    },
    async exportPng(transparent, options) {
      const ids = shapeIds();
      if (!editor || ids.length === 0) return null;
      const image = await editor.toImage(ids, { scale: EXPORT_SCALE, ...options, format: "png", background: !transparent });
      return image.blob.arrayBuffer();
    },
    whenReady: () => ready,
    unmount: teardown,
  };
}

/** Plugin unload: no React root or tldraw CSS may outlive the plugin. */
export function unmountAllSketches(): void {
  for (const teardown of [...mounted]) teardown();
  removeTldrawCss();
}
