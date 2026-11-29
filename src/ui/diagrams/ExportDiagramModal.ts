import { Modal, Setting, type App } from "obsidian";
import type { DiagramFormat } from "../../services/diagram-export";

export class ExportDiagramModal extends Modal {
  private format: DiagramFormat = "svg";

  constructor(app: App, private readonly onsubmit: (format: DiagramFormat) => Promise<boolean>) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("Export diagram");
    new Setting(this.contentEl).setName("Format").addDropdown((dropdown) =>
      dropdown
        .addOption("svg", "SVG (vector)")
        .addOption("png", "PNG (image)")
        .setValue(this.format)
        .onChange((value) => (this.format = value as DiagramFormat)),
    );
    new Setting(this.contentEl).setName("Export").addButton((button) =>
      button
        .setButtonText("Export")
        .setCta()
        .onClick(async () => {
          if (await this.onsubmit(this.format)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
