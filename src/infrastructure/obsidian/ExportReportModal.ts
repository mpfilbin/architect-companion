import { Setting, type App } from "obsidian";
import { FormModal } from "./FormModal";
import { fieldHelp } from "./field-help";
import type { ExportDestination } from "../../kernel/ports/Dialogs";
import { addDestinationSetting } from "./destination-setting";

export type ReportExportFormat = "md" | "pdf";

export class ExportReportModal extends FormModal {
  private format: ReportExportFormat = "md";
  private destination: ExportDestination = "project";

  constructor(app: App, private readonly options: { pdfAvailable: boolean; saveOutside?: boolean; krokiHost?: string; onsubmit: (format: ReportExportFormat, destination: ExportDestination) => Promise<boolean> }) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("Export report");
    fieldHelp(new Setting(this.contentEl).setName("Format"), "report.format").addDropdown((dropdown) => {
      dropdown.addOption("md", "Markdown note");
      if (this.options.pdfAvailable) dropdown.addOption("pdf", "PDF");
      dropdown.setValue(this.format).onChange((value) => (this.format = value as ReportExportFormat));
    });
    if (!this.options.pdfAvailable) {
      this.contentEl.createEl("p", {
        cls: "ac-hint",
        text: "PDF export isn't available in this Obsidian version. Export the Markdown note and use Obsidian's Export to PDF.",
      });
    }
    if (this.options.krokiHost) {
      // Rendering the report's diagrams is the one place a whole project's sources leave at once.
      this.contentEl.createEl("p", { cls: "ac-hint", text: `Diagrams that are not Mermaid are sent to ${this.options.krokiHost} to be drawn in the report.` });
    }
    if (this.options.saveOutside) addDestinationSetting(this.contentEl, (destination) => (this.destination = destination));
    new Setting(this.contentEl).setName("Export").addButton((button) =>
      button
        .setButtonText("Export")
        .setCta()
        .onClick(async () => {
          await this.once(async () => {
            // A PDF takes seconds to build: say so, and keep the button from being pressed again.
            button.setDisabled(true).setButtonText("Exporting…");
            try {
              if (await this.options.onsubmit(this.format, this.destination)) this.close();
            } finally {
              button.setDisabled(false).setButtonText("Export");
            }
          });
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
