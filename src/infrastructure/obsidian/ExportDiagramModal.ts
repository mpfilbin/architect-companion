import type { App } from "obsidian";
import type { DiagramFormat } from "../../services/diagram-export";
import type { ExportDestination } from "../../ui/modals/export-destination";
import { ExportFormatModal } from "../../ui/modals/ExportFormatModal";

/** The first format is the preselected one. */
const MERMAID_FORMATS: { id: DiagramFormat; label: string }[] = [
  { id: "png", label: "PNG (image)" },
  { id: "png-transparent", label: "PNG (transparent)" },
  { id: "svg", label: "SVG (vector)" },
];

/** Kroki decides the background of other types' exports, so they have one PNG. */
const KROKI_FORMATS: { id: DiagramFormat; label: string }[] = [
  { id: "svg", label: "SVG (vector)" },
  { id: "png", label: "PNG (image)" },
];

export class ExportDiagramModal extends ExportFormatModal<DiagramFormat> {
  constructor(app: App, type: string, onsubmit: (format: DiagramFormat, destination: ExportDestination) => Promise<boolean>, saveOutside = false) {
    const mermaid = type === "mermaid";
    super(app, { title: "Export diagram", formats: mermaid ? MERMAID_FORMATS : KROKI_FORMATS, help: mermaid ? "diagram.mermaidFormat" : "diagram.format", saveOutside, onsubmit });
  }
}
