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

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const plugin: any = { kroki: new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn()), settings: { tldrawLicenseKey: "tldraw-key" } };
  return { env, project, plugin };
}

describe("openExportReport", () => {
  it("hides PDF and explains why when Electron is unavailable", async () => {
    const { env, project, plugin } = await setup();
    openExportReport(env.app, plugin, project, () => null);
    expect(modals.at(-1)!.titleEl.textContent).toBe("Export report");
    expect([...settingNamed("Format").dropdowns[0].options.keys()]).toEqual(["md"]);
    expect(modals.at(-1)!.contentEl.textContent).toContain(
      "PDF export isn't available in this Obsidian version. Export the Markdown note and use Obsidian's Export to PDF.",
    );
  });

  it("names the Kroki server in the dialog when diagrams will be sent to it, and says nothing when Kroki is off", async () => {
    const off = await setup();
    openExportReport(off.env.app, off.plugin, off.project, () => null);
    expect(modals.at(-1)!.contentEl.textContent).not.toContain("are sent to");
    resetObsidianStandIn();
    const on = await setup();
    on.plugin.kroki = new KrokiClient(() => ({ enabled: true, url: "https://kroki.example.com" }), vi.fn());
    openExportReport(on.env.app, on.plugin, on.project, () => null);
    expect(modals.at(-1)!.contentEl.textContent).toContain("Diagrams that are not Mermaid are sent to https://kroki.example.com to be drawn in the report.");
  });

  it("offers PDF when Electron is available", async () => {
    const { env, project, plugin } = await setup();
    openExportReport(env.app, plugin, project, () => (function () {}) as never);
    expect([...settingNamed("Format").dropdowns[0].options.entries()]).toEqual([["md", "Markdown note"], ["pdf", "PDF"]]);
  });

  it("writes the note and opens it, confirming before replacing it", async () => {
    const { env, project, plugin } = await setup();
    openExportReport(env.app, plugin, project, () => null);
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/Architecture report.md")).toContain("# Payments"));
    expect(env.workspace.leaves.at(-1)?.viewState).toEqual({ file: "P/Architecture report.md" });

    resetObsidianStandIn();
    openExportReport(env.app, plugin, project, () => null);
    const exporting = settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(modals.at(-1)!.titleEl.textContent).toBe("Replace the existing report?"));
    await settingNamed("Replace").buttons[0].click(); // Cancel
    await exporting;
    expect(modals.find((m) => m.titleEl.textContent === "Export report")!.isOpen).toBe(true);
  });

  it("exports the PDF with the app and the hidden PNG sketch renderer", async () => {
    const { env, project, plugin } = await setup();
    exportPdf.mockResolvedValueOnce({ path: "P/Architecture report.pdf" });
    const BrowserWindow = (function () {}) as never;
    openExportReport(env.app, plugin, project, () => BrowserWindow);
    settingNamed("Format").dropdowns[0].change("pdf");
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(exportPdf).toHaveBeenCalledTimes(1));
    expect(exportPdf.mock.calls[0][0]).toMatchObject({ app: env.app, BrowserWindow });
    expect(exportPdf.mock.calls[0][0]).not.toHaveProperty("tldrawSvg");
    // The hidden renderer is mounted with the user's tldraw license key.
    await exportPdf.mock.calls[0][0].tldrawPng({ document: {} });
    expect(renderSketchPng).toHaveBeenCalledWith({ document: {} }, undefined, "tldraw-key");
  });

  it("exports the Markdown note with the hidden sketch renderer", async () => {
    const { env, project, plugin } = await setup();
    exportNote.mockClear();
    exportNote.mockResolvedValueOnce({ path: "P/Architecture report.md" });
    openExportReport(env.app, plugin, project, () => null);
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(exportNote).toHaveBeenCalledTimes(1));
    expect(exportNote.mock.calls[0][0]).not.toHaveProperty("tldrawPng");
    await exportNote.mock.calls[0][0].tldrawSvg({ document: {} });
    expect(renderSketchSvg).toHaveBeenCalledWith({ document: {} }, undefined, "tldraw-key");
  });

  describe("saving outside the vault", () => {
    const saved = (path: string) => vi.fn(async () => ({ status: "saved" as const, path }));

    it("offers Save to only where it can work", async () => {
      const { env, project, plugin } = await setup();
      openExportReport(env.app, plugin, project, () => null, null);
      expect(() => settingNamed("Save to")).toThrow();
      resetObsidianStandIn();
      openExportReport(env.app, plugin, project, () => null, saved("/x"));
      expect(settingNamed("Save to").dropdowns[0].getValue()).toBe("project");
    });

    it("saves one portable Markdown file, with no replace prompt, no vault note and no tab", async () => {
      const { env, project, plugin } = await setup();
      await env.vault.seed("P/Architecture report.md", "old note");
      buildPortable.mockClear();
      buildPortable.mockResolvedValueOnce("# Payments\n");
      const save = saved("/Users/me/out/Architecture report.md");
      openExportReport(env.app, plugin, project, () => null, save);
      settingNamed("Save to").dropdowns[0].change("outside");
      await settingNamed("Export").buttons[0].click();
      expect(save).toHaveBeenCalledWith({ defaultName: "Architecture report.md", filters: [{ name: "Markdown", extensions: ["md"] }], data: "# Payments\n" });
      expect(notices).toContain("Saved to /Users/me/out/Architecture report.md");
      expect(env.vault.text("P/Architecture report.md")).toBe("old note");
      expect(env.workspace.leaves).toHaveLength(0);
      expect(modals.map((m) => m.titleEl.textContent)).toEqual(["Export report"]);
      expect(modals[0].isOpen).toBe(false);
      // The hidden renderers get the user's tldraw license key.
      const input = buildPortable.mock.calls[0][0];
      await input.tldrawSvg({ document: {} });
      expect(renderSketchSvg).toHaveBeenCalledWith({ document: {} }, undefined, "tldraw-key");
    });

    it("saves the PDF at the chosen place, built from the same pieces as the vault PDF", async () => {
      const { env, project, plugin } = await setup();
      buildPdf.mockClear();
      const bytes = new Uint8Array([37, 80, 68, 70]).buffer;
      buildPdf.mockResolvedValueOnce(bytes);
      const save = saved("/Users/me/out/Architecture report.pdf");
      const BrowserWindow = (function () {}) as never;
      openExportReport(env.app, plugin, project, () => BrowserWindow, save);
      settingNamed("Format").dropdowns[0].change("pdf");
      settingNamed("Save to").dropdowns[0].change("outside");
      await settingNamed("Export").buttons[0].click();
      expect(buildPdf.mock.calls[0][0]).toMatchObject({ app: env.app, BrowserWindow });
      expect(save).toHaveBeenCalledWith({ defaultName: "Architecture report.pdf", filters: [{ name: "PDF document", extensions: ["pdf"] }], data: bytes });
      expect(env.app.vault.getFileByPath("P/Architecture report.pdf")).toBeNull();
    });

    it("keeps the dialog open when the Save dialog is cancelled or the report can't be built", async () => {
      const { env, project, plugin } = await setup();
      buildPortable.mockResolvedValueOnce("# R\n");
      const save = vi.fn(async () => ({ status: "cancelled" as const }));
      openExportReport(env.app, plugin, project, () => null, save);
      settingNamed("Save to").dropdowns[0].change("outside");
      await settingNamed("Export").buttons[0].click();
      expect(modals[0].isOpen).toBe(true);

      save.mockClear();
      buildPortable.mockRejectedValueOnce(new Error("render failed"));
      await settingNamed("Export").buttons[0].click();
      expect(save).not.toHaveBeenCalled();
      expect(modals[0].isOpen).toBe(true);
    });
  });
});
