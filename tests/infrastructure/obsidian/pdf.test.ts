import { afterEach, describe, expect, it, vi } from "vitest";
import { PDF_MAX_URL_CHARS, PDF_PRINT_OPTIONS, PDF_WINDOW_OPTIONS, htmlToPdf, resolveBrowserWindow, resolvePdfRenderer, type PdfWindow } from "../../../src/infrastructure/obsidian/pdf";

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

describe("Printing HTML to a PDF", () => {
  afterEach(() => vi.useRealTimers());

  describe("when printing succeeds", () => {
    const printed = async () => {
      const fake = fakeWindow();
      const bytes = await htmlToPdf("<p>Hi</p>", fake.Ctor);
      return { ...fake, bytes };
    };

    it("opens a window with the hidden, sandboxed options", async () => {
      expect((await printed()).calls.options).toEqual(PDF_WINDOW_OPTIONS);
    });

    it("runs the window sandboxed, without scripts or Node", () => {
      expect(PDF_WINDOW_OPTIONS.webPreferences).toEqual({ sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false });
    });

    it("loads the HTML from a data URL", async () => {
      expect((await printed()).calls.url).toBe(`data:text/html;base64,${Buffer.from("<p>Hi</p>").toString("base64")}`);
    });

    it("blocks new windows", async () => {
      expect((await printed()).win.webContents.setWindowOpenHandler).toHaveBeenCalled();
    });

    it("blocks navigation", async () => {
      const { win } = await printed();
      const event = { preventDefault: vi.fn() };
      (win.handlers["will-navigate"] as (e: { preventDefault(): void }) => void)(event);
      expect(event.preventDefault).toHaveBeenCalled();
    });

    it("prints with the PDF print options", async () => {
      expect((await printed()).win.webContents.printToPDF).toHaveBeenCalledWith(PDF_PRINT_OPTIONS);
    });

    it("returns the PDF bytes", async () => {
      expect(new Uint8Array((await printed()).bytes)).toEqual(new Uint8Array([37, 80, 68, 70]));
    });

    it("destroys the window", async () => {
      expect((await printed()).win.destroy).toHaveBeenCalled();
    });
  });

  describe("when printing fails", () => {
    it("rejects with the error", async () => {
      await expect(htmlToPdf("<p/>", fakeWindow(true).Ctor)).rejects.toThrow("print failed");
    });

    it("destroys the window", async () => {
      const { win, Ctor } = fakeWindow(true);
      await htmlToPdf("<p/>", Ctor).catch(() => undefined);
      expect(win.destroy).toHaveBeenCalled();
    });
  });

  describe("when the data URL would exceed the limit", () => {
    const refused = () => {
      const { Ctor } = fakeWindow();
      return { Ctor, result: htmlToPdf("x".repeat(1_500_000), Ctor) };
    };

    it("limits the URL to 2,000,000 characters", () => {
      expect(PDF_MAX_URL_CHARS).toBe(2_000_000);
    });

    it("refuses, suggesting the Markdown note", async () => {
      await expect(refused().result).rejects.toThrow("This report is too large to export as PDF. Export the Markdown note instead.");
    });

    it("does not open a window", async () => {
      const { Ctor, result } = refused();
      await result.catch(() => undefined);
      expect(Ctor).not.toHaveBeenCalled();
    });
  });

  describe("when printing never finishes", () => {
    const hang = () => {
      vi.useFakeTimers();
      const { win, Ctor } = fakeWindow();
      win.webContents.printToPDF = vi.fn(() => new Promise<Uint8Array>(() => {}));
      const settled = htmlToPdf("<p/>", Ctor).catch((error: Error) => error);
      return { win, settled };
    };

    it("times out after 60 seconds", async () => {
      const { settled } = hang();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(((await settled) as Error).message).toBe("PDF export timed out.");
    });

    it("destroys the window", async () => {
      const { win, settled } = hang();
      await vi.advanceTimersByTimeAsync(60_000);
      await settled;
      expect(win.destroy).toHaveBeenCalled();
    });

    it("leaves no timer running", async () => {
      const { settled } = hang();
      await vi.advanceTimersByTimeAsync(60_000);
      await settled;
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("when printing succeeds under fake timers", () => {
    it("clears its timers", async () => {
      vi.useFakeTimers();
      await htmlToPdf("<p/>", fakeWindow().Ctor);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe("when loading fails", () => {
    const failing = () => {
      vi.useFakeTimers();
      const fake = fakeWindow();
      fake.win.loadURL = vi.fn(async () => { throw new Error("load failed"); });
      return { ...fake, result: htmlToPdf("<p/>", fake.Ctor) };
    };

    it("rejects with the error", async () => {
      await expect(failing().result).rejects.toThrow("load failed");
    });

    it("clears its timers", async () => {
      await failing().result.catch(() => undefined);
      expect(vi.getTimerCount()).toBe(0);
    });

    it("destroys the window", async () => {
      const { win, result } = failing();
      await result.catch(() => undefined);
      expect(win.destroy).toHaveBeenCalled();
    });
  });
});

describe("Finding the BrowserWindow", () => {
  function BW() {}

  it("finds it on electron.remote", () => {
    expect(resolveBrowserWindow((id) => (id === "electron" ? { remote: { BrowserWindow: BW } } : undefined))).toBe(BW);
  });

  it("finds it on @electron/remote", () => {
    expect(resolveBrowserWindow((id) => (id === "@electron/remote" ? { BrowserWindow: BW } : {}))).toBe(BW);
  });

  it("is null when require throws", () => {
    expect(resolveBrowserWindow(() => { throw new Error("no require"); })).toBeNull();
  });

  it("is null when neither module has it", () => {
    expect(resolveBrowserWindow(() => ({}))).toBeNull();
  });
});

describe("The Electron PDF renderer", () => {
  describe("when there is no BrowserWindow", () => {
    it("is null", () => {
      expect(resolvePdfRenderer(() => ({}))).toBeNull();
    });
  });

  describe("when there is a BrowserWindow", () => {
    const resolved = () => {
      const fake = fakeWindow();
      return { ...fake, renderer: resolvePdfRenderer(() => ({ remote: { BrowserWindow: fake.Ctor } }))! };
    };

    it("says a small page fits", () => {
      expect(resolved().renderer.fits("<p>Hi</p>")).toBe(true);
    });

    it("says a page over the URL limit does not fit", () => {
      expect(resolved().renderer.fits("x".repeat(1_500_000))).toBe(false);
    });

    it("prints through that window", async () => {
      expect(new Uint8Array(await resolved().renderer.render("<p>Hi</p>"))).toEqual(new Uint8Array([37, 80, 68, 70]));
    });
  });
});
