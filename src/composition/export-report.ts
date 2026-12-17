import { Notice, type App } from "obsidian";
import { get } from "svelte/store";
import type { DiagramRenderer, SettingsStore } from "../plugin-contract";
import { resolveBrowserWindow, type BrowserWindowCtor } from "../services/pdf";
import { REPORT_NOTE, REPORT_PDF, buildPortableReport, buildReportPdf, exportReportNote, exportReportPdf } from "../services/report-export";
import type { SaveOutside } from "../kernel/ports/ExternalSaver";
import { resolveSaveOutside } from "../infrastructure/obsidian/external-saver";
import { confirmAction } from "../infrastructure/obsidian/ConfirmModal";
import { saveOutsideVault } from "../ui/save-outside-vault";
import { openInNewTab } from "../infrastructure/obsidian/obsidian-actions";
import { renderSketchPng, renderSketchSvg } from "../infrastructure/tldraw/render-sketch-svg";
import type { ProjectState } from "../ui/state";
import { ExportReportModal } from "../infrastructure/obsidian/ExportReportModal";

/** "Export report": format modal → replace confirmation → write → open the note (or report where the PDF went). */
export function openExportReport(
  app: App,
  plugin: DiagramRenderer & SettingsStore,
  project: ProjectState,
  resolve: () => BrowserWindowCtor | null = () => resolveBrowserWindow(),
  saveOutside: SaveOutside | null = resolveSaveOutside(),
): void {
  const BrowserWindow = resolve();
  new ExportReportModal(app, {
    pdfAvailable: BrowserWindow !== null,
    saveOutside: saveOutside !== null,
    krokiHost: plugin.kroki.enabled ? plugin.kroki.url : undefined,
    onsubmit: async (format, destination) => {
      const relative = format === "pdf" ? REPORT_PDF : REPORT_NOTE;
      const outside = destination === "outside" && saveOutside !== null;
      if (!outside && project.store.exportExists(relative)) {
        const replace = await confirmAction(app, { title: "Replace the existing report?", message: `${relative} will be replaced.`, confirmText: "Replace" });
        if (!replace) return false;
      }
      const view = get(project.current);
      if (!view) return false;
      const input = { kroki: plugin.kroki, snapshot: view.snapshot };
      const licenseKey = plugin.settings.tldrawLicenseKey;
      if (outside) {
        // Outside the vault: one file at the chosen place; nothing is written to the project and no note is opened.
        const built = await project.run(async (store) =>
          format === "pdf" && BrowserWindow
            ? buildReportPdf({ ...input, store, BrowserWindow, app, tldrawPng: (snapshot) => renderSketchPng(snapshot, undefined, licenseKey) })
            : buildPortableReport({ ...input, store, app, tldrawSvg: (snapshot) => renderSketchSvg(snapshot, undefined, licenseKey), tldrawPng: (snapshot) => renderSketchPng(snapshot, undefined, licenseKey) }),
        );
        return built.ok ? saveOutsideVault(saveOutside, { name: relative, data: built.value }, project.notifier) : false;
      }
      // The PDF rasterizes tldraw sketches (print layout can reflow their text); the note embeds SVG assets.
      const result = await project.run((store) =>
        format === "pdf" && BrowserWindow
          ? exportReportPdf({ ...input, store, BrowserWindow, app, tldrawPng: (snapshot) => renderSketchPng(snapshot, undefined, licenseKey) })
          : exportReportNote({ ...input, store, tldrawSvg: (snapshot) => renderSketchSvg(snapshot, undefined, licenseKey) }),
      );
      if (!result.ok) return false;
      if (format === "md") await openInNewTab(app, result.value);
      else new Notice(`Report saved to ${result.value.path}`);
      return true;
    },
  }).open();
}
