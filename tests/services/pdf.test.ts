import { afterEach, describe, expect, it, vi } from "vitest";
import { PDF_MAX_URL_CHARS, PDF_PRINT_OPTIONS, PDF_WINDOW_OPTIONS, htmlToPdf, resolveBrowserWindow, type PdfWindow } from "../../src/services/pdf";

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

afterEach(() => vi.useRealTimers());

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

  it("refuses HTML whose data URL would exceed the limit, without opening a window", async () => {
    const { Ctor } = fakeWindow();
    expect(PDF_MAX_URL_CHARS).toBe(2_000_000);
    await expect(htmlToPdf("x".repeat(1_500_000), Ctor)).rejects.toThrow(
      "This report is too large to export as PDF. Export the Markdown note instead.",
    );
    expect(Ctor).not.toHaveBeenCalled();
  });

  it("times out printing after 60 s and destroys the window", async () => {
    vi.useFakeTimers();
    const { win, Ctor } = fakeWindow();
    win.webContents.printToPDF = vi.fn(() => new Promise<Uint8Array>(() => {}));
    const result = htmlToPdf("<p/>", Ctor);
    const settled = expect(result).rejects.toThrow("PDF export timed out.");
    await vi.advanceTimersByTimeAsync(60_000);
    await settled;
    expect(win.destroy).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears its timers when printing succeeds or loading fails", async () => {
    vi.useFakeTimers();
    const ok = fakeWindow();
    await htmlToPdf("<p/>", ok.Ctor);
    expect(vi.getTimerCount()).toBe(0);
    const failing = fakeWindow();
    failing.win.loadURL = vi.fn(async () => { throw new Error("load failed"); });
    await expect(htmlToPdf("<p/>", failing.Ctor)).rejects.toThrow("load failed");
    expect(vi.getTimerCount()).toBe(0);
    expect(failing.win.destroy).toHaveBeenCalled();
  });

  it("finds BrowserWindow via electron.remote, then @electron/remote, else null", () => {
    function BW() {}
    expect(resolveBrowserWindow((id) => (id === "electron" ? { remote: { BrowserWindow: BW } } : undefined))).toBe(BW);
    expect(resolveBrowserWindow((id) => (id === "@electron/remote" ? { BrowserWindow: BW } : {}))).toBe(BW);
    expect(resolveBrowserWindow(() => { throw new Error("no require"); })).toBeNull();
    expect(resolveBrowserWindow(() => ({}))).toBeNull();
  });
});
