import { AbstractInputSuggest, setIcon, type App } from "obsidian";
import type { CharacteristicDef } from "../../domain/catalog";
import { searchCharacteristics } from "../../domain/quality";

/**
 * The dropdown under the characteristic search box: Obsidian's own, so the arrow keys, Enter and Escape behave as usual.
 * Obsidian would also open it whenever the box gains focus; here only typing or the dropdown button does.
 */
export class CharacteristicSuggest extends AbstractInputSuggest<CharacteristicDef> {
  /** What to list when Obsidian next asks. */
  private wanted: "nothing" | "matches" | "all" = "nothing";
  private listShown = false;
  private readonly toggleEl: HTMLButtonElement;

  /** `input` must already be in its search box, which gets the dropdown button. */
  constructor(app: App, private readonly input: HTMLInputElement, private readonly available: CharacteristicDef[]) {
    super(app, input);
    // Capturing, so this runs before Obsidian's own input listener asks for suggestions.
    input.addEventListener("input", () => (this.wanted = "matches"), { capture: true });
    const box = input.parentElement!;
    box.classList.add("ac-characteristic-search");
    this.toggleEl = box.createEl("button", {
      cls: "clickable-icon ac-characteristic-toggle",
      attr: { type: "button", "aria-label": "Show all characteristics", "aria-expanded": "false" },
    });
    setIcon(this.toggleEl, "chevron-down");
    this.toggleEl.addEventListener("mousedown", (event) => event.preventDefault()); // leave the box focused
    this.toggleEl.addEventListener("click", () => this.toggle());
  }

  protected getSuggestions(query: string): CharacteristicDef[] {
    if (this.wanted === "nothing") return [];
    return this.wanted === "all" ? [...this.available] : searchCharacteristics(this.available, query);
  }

  renderSuggestion(def: CharacteristicDef, el: HTMLElement): void {
    el.createDiv({ text: def.name });
    el.createEl("small", { cls: "ac-muted", text: def.category });
  }

  open(): void {
    super.open();
    this.showing(true);
  }

  close(): void {
    super.close();
    this.wanted = "nothing";
    this.showing(false);
  }

  private showing(shown: boolean): void {
    this.listShown = shown;
    this.toggleEl?.setAttribute("aria-expanded", String(shown));
  }

  /** The dropdown button: closes an open list, otherwise lists every characteristic, whatever is in the box. */
  private toggle(): void {
    if (this.listShown) {
      this.close();
      return;
    }
    // Obsidian asks for suggestions when the box gains focus, so a box that already has it gives it up first.
    this.input.blur();
    this.wanted = "all";
    this.input.focus();
  }
}
