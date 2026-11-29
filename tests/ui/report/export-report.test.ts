// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import { KrokiClient } from "../../../src/services/kroki";
import { openExportReport } from "../../../src/ui/report/export-report";
import { ProjectState } from "../../../src/ui/state";
import { makeApp, seedProject } from "../../support/vault";

const exportPdf = vi.hoisted(() => vi.fn());
const exportNote = vi.hoisted(() => vi.fn());
vi.mock("../../../src/services/report-export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../src/services/report-export")>();
  exportPdf.mockImplementation(actual.exportReportPdf);
  exportNote.mockImplementation(actual.exportReportNote);
  return { ...actual, exportReportPdf: exportPdf, exportReportNote: exportNote };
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
});
