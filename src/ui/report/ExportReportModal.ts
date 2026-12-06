import { Setting, type App } from "obsidian";
import { FormModal } from "../modals/FormModal";
import { fieldHelp } from "../components/help";
import { addDestinationSetting, type ExportDestination } from "../modals/export-destination";

export type ReportExportFormat = "md" | "pdf";

export class ExportReportModal extends FormModal {
  private format: ReportExportFormat = "md";
  private destination: ExportDestination = "project";

  constructor(app: App, private readonly options: { pdfAvailable: boolean; saveOutside?: boolean; onsubmit: (format: ReportExportFormat, destination: ExportDestination) => Promise<boolean> }) {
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
    if (this.options.saveOutside) addDestinationSetting(this.contentEl, (destination) => (this.destination = destination));
    new Setting(this.contentEl).setName("Export").addButton((button) =>
      button
        .setButtonText("Export")
        .setCta()
        .onClick(async () => {
          if (await this.options.onsubmit(this.format, this.destination)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
