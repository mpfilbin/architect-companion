import { describe, expect, it, vi } from "vitest";
import { PDF_PRINT_OPTIONS, PDF_WINDOW_OPTIONS, htmlToPdf, resolveBrowserWindow, type PdfWindow } from "../../src/services/pdf";

function fakeWindow(fail = false) {
  const calls: { options?: Record<string, unknown>; url?: string } = {};
  const win: PdfWindow & { handlers: Record<string, unknown> } = {
    handlers: {},
    webContents: {
      printToPDF: vi.fn(async () => {
        if (fail) throw new Error("print failed");
        return new Uint8Array([37, 80, 68, 70]);
      }),
      setWindowOpenHandler: vi.fn(),
      on: vi.fn((event: string, handler: unknown) => { win.handlers[event] = handler; }),
    },
    loadURL: vi.fn(async (url: string) => { calls.url = url; }),
    isDestroyed: vi.fn(() => false),
    destroy: vi.fn(),
  };
  const Ctor = vi.fn(function (this: unknown, options: Record<string, unknown>) { calls.options = options; return win; }) as unknown as new (o: Record<string, unknown>) => PdfWindow;
  return { win, Ctor, calls };
}

describe("pdf service", () => {
  it("prints in a hidden, sandboxed, script-free window loaded from a data URL", async () => {
    const { win, Ctor, calls } = fakeWindow();
    const bytes = await htmlToPdf("<p>Hi</p>", Ctor);
    expect(calls.options).toEqual(PDF_WINDOW_OPTIONS);
    expect(PDF_WINDOW_OPTIONS.webPreferences).toEqual({ sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false });
    expect(calls.url).toBe(`data:text/html;base64,${Buffer.from("<p>Hi</p>").toString("base64")}`);
    expect(win.webContents.setWindowOpenHandler).toHaveBeenCalled();
    const navigate = win.handlers["will-navigate"] as (e: { preventDefault(): void }) => void;
    const event = { preventDefault: vi.fn() };
    navigate(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(win.webContents.printToPDF).toHaveBeenCalledWith(PDF_PRINT_OPTIONS);
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array([37, 80, 68, 70]));
    expect(win.destroy).toHaveBeenCalled();
  });

  it("destroys the window when printing fails", async () => {
    const { win, Ctor } = fakeWindow(true);
    await expect(htmlToPdf("<p/>", Ctor)).rejects.toThrow("print failed");
    expect(win.destroy).toHaveBeenCalled();
  });

  it("finds BrowserWindow via electron.remote, then @electron/remote, else null", () => {
    function BW() {}
    expect(resolveBrowserWindow((id) => (id === "electron" ? { remote: { BrowserWindow: BW } } : undefined))).toBe(BW);
    expect(resolveBrowserWindow((id) => (id === "@electron/remote" ? { BrowserWindow: BW } : {}))).toBe(BW);
    expect(resolveBrowserWindow(() => { throw new Error("no require"); })).toBeNull();
    expect(resolveBrowserWindow(() => ({}))).toBeNull();
  });
});
