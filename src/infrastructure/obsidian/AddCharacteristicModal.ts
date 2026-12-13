import { Setting, type App, type ButtonComponent, type SearchComponent } from "obsidian";
import { FormModal } from "../../ui/modals/FormModal";
import { markRequired } from "../../ui/components/required";
import { fieldHelp } from "../../ui/components/help";
import type { CharacteristicDef } from "../../domain/catalog";
import { searchCharacteristics } from "../../domain/quality";
import { CharacteristicSuggest } from "./CharacteristicSuggest";

export class AddCharacteristicModal extends FormModal {
  private readonly available: CharacteristicDef[];

  private suggest: CharacteristicSuggest | null = null;

  /** `available` is listed alphabetically so a long catalog is easy to scan. */
  constructor(
    app: App,
    available: CharacteristicDef[],
    private readonly onadd: (catalogId: string) => void,
    private readonly ondismiss: () => void = () => {},
  ) {
    super(app);
    this.available = [...available].sort((a, b) => a.name.localeCompare(b.name));
  }

  onOpen(): void {
    this.titleEl.setText("Add characteristic");
    let search!: SearchComponent;
    let add!: ButtonComponent;
    let description: HTMLElement | null = null;
    // The box's text is the whole selection: only a characteristic's full name, picked or typed, can be added.
    const chosen = (): CharacteristicDef | undefined => {
      const typed = search.getValue().trim().toLowerCase();
      return this.available.find((def) => def.name.toLowerCase() === typed);
    };
    let recheck = (): void => {};
    const refresh = (): void => {
      const def = chosen();
      const typed = search.getValue().trim();
      add.setDisabled(!def);
      if (def) description?.setText(`${def.category}. ${def.definition}`);
      else if (typed && searchCharacteristics(this.available, typed).length === 0) description?.setText(`No characteristic matches "${typed}".`);
      else description?.setText("");
    };
    fieldHelp(new Setting(this.contentEl).setName("Characteristic"), "quality.characteristic").addSearch((component) => {
      search = component;
      component.setPlaceholder("Type to search").onChange(() => refresh());
      recheck = markRequired(component.inputEl, () => chosen() !== undefined);
    });
    description = this.contentEl.createDiv({ cls: "ac-muted ac-characteristic-description", attr: { "aria-live": "polite" } });
    new Setting(this.contentEl).setName("Add").addButton((button) => {
      add = button;
      button
        .setButtonText("Add")
        .setCta()
        .onClick(() => {
          const def = chosen();
          if (!def) return;
          // Before closing: closing without a choice is what tells the caller the box was dismissed.
          this.onadd(def.id);
          this.close();
        });
    });
    const suggest = new CharacteristicSuggest(this.app, search.inputEl, this.available);
    suggest.onSelect((def) => {
      search.setValue(def.name);
      // Setting the value sends no input event; the required marking is told directly (an event would reopen the list).
      recheck();
      suggest.close();
      refresh();
      add.buttonEl.focus(); // so a second Enter adds it
    });
    this.suggest = suggest;
    // Obsidian's clear button empties the box without an input event, which would leave the old list showing.
    search.clearButtonEl.addEventListener("click", () => {
      suggest.close();
      // After Obsidian has emptied the box.
      window.setTimeout(() => {
        recheck();
        refresh();
      }, 0);
    });
    refresh();
    // After Obsidian's own initial focus, which would land on the help icon.
    window.setTimeout(() => search.inputEl.focus(), 0);
  }

  onClose(): void {
    this.suggest?.close();
    this.suggest = null;
    this.contentEl.empty();
    this.ondismiss();
  }
}
