import type { App } from "obsidian";
import type { DiagramFormat } from "../../services/diagram-export";
import { ExportFormatModal } from "../modals/ExportFormatModal";

export class ExportDiagramModal extends ExportFormatModal<DiagramFormat> {
  constructor(app: App, onsubmit: (format: DiagramFormat) => Promise<boolean>) {
    super(app, { title: "Export diagram", formats: [{ id: "svg", label: "SVG (vector)" }, { id: "png", label: "PNG (image)" }], help: "diagram.format", onsubmit });
  }
}
