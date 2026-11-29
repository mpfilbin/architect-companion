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
    island = mountSketch(host, { snapshot, colorScheme: "light", onChange: () => {}, onLoadError: () => (failed = true) });
    const timedOut = new Promise<"timeout">((resolve) => (timer = setTimeout(() => resolve("timeout"), timeoutMs)));
    if ((await Promise.race([island.whenReady().then(() => "ready" as const), timedOut])) === "timeout") return null;
    await Promise.resolve();
    if (failed) return null;
    return await island.exportSvg();
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
    island?.unmount();
    host.remove();
  }
}
