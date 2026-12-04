import { Modal, Setting, type App } from "obsidian";
import type { SketchEngine } from "../../domain/sketches";
import { addFolderField } from "../components/folder-field";
import { fieldHelp } from "../components/help";

export class NewSketchModal extends Modal {
  private title = "";
  private engine: SketchEngine = "tldraw";

  private folder: string;

  constructor(
    app: App,
    private readonly onsubmit: (title: string, engine: SketchEngine, folder: string) => Promise<boolean>,
    private readonly options: { excalidraw: boolean; folders?: string[]; folder?: string } = { excalidraw: false },
  ) {
    super(app);
    this.folder = options.folder ?? "";
  }

  onOpen(): void {
    this.titleEl.setText("New sketch");
    fieldHelp(new Setting(this.contentEl).setName("Name"), "sketch.name").addText((text) => text.setPlaceholder("Context sketch").onChange((value) => (this.title = value)));
    addFolderField(this.contentEl, { name: "Folder", help: "sketch.folder", folders: this.options.folders ?? [], value: this.folder, onchange: (value) => (this.folder = value) });
    if (this.options.excalidraw) {
      fieldHelp(new Setting(this.contentEl).setName("Editor"), "sketch.editor").addDropdown((dropdown) =>
        dropdown
          .addOption("tldraw", "tldraw")
          .addOption("excalidraw", "Excalidraw")
          .setValue(this.engine)
          .onChange((value) => (this.engine = value as SketchEngine)),
      );
    }
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          if (await this.onsubmit(this.title, this.engine, this.folder)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
