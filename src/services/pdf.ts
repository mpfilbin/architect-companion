import { base64Utf8 } from "../domain/encoding";

export interface PdfWebContents {
  printToPDF(options: Record<string, unknown>): Promise<Uint8Array | ArrayBuffer>;
  setWindowOpenHandler(handler: () => { action: "deny" }): void;
  on(event: "will-navigate", handler: (event: { preventDefault(): void }) => void): void;
}

export interface PdfWindow {
  webContents: PdfWebContents;
  loadURL(url: string): Promise<void>;
  isDestroyed(): boolean;
  destroy(): void;
}

export type BrowserWindowCtor = new (options: Record<string, unknown>) => PdfWindow;

/** C-13: hidden, sandboxed, no JavaScript, no Node. */
export const PDF_WINDOW_OPTIONS = {
  show: false,
  width: 794,
  height: 1123,
  webPreferences: { sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false },
};

export const PDF_PRINT_OPTIONS = {
  pageSize: "A4",
  printBackground: true,
  margins: { top: 0.5, bottom: 0.5, left: 0.5, right: 0.5 },
};

const LOAD_WAIT_MS = 3000;

function defaultLoad(id: string): unknown {
  const req = (window as unknown as { require?: (id: string) => unknown }).require;
  return req ? req(id) : undefined;
}

/**
 * Electron's BrowserWindow as Obsidian desktop exposes it to plugins, or null (mobile, or a build without
 * remote). This file is the only place the plugin touches Electron.
 */
export function resolveBrowserWindow(load: (id: string) => unknown = defaultLoad): BrowserWindowCtor | null {
  const candidates: [string, (module: any) => unknown][] = [
    ["electron", (module) => module?.remote?.BrowserWindow],
    ["@electron/remote", (module) => module?.BrowserWindow],
  ];
  for (const [id, pick] of candidates) {
    try {
      const ctor = pick(load(id));
      if (typeof ctor === "function") return ctor as BrowserWindowCtor;
    } catch {
      // Not available in this build; try the next.
    }
  }
  return null;
}

/** Prints self-contained HTML (from report.toHtml) to PDF bytes. No temp files, no remote loads. */
export async function htmlToPdf(html: string, BrowserWindow: BrowserWindowCtor): Promise<ArrayBuffer> {
  const window = new BrowserWindow(PDF_WINDOW_OPTIONS);
  try {
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    let timer: ReturnType<typeof setTimeout> | null = null;
    await Promise.race([
      window.loadURL(`data:text/html;base64,${base64Utf8(html)}`),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, LOAD_WAIT_MS);
      }),
    ]);
    if (timer !== null) clearTimeout(timer);
    const pdf = await window.webContents.printToPDF(PDF_PRINT_OPTIONS);
    const bytes = pdf instanceof Uint8Array ? pdf : new Uint8Array(pdf);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  } finally {
    if (!window.isDestroyed()) window.destroy();
  }
}
