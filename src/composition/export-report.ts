import { Notice, type App } from "obsidian";
import { get } from "svelte/store";
import type { DiagramRenderer, SettingsStore } from "../plugin-contract";
import { REPORT_NOTE, REPORT_PDF, buildPortableReport, buildReportPdf, exportReportNote, exportReportPdf } from "../report/report-export";
import type { SaveOutside } from "../kernel/ports/ExternalSaver";
import type { PdfRenderer } from "../kernel/ports/PdfRenderer";
import { resolvePdfRenderer } from "../infrastructure/obsidian/pdf";
import { resolveSaveOutside } from "../infrastructure/obsidian/external-saver";
import { confirmAction } from "../infrastructure/obsidian/ConfirmModal";
import { saveOutsideVault } from "../ui/save-outside-vault";
import { openInNewTab } from "../infrastructure/obsidian/obsidian-actions";
import { tldrawSketchRenderer } from "../infrastructure/tldraw/sketch-renderer";
import { obsidianLinkedFiles } from "../infrastructure/obsidian/linked-files";
import { obsidianMermaid } from "../infrastructure/obsidian/mermaid";
import type { ProjectState } from "../ui/state";
import { ExportReportModal } from "../infrastructure/obsidian/ExportReportModal";

/** "Export report": format modal → replace confirmation → write → open the note (or report where the PDF went). */
export function openExportReport(
  app: App,
  plugin: DiagramRenderer & SettingsStore,
  project: ProjectState,
  pdf: PdfRenderer | null = resolvePdfRenderer(),
  saveOutside: SaveOutside | null = resolveSaveOutside(),
): void {
  new ExportReportModal(app, {
    pdfAvailable: pdf !== null,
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
      const input = {
        kroki: plugin.kroki,
        mermaid: obsidianMermaid,
        sketches: tldrawSketchRenderer(plugin.settings.tldrawLicenseKey),
        files: obsidianLinkedFiles(app),
        snapshot: view.snapshot,
      };
      if (outside) {
        // Outside the vault: one file at the chosen place; nothing is written to the project and no note is opened.
        const built = await project.run(async (store) =>
          format === "pdf" && pdf ? buildReportPdf({ ...input, store, pdf }) : buildPortableReport({ ...input, store }),
        );
        return built.ok ? saveOutsideVault(saveOutside, { name: relative, data: built.value }, project.notifier) : false;
      }
      const result = await project.run((store) => (format === "pdf" && pdf ? exportReportPdf({ ...input, store, pdf }) : exportReportNote({ ...input, store })));
      if (!result.ok) return false;
      if (format === "md") await openInNewTab(app, result.value);
      else new Notice(`Report saved to ${result.value.path}`);
      return true;
    },
  }).open();
}
