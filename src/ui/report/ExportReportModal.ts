import { Modal, Setting, type App } from "obsidian";
import { fieldHelp } from "../components/help";

export type ReportExportFormat = "md" | "pdf";

export class ExportReportModal extends Modal {
  private format: ReportExportFormat = "md";

  constructor(app: App, private readonly options: { pdfAvailable: boolean; onsubmit: (format: ReportExportFormat) => Promise<boolean> }) {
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
    new Setting(this.contentEl).setName("Export").addButton((button) =>
      button
        .setButtonText("Export")
        .setCta()
        .onClick(async () => {
          if (await this.options.onsubmit(this.format)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
