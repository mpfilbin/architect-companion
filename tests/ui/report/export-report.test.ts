// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, notices, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { KrokiClient } from "../../../src/services/kroki";
import { openExportReport } from "../../../src/ui/report/export-report";
import { ProjectState } from "../../../src/ui/state";
import { makeApp, seedProject } from "../../support/vault";

const exportPdf = vi.hoisted(() => vi.fn());
const exportNote = vi.hoisted(() => vi.fn());
const buildPdf = vi.hoisted(() => vi.fn());
const buildPortable = vi.hoisted(() => vi.fn());
vi.mock("../../../src/services/report-export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/services/report-export")>();
  exportPdf.mockImplementation(actual.exportReportPdf);
  exportNote.mockImplementation(actual.exportReportNote);
  return { ...actual, exportReportPdf: exportPdf, exportReportNote: exportNote, buildReportPdf: buildPdf, buildPortableReport: buildPortable };
});
vi.mock("../../../src/ui/sketches/react/render-sketch-svg", () => ({ renderSketchSvg: vi.fn(), renderSketchPng: vi.fn() }));

import { renderSketchPng, renderSketchSvg } from "../../../src/ui/sketches/react/render-sketch-svg";

beforeEach(() => resetObsidianStandIn());

/** The mocked report builders are module-wide, so each test starts them off with no calls. */
async function setup(krokiOn = false) {
  for (const mock of [exportPdf, exportNote, buildPdf, buildPortable, renderSketchPng, renderSketchSvg]) vi.mocked(mock).mockClear();
  const env = makeApp();
  await seedProject(env.vault, "P");
  const project = new ProjectState(await ProjectStore.open(env.ports, "P"), env.notifier);
  await project.reload();
  const kroki = krokiOn
    ? new KrokiClient(() => ({ enabled: true, url: "https://kroki.example.com" }), vi.fn())
    : new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn());
  const plugin: any = { kroki, settings: { tldrawLicenseKey: "tldraw-key" } };
  return { env, project, plugin };
}

const NO_ELECTRON = () => null;
const BROWSER_WINDOW = (function () {}) as never;
const saved = (path: string) => vi.fn(async () => ({ status: "saved" as const, path }));
const dialogText = () => modals.at(-1)!.contentEl.textContent;

describe("The Export report dialog", () => {
  describe("when Electron is unavailable", () => {
    const opened = async () => {
      const { env, project, plugin } = await setup();
      openExportReport(env.app, plugin, project, NO_ELECTRON);
    };

    it("is titled Export report", async () => {
      await opened();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Export report");
    });

    it("offers only Markdown", async () => {
      await opened();
      expect([...settingNamed("Format").dropdowns[0].options.keys()]).toEqual(["md"]);
    });

    it("explains why there is no PDF", async () => {
      await opened();
      expect(dialogText()).toContain("PDF export isn't available in this Obsidian version. Export the Markdown note and use Obsidian's Export to PDF.");
    });
  });

  describe("when Electron is available", () => {
    it("offers Markdown and PDF", async () => {
      const { env, project, plugin } = await setup();
      openExportReport(env.app, plugin, project, () => BROWSER_WINDOW);
      expect([...settingNamed("Format").dropdowns[0].options.entries()]).toEqual([["md", "Markdown note"], ["pdf", "PDF"]]);
    });
  });

  describe("when Kroki is off", () => {
    it("says nothing of a server", async () => {
      const { env, project, plugin } = await setup(false);
      openExportReport(env.app, plugin, project, NO_ELECTRON);
      expect(dialogText()).not.toContain("are sent to");
    });
  });

  describe("when Kroki is on", () => {
    it("names the server the diagrams are sent to", async () => {
      const { env, project, plugin } = await setup(true);
      openExportReport(env.app, plugin, project, NO_ELECTRON);
      expect(dialogText()).toContain("Diagrams that are not Mermaid are sent to https://kroki.example.com to be drawn in the report.");
    });
  });

  describe("when the Markdown note is exported", () => {
    describe("and there is no report yet", () => {
      const exported = async () => {
        const { env, project, plugin } = await setup();
        openExportReport(env.app, plugin, project, NO_ELECTRON);
        await settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(env.vault.text("P/Architecture report.md")).toContain("# Payments"));
        return env;
      };

      it("writes the note", async () => {
        expect((await exported()).vault.text("P/Architecture report.md")).toContain("# Payments");
      });

      it("opens it", async () => {
        expect((await exported()).workspace.leaves.at(-1)?.viewState).toEqual({ file: "P/Architecture report.md" });
      });
    });

    describe("and a report exists", () => {
      const asked = async () => {
        const { env, project, plugin } = await setup();
        await env.vault.seed("P/Architecture report.md", "old note");
        openExportReport(env.app, plugin, project, NO_ELECTRON);
        const exporting = settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(modals.at(-1)!.titleEl.textContent).toBe("Replace the existing report?"));
        return { env, exporting };
      };

      it("asks before replacing it", async () => {
        const { exporting } = await asked();
        expect(modals.at(-1)!.titleEl.textContent).toBe("Replace the existing report?");
        await settingNamed("Replace").buttons[0].click();
        await exporting;
      });

      it("keeps the dialog open when the user cancels", async () => {
        const { exporting } = await asked();
        await settingNamed("Replace").buttons[0].click();
        await exporting;
        expect(modals.find((m) => m.titleEl.textContent === "Export report")!.isOpen).toBe(true);
      });

      it("leaves the old note when the user cancels", async () => {
        const { env, exporting } = await asked();
        await settingNamed("Replace").buttons[0].click();
        await exporting;
        expect(env.vault.text("P/Architecture report.md")).toBe("old note");
      });
    });

    describe("with the hidden sketch renderer", () => {
      const exported = async () => {
        const { env, project, plugin } = await setup();
        exportNote.mockResolvedValueOnce({ path: "P/Architecture report.md" });
        openExportReport(env.app, plugin, project, NO_ELECTRON);
        await settingNamed("Export").buttons[0].click();
        await vi.waitFor(() => expect(exportNote).toHaveBeenCalledTimes(1));
        return exportNote.mock.calls[0][0];
      };

      it("renders sketches as SVG, not PNG", async () => {
        expect(await exported()).not.toHaveProperty("tldrawPng");
      });

      it("mounts the renderer with the user's tldraw license key", async () => {
        const input = await exported();
        await input.tldrawSvg({ document: {} });
        expect(renderSketchSvg).toHaveBeenCalledWith({ document: {} }, undefined, "tldraw-key");
      });
    });
  });

  describe("when the PDF is exported", () => {
    const exported = async () => {
      const { env, project, plugin } = await setup();
      exportPdf.mockResolvedValueOnce({ path: "P/Architecture report.pdf" });
      openExportReport(env.app, plugin, project, () => BROWSER_WINDOW);
      settingNamed("Format").dropdowns[0].change("pdf");
      await settingNamed("Export").buttons[0].click();
      await vi.waitFor(() => expect(exportPdf).toHaveBeenCalledTimes(1));
      return { env, input: exportPdf.mock.calls[0][0] };
    };

    it("exports with the app and the window", async () => {
      const { env, input } = await exported();
      expect(input).toMatchObject({ app: env.app, BrowserWindow: BROWSER_WINDOW });
    });

    it("renders sketches as PNG, not SVG", async () => {
      expect((await exported()).input).not.toHaveProperty("tldrawSvg");
    });

    it("mounts the renderer with the user's tldraw license key", async () => {
      const { input } = await exported();
      await input.tldrawPng({ document: {} });
      expect(renderSketchPng).toHaveBeenCalledWith({ document: {} }, undefined, "tldraw-key");
    });
  });

  describe("saving outside the vault", () => {
    describe("when it cannot work", () => {
      it("offers no Save to", async () => {
        const { env, project, plugin } = await setup();
        openExportReport(env.app, plugin, project, NO_ELECTRON, null);
        expect(() => settingNamed("Save to")).toThrow();
      });
    });

    describe("when it can work", () => {
      it("offers Save to, on the project", async () => {
        const { env, project, plugin } = await setup();
        openExportReport(env.app, plugin, project, NO_ELECTRON, saved("/x"));
        expect(settingNamed("Save to").dropdowns[0].getValue()).toBe("project");
      });
    });

    describe("and the Markdown note is saved", () => {
      const exported = async () => {
        const { env, project, plugin } = await setup();
        await env.vault.seed("P/Architecture report.md", "old note");
        buildPortable.mockResolvedValueOnce("# Payments\n");
        const save = saved("/Users/me/out/Architecture report.md");
        openExportReport(env.app, plugin, project, NO_ELECTRON, save);
        settingNamed("Save to").dropdowns[0].change("outside");
        await settingNamed("Export").buttons[0].click();
        return { env, save };
      };

      it("saves one portable Markdown file", async () => {
        const { save } = await exported();
        expect(save).toHaveBeenCalledWith({ defaultName: "Architecture report.md", filters: [{ name: "Markdown", extensions: ["md"] }], data: "# Payments\n" });
      });

      it("says where it went", async () => {
        await exported();
        expect(notices).toContain("Saved to /Users/me/out/Architecture report.md");
      });

      it("does not ask to replace the vault note", async () => {
        await exported();
        expect(modals.map((m) => m.titleEl.textContent)).toEqual(["Export report"]);
      });

      it("leaves the vault note alone", async () => {
        expect((await exported()).env.vault.text("P/Architecture report.md")).toBe("old note");
      });

      it("opens no tab", async () => {
        expect((await exported()).env.workspace.leaves).toHaveLength(0);
      });

      it("closes the dialog", async () => {
        await exported();
        expect(modals[0].isOpen).toBe(false);
      });

      it("mounts the hidden renderers with the user's tldraw license key", async () => {
        await exported();
        await buildPortable.mock.calls[0][0].tldrawSvg({ document: {} });
        expect(renderSketchSvg).toHaveBeenCalledWith({ document: {} }, undefined, "tldraw-key");
      });
    });

    describe("and the PDF is saved", () => {
      const exported = async () => {
        const { env, project, plugin } = await setup();
        const bytes = new Uint8Array([37, 80, 68, 70]).buffer;
        buildPdf.mockResolvedValueOnce(bytes);
        const save = saved("/Users/me/out/Architecture report.pdf");
        openExportReport(env.app, plugin, project, () => BROWSER_WINDOW, save);
        settingNamed("Format").dropdowns[0].change("pdf");
        settingNamed("Save to").dropdowns[0].change("outside");
        await settingNamed("Export").buttons[0].click();
        return { env, save, bytes };
      };

      it("builds it from the same pieces as the vault PDF", async () => {
        const { env } = await exported();
        expect(buildPdf.mock.calls[0][0]).toMatchObject({ app: env.app, BrowserWindow: BROWSER_WINDOW });
      });

      it("saves it at the chosen place", async () => {
        const { save, bytes } = await exported();
        expect(save).toHaveBeenCalledWith({ defaultName: "Architecture report.pdf", filters: [{ name: "PDF document", extensions: ["pdf"] }], data: bytes });
      });

      it("writes nothing to the vault", async () => {
        expect((await exported()).env.app.vault.getFileByPath("P/Architecture report.pdf")).toBeNull();
      });
    });

    describe("and the Save dialog is cancelled", () => {
      it("keeps the dialog open", async () => {
        const { env, project, plugin } = await setup();
        buildPortable.mockResolvedValueOnce("# R\n");
        const save = vi.fn(async () => ({ status: "cancelled" as const }));
        openExportReport(env.app, plugin, project, NO_ELECTRON, save);
        settingNamed("Save to").dropdowns[0].change("outside");
        await settingNamed("Export").buttons[0].click();
        expect(modals[0].isOpen).toBe(true);
      });
    });

    describe("and the report cannot be built", () => {
      const failed = async () => {
        const { env, project, plugin } = await setup();
        buildPortable.mockRejectedValueOnce(new Error("render failed"));
        const save = vi.fn(async () => ({ status: "cancelled" as const }));
        openExportReport(env.app, plugin, project, NO_ELECTRON, save);
        settingNamed("Save to").dropdowns[0].change("outside");
        await settingNamed("Export").buttons[0].click();
        return save;
      };

      it("does not open the Save dialog", async () => {
        expect(await failed()).not.toHaveBeenCalled();
      });

      it("keeps the dialog open", async () => {
        await failed();
        expect(modals[0].isOpen).toBe(true);
      });
    });
  });
});
