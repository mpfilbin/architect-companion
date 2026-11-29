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
const PRINT_TIMEOUT_MS = 60_000;

/** Chromium refuses URLs over 2,097,152 characters; stay safely below that. */
export const PDF_MAX_URL_CHARS = 2_000_000;
export const PDF_TOO_LARGE = "This report is too large to export as PDF. Export the Markdown note instead.";
const PDF_TIMED_OUT = "PDF export timed out.";

/** The data URL the PDF window loads for `html`. */
export function pdfDataUrl(html: string): string {
  return `data:text/html;base64,${base64Utf8(html)}`;
}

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
  const url = pdfDataUrl(html);
  if (url.length > PDF_MAX_URL_CHARS) throw new Error(PDF_TOO_LARGE);
  const window = new BrowserWindow(PDF_WINDOW_OPTIONS);
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    await Promise.race([
      window.loadURL(url),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, LOAD_WAIT_MS);
      }),
    ]);
    if (timer !== null) clearTimeout(timer);
    const pdf = await Promise.race([
      window.webContents.printToPDF(PDF_PRINT_OPTIONS),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(PDF_TIMED_OUT)), PRINT_TIMEOUT_MS);
      }),
    ]);
    const bytes = pdf instanceof Uint8Array ? pdf : new Uint8Array(pdf);
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  } finally {
    if (timer !== null) clearTimeout(timer);
    if (!window.isDestroyed()) window.destroy();
  }
}
