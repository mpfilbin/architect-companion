import { Modal, Setting, type App } from "obsidian";

export class ConfirmModal extends Modal {
  private confirmed = false;

  constructor(
    app: App,
    private readonly options: { title: string; message: string; confirmText: string },
    private readonly onConfirm: () => void,
    private readonly onCancel?: () => void,
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(this.options.title);
    this.contentEl.createEl("p", { text: this.options.message });
    new Setting(this.contentEl)
      .setName(this.options.confirmText)
      .addButton((button) => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((button) =>
        button
          .setButtonText(this.options.confirmText)
          .setWarning()
          .onClick(() => {
            this.confirmed = true;
            this.close();
            this.onConfirm();
          }),
      );
  }

  onClose(): void {
    this.contentEl.empty();
    if (!this.confirmed) this.onCancel?.();
  }
}

/** Asks the user to confirm an action. Resolves true on confirm, false on cancel or dismiss. */
export function confirmAction(app: App, options: { title: string; message: string; confirmText: string }): Promise<boolean> {
  return new Promise((resolve) => {
    new ConfirmModal(app, options, () => resolve(true), () => resolve(false)).open();
  });
}

/** Asks before navigation discards an editor's unsaved changes. Resolves true to discard. */
export function confirmDiscard(app: App): Promise<boolean> {
  return confirmAction(app, { title: "Discard unsaved changes?", message: "Your edits to this item have not been saved.", confirmText: "Discard" });
}
