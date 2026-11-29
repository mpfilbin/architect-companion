import { mountSketch, type SketchIsland } from "./mountSketch";

let queue: Promise<unknown> = Promise.resolve();

/**
 * Exports a sketch snapshot as SVG by mounting tldraw off-screen (spec §5.4). One export at a time; the editor
 * and its container are always removed, also on errors and timeouts. A null snapshot (an empty or unparseable
 * sketch) yields null at once, without mounting anything.
 */
export function renderSketchSvg(snapshot: unknown, timeoutMs = 10_000): Promise<string | null> {
  if (snapshot === null) return Promise.resolve(null);
  const run = queue.then(() => renderOnce(snapshot, timeoutMs));
  queue = run.catch(() => undefined);
  return run;
}

async function renderOnce(snapshot: unknown, timeoutMs: number): Promise<string | null> {
  const host = document.createElement("div");
  host.className = "ac-offscreen-sketch";
  document.body.appendChild(host);
  let island: SketchIsland | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    let failed = false;
    // No colorScheme: tldraw's colour preference is global and persisted, so setting it here would switch the
    // user's open Sketches editors. The export is made light through getSvgString's darkMode option instead.
    const mounted = mountSketch(host, { snapshot, onChange: () => {}, onLoadError: () => (failed = true) });
    island = mounted;
    const timedOut = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), timeoutMs)));
    // One timeout bounds the whole export, so a hung font or asset load in getSvgString cannot stall the queue.
    // A result arriving after the timeout is ignored: the island is already unmounted by then.
    const exported = (async () => {
      await mounted.whenReady();
      await Promise.resolve();
      return failed ? null : mounted.exportSvg({ darkMode: false });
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
