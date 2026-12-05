import { AbstractInputSuggest, type App } from "obsidian";
import type { CharacteristicDef } from "../../domain/catalog";
import { searchCharacteristics } from "../../domain/quality";

/** The dropdown under the characteristic search box: Obsidian's own, so the arrow keys, Enter and Escape behave as usual. */
export class CharacteristicSuggest extends AbstractInputSuggest<CharacteristicDef> {
  constructor(app: App, input: HTMLInputElement, private readonly available: CharacteristicDef[]) {
    super(app, input);
  }

  protected getSuggestions(query: string): CharacteristicDef[] {
    return searchCharacteristics(this.available, query);
  }

  renderSuggestion(def: CharacteristicDef, el: HTMLElement): void {
    el.createDiv({ text: def.name });
    el.createEl("small", { cls: "ac-muted", text: def.category });
  }
}
