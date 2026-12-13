import { createRoot, type Root } from "react-dom/client";
import { AssetRecordType, createShapeId, type Editor, type TLContent } from "tldraw";
import { base64Bytes, base64Utf8 } from "../../domain/encoding";
import type { ShapesSpec } from "../../domain/excalidraw-shapes";
import { fitPicture } from "../../domain/stencils";
import { buildStencilContent } from "./build-stencil-content";
import { acquireTldrawCss, releaseTldrawCss, removeTldrawCss } from "../../services/tldraw-css";
import { SketchCanvas, applySnapshot, type ColorScheme } from "./SketchCanvas";
import type { MountStencilPanel, SketchCanvasProps, SketchIsland, SketchMenuActions, SketchPicture, SketchSelection } from "../../kernel/ports/SketchCanvas";
import { TLDRAW_CSS } from "./tldraw-css-text";

export type { ColorScheme };
export type { MountStencilPanel, SketchMenuActions, SketchPicture, SketchSelection };

/** The canvas's props as mountSketch takes them: the port's, and the colour scheme to start in. */
export interface SketchIslandProps extends SketchCanvasProps {
  /** Omit to leave tldraw's shared user preferences untouched (see SketchCanvasProps.colorScheme). */
  colorScheme?: ColorScheme;
}

/** The island as mountSketch makes it: the port's, and an update that can also set the colour scheme. */
export interface TldrawIsland extends Omit<SketchIsland, "update"> {
  update(props: Partial<{ snapshot: unknown | null; colorScheme: ColorScheme }>): void;
}

const EXPORT_SCALE = 2;
const THUMBNAIL_SIDE = 96;
/** tldraw's default until 5.0, which trims to the drawing unless a number is given. */
const EXPORT_PADDING = 32;
/** What tldraw renders instead of the editor, a few seconds after rejecting the license (LicenseProvider). */
const LICENSE_GATE = '[data-testid="tl-license-expired"]';
/** Well past tldraw's 5 s delay; after this the license was accepted and there is nothing left to watch for. */
const LICENSE_WATCH_MS = 30_000;
/** Polled, not observed: tldraw changes its DOM constantly while it is used. */
const LICENSE_POLL_MS = 250;
const mounted = new Set<() => void>();

/** The only bridge from Svelte to React/tldraw (spec §4). */
export function mountSketch(el: HTMLElement, props: SketchIslandProps): TldrawIsland {
  el.classList.add("ac-sketch");
  const root: Root = createRoot(el);
  // After createRoot: if that throws, nothing was acquired. In a popped-out window the style goes in that window's document.
  const doc = el.ownerDocument;
  acquireTldrawCss(TLDRAW_CSS, doc);
  let editor: Editor | null = null;
  // An update that arrives before the editor mounts (a reload from disk in the first moments) waits for it.
  let waiting: Partial<Pick<SketchIslandProps, "snapshot" | "colorScheme">> | null = null;
  let markReady: () => void = () => {};
  const ready = new Promise<void>((resolve) => (markReady = resolve));
  const watchUntil = Date.now() + LICENSE_WATCH_MS;
  const gateWatch = setInterval(() => {
    const blocked = el.querySelector(LICENSE_GATE) !== null;
    if (blocked || Date.now() >= watchUntil) clearInterval(gateWatch);
    if (!blocked) return;
    editor = null; // tldraw disposed it along with the canvas
    props.onLicenseBlocked?.();
  }, LICENSE_POLL_MS);
  root.render(
    <SketchCanvas
      snapshot={props.snapshot}
      colorScheme={props.colorScheme}
      licenseKey={props.licenseKey}
      mountStencilPanel={props.mountStencilPanel}
      layers={props.layers}
      menu={props.menu}
      onReady={(next) => {
        editor = next;
        if (waiting) {
          const update = waiting;
          waiting = null;
          applyUpdate(update);
        }
        markReady();
      }}
      onChange={(snapshot) => props.onChange(snapshot)}
      onLoadError={() => props.onLoadError()}
      onSelectionChange={(has) => props.onSelectionChange?.(has)}
    />,
  );

  const teardown = () => {
    if (!mounted.delete(teardown)) return;
    clearInterval(gateWatch);
    root.unmount();
    releaseTldrawCss(doc);
  };
  mounted.add(teardown);

  const applyUpdate = (next: Partial<Pick<SketchIslandProps, "snapshot" | "colorScheme">>) => {
    if (!editor) return;
    if ("snapshot" in next && !applySnapshot(editor, next.snapshot ?? null)) props.onLoadError();
    if (next.colorScheme) editor.user.updateUserPreferences({ colorScheme: next.colorScheme });
  };

  // What a hidden layer holds is left out of every export.
  const shapeIds = () => (editor ? [...editor.getCurrentPageShapeIds()].filter((id) => !editor!.isShapeHidden(id)) : []);

  return {
    update(next) {
      if (!editor) {
        waiting = { ...waiting, ...next };
        return;
      }
      applyUpdate(next);
    },
    async exportSvg(options) {
      const ids = shapeIds();
      if (!editor || ids.length === 0) return null;
      const result = await editor.getSvgString(ids, { padding: EXPORT_PADDING, ...options });
      return result?.svg ?? null;
    },
    async exportPng(transparent, options) {
      const ids = shapeIds();
      if (!editor || ids.length === 0) return null;
      const image = await editor.toImage(ids, { padding: EXPORT_PADDING, scale: EXPORT_SCALE, ...options, format: "png", background: !transparent });
      return image.blob.arrayBuffer();
    },
    placePicture(picture, at) {
      if (!editor) return false;
      const { width, height } = fitPicture(picture.width, picture.height);
      const center = at ? editor.screenToPage(at) : editor.getViewportPageBounds().center;
      const assetId = AssetRecordType.createId();
      const shapeId = createShapeId();
      editor.markHistoryStoppingPoint("place stencil");
      editor.createAssets([
        {
          id: assetId,
          typeName: "asset",
          type: "image",
          meta: {},
          props: { w: width, h: height, name: picture.name, isAnimated: false, mimeType: "image/svg+xml", src: `data:image/svg+xml;base64,${base64Utf8(picture.svg)}` },
        },
      ]);
      editor.createShape({ id: shapeId, type: "image", x: center.x - width / 2, y: center.y - height / 2, props: { assetId, w: width, h: height } });
      editor.select(shapeId);
      return true;
    },
    async placeShapes(content, at) {
      if (!editor) return false;
      const point = at ? editor.screenToPage(at) : editor.getViewportPageBounds().center;
      try {
        await editor.putExternalContent({ type: "tldraw", content: JSON.parse(JSON.stringify(content)) as TLContent, point });
        return true;
      } catch {
        return false;
      }
    },
    isReady: () => editor !== null,
    buildStencilContent(spec) {
      if (!editor) return null;
      try {
        return buildStencilContent(editor, spec);
      } catch {
        return null;
      }
    },
    async captureSelection() {
      if (!editor) return null;
      const ids = editor.getSelectedShapeIds();
      if (ids.length === 0) return null;
      const content = editor.getContentFromCurrentPage(ids);
      const bounds = editor.getSelectionPageBounds();
      if (!content || !bounds) return null;
      const scale = Math.min(1, THUMBNAIL_SIDE / Math.max(bounds.w, bounds.h, 1));
      const image = await editor.toImage(ids, { format: "png", background: false, padding: EXPORT_PADDING, scale, pixelRatio: 1 });
      const round = (n: number) => Math.round(n * 100) / 100;
      return { content, thumbnail: `data:image/png;base64,${base64Bytes(await image.blob.arrayBuffer())}`, width: round(bounds.w), height: round(bounds.h) };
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
