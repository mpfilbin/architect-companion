import { Modal, type App } from "obsidian";

/**
 * Whether Enter, pressed where this event happened, should press the dialog's main button. Not when the key is part
 * of typing (a new line in a text area, an input method choosing a character), when it is held down, or when the
 * focus is on something Enter already does: a button or link, or a drop-down list.
 */
function enterSubmits(event: KeyboardEvent): boolean {
  if (event.isComposing || event.repeat) return false;
  const target = event.target;
  if (!(target instanceof HTMLElement)) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return false;
  return !target.closest("button, a, summary, [role='button']");
}

/**
 * A dialog with a form. Enter in a field presses its main button (the call-to-action one: Save, Add, Create, Export),
 * so the dialog is finished from the keyboard. A dialog without such a button, such as a confirmation, is left alone.
 */
export abstract class FormModal extends Modal {
  private running = false;

  /**
   * Runs what the main button does, once at a time: a second click or Enter while the first is still working (a file
   * being written, a PDF being built) is ignored, instead of creating a duplicate or running the export twice.
   */
  protected async once(work: () => Promise<void>): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await work();
    } finally {
      this.running = false;
    }
  }

  constructor(app: App) {
    super(app);
    this.scope.register([], "Enter", (event) => {
      if (!enterSubmits(event)) return true;
      const submit = this.contentEl.querySelector<HTMLButtonElement>("button.mod-cta");
      if (!submit || submit.disabled) return true;
      submit.click();
      // Handled: the key press is not passed on to the field.
      return false;
    });
  }
}
