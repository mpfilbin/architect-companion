import type { App } from "obsidian";
import type { DiagramExportFormat, ExportDestination } from "../../kernel/ports/Dialogs";
import { ExportFormatModal } from "../../ui/modals/ExportFormatModal";

/** The first format is the preselected one. */
const FORMATS: { id: DiagramExportFormat; label: string }[] = [
  { id: "svg", label: "SVG (vector)" },
  { id: "png", label: "PNG (white background)" },
  { id: "png-transparent", label: "PNG (transparent)" },
];

/** Asks which format to export a sketch in, and where to save it. */
export class ExportSketchModal extends ExportFormatModal<DiagramExportFormat> {
  constructor(app: App, onsubmit: (format: DiagramExportFormat, destination: ExportDestination) => Promise<boolean>, saveOutside = false) {
    super(app, { title: "Export sketch", help: "sketch.format", formats: FORMATS, saveOutside, onsubmit });
  }
}
