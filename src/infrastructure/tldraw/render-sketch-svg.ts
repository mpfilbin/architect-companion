import { SKETCH_PNG_PIXEL_RATIO } from "../../domain/report";
import type { SketchIsland } from "../../kernel/ports/SketchCanvas";
import { mountSketch } from "./mountSketch";

let queue: Promise<unknown> = Promise.resolve();

/**
 * Exports a sketch snapshot as SVG by mounting tldraw off-screen (spec §5.4), for the Markdown report. One export
 * at a time; the editor and its container are always removed, also on errors and timeouts. A null snapshot (an
 * empty or unparseable sketch) yields null at once, without mounting anything. `licenseKey` is the user's tldraw
 * license key, handed to the hidden editor as it is to the visible ones.
 */
export function renderSketchSvg(snapshot: unknown, timeoutMs = 10_000, licenseKey?: string): Promise<string | null> {
  return renderQueued(snapshot, timeoutMs, licenseKey, (island) => island.exportSvg({ darkMode: false }));
}

/**
 * As renderSketchSvg, but a light, opaque PNG, for the PDF report. tldraw draws text in a foreignObject sized to
 * fit it; Chromium's print layout can measure that text slightly wider and wrap and clip it, so the PDF gets a
 * picture rasterized by Obsidian's normal rendering instead. Shares renderSketchSvg's queue.
 *
 * Scale 1 at SKETCH_PNG_PIXEL_RATIO, so the PNG is twice the drawing's size, crisp in print. The report shows it
 * at the drawing's size (pngPicture with the same ratio).
 */
export function renderSketchPng(snapshot: unknown, timeoutMs = 10_000, licenseKey?: string): Promise<ArrayBuffer | null> {
  return renderQueued(snapshot, timeoutMs, licenseKey, (island) => island.exportPng(false, { darkMode: false, scale: 1, pixelRatio: SKETCH_PNG_PIXEL_RATIO }));
}

function renderQueued<T>(
  snapshot: unknown,
  timeoutMs: number,
  licenseKey: string | undefined,
  exportFrom: (island: SketchIsland) => Promise<T | null>,
): Promise<T | null> {
  if (snapshot === null) return Promise.resolve(null);
  const run = queue.then(() => renderOnce(snapshot, timeoutMs, licenseKey, exportFrom));
  queue = run.catch(() => undefined);
  return run;
}

async function renderOnce<T>(
  snapshot: unknown,
  timeoutMs: number,
  licenseKey: string | undefined,
  exportFrom: (island: SketchIsland) => Promise<T | null>,
): Promise<T | null> {
  const host = document.createElement("div");
  host.className = "ac-offscreen-sketch";
  document.body.appendChild(host);
  let island: SketchIsland | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    let failed = false;
    // No colorScheme: tldraw's colour preference is global and persisted, so setting it here would switch the
    // user's open Sketches editors. The export is made light through its darkMode option instead.
    const mounted = mountSketch(host, { snapshot, licenseKey, onChange: () => {}, onLoadError: () => (failed = true) });
    island = mounted;
    const timedOut = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), timeoutMs)));
    // One timeout bounds the whole export, so a hung font or asset load in the export cannot stall the queue.
    // A result arriving after the timeout is ignored: the island is already unmounted by then.
    const exported = (async () => {
      await mounted.whenReady();
      await Promise.resolve();
      return failed ? null : exportFrom(mounted);
    })();
    return await Promise.race([exported, timedOut]);
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
    island?.unmount();
    host.remove();
  }
}
