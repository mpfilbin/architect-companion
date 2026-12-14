import { Setting, type App, type ButtonComponent, type DropdownComponent } from "obsidian";
import { FormModal } from "./FormModal";
import { markRequired } from "../../ui/components/required";
import { obsidianIcons } from "./ObsidianIcons";
import { addHelpIcon } from "../../ui/components/help";
import { fieldHelp } from "./field-help";
import { FIELD_HELP } from "../../ui/field-help";
import { BUSINESS_BLOCK_KINDS, blockKindGroups, blockNeedsChange, businessKindGroups } from "../../domain/architecture";
import { BLOCK_DOMAINS, BLOCK_STATES } from "../../domain/gaps";
import type { BlockDomain, BlockState, BuildingBlock } from "../../domain/types";
import type { BlockDialogOptions } from "../../kernel/ports/Dialogs";

export type BlockModalOptions = BlockDialogOptions;

/** A divider option between the style's kinds and the common kinds; disabled, so it cannot be chosen. */
const KIND_DIVIDER = "__divider__";

/** The app's "Add building block" dialog; edit mode adds technology and dependencies. */
export class BlockModal extends FormModal {
  private draft: BuildingBlock;

  constructor(app: App, private readonly options: BlockModalOptions) {
    super(app);
    this.draft = { ...options.block, dependsOn: [...options.block.dependsOn] };
  }

  onOpen(): void {
    const { mode, kinds, others } = this.options;
    const { contentEl } = this;
    this.titleEl.setText(mode === "add" ? "Add building block" : "Edit building block");
    // The button stays off until the block can be saved: it has a name, and says what changes unless it is retained.
    let confirmButton: ButtonComponent | null = null;
    const updateConfirm = (): void => {
      confirmButton?.setDisabled(this.draft.name.trim() === "" || blockNeedsChange(this.draft));
    };
    fieldHelp(new Setting(contentEl).setName("Name"), "block.name").addText((text) => {
      text.setValue(this.draft.name).onChange((value) => {
        this.draft.name = value;
        updateConfirm();
      });
      markRequired(text.inputEl);
    });
    // The domain decides which kinds are offered, so it comes first. A business block has its own kinds.
    const business = () => this.draft.domain === "business";
    const firstKind = () => (business() ? BUSINESS_BLOCK_KINDS[0] : kinds[0] ?? "");
    // A block without a kind would show the first option while keeping ""; make them agree.
    if (!this.draft.kind) this.draft.kind = firstKind();
    // Changing the domain replaces a kind that belongs to the other side with the new domain's first.
    const fitKind = () => {
      if (BUSINESS_BLOCK_KINDS.includes(this.draft.kind) !== business()) this.draft.kind = firstKind();
    };
    let kindChoice: DropdownComponent | null = null;
    const fillKinds = () => {
      const dropdown = kindChoice;
      if (!dropdown) return;
      const groups = business() ? businessKindGroups(this.draft.kind) : blockKindGroups(kinds, this.draft.kind);
      dropdown.selectEl.replaceChildren();
      for (const kind of groups.style) dropdown.addOption(kind, kind);
      if (groups.style.length > 0 && groups.common.length > 0) {
        dropdown.addOption(KIND_DIVIDER, "──────────");
        dropdown.selectEl.querySelector<HTMLOptionElement>(`option[value="${KIND_DIVIDER}"]`)?.setAttribute("disabled", "");
      }
      for (const kind of groups.common) dropdown.addOption(kind, kind);
      dropdown.setValue(this.draft.kind);
    };
    // Business blocks are not built with a technology, so that field is left out for them.
    let technology: Setting | null = null;
    const showTechnology = () => technology?.settingEl.classList.toggle("ac-hidden", business());
    fieldHelp(new Setting(contentEl).setName("Domain"), "block.domain").addDropdown((dropdown) => {
      dropdown.addOption("", "Not set");
      for (const domain of BLOCK_DOMAINS) dropdown.addOption(domain.value, domain.label);
      dropdown.setValue(this.draft.domain).onChange((value) => {
        this.draft.domain = value as BlockDomain;
        fitKind();
        fillKinds();
        showTechnology();
      });
    });
    fieldHelp(new Setting(contentEl).setName("Kind"), "block.kind").addDropdown((dropdown) => {
      kindChoice = dropdown;
      fillKinds();
      dropdown.onChange((value) => (this.draft.kind = value));
    });
    // What the block is changed to is only asked for once it is not simply retained.
    let change: Setting | null = null;
    let changeInput: HTMLTextAreaElement | null = null;
    const showChange = () => change?.settingEl.classList.toggle("ac-hidden", this.draft.state === "retained");
    const markChange = () => {
      const invalid = blockNeedsChange(this.draft);
      changeInput?.classList.toggle("ac-invalid", invalid);
      changeInput?.setAttribute("aria-invalid", String(invalid));
    };
    fieldHelp(new Setting(contentEl).setName("State"), "block.state").addDropdown((dropdown) => {
      for (const state of BLOCK_STATES) dropdown.addOption(state.value, `${state.label}: ${state.detail}`);
      dropdown.setValue(this.draft.state).onChange((value) => {
        this.draft.state = value as BlockState;
        showChange();
        markChange();
        updateConfirm();
      });
    });
    change = fieldHelp(new Setting(contentEl).setName("What changes"), "block.change").addTextArea((text) => {
      text.inputEl.rows = 3;
      changeInput = text.inputEl as HTMLTextAreaElement;
      text.setValue(this.draft.change).onChange((value) => {
        this.draft.change = value;
        markChange();
        updateConfirm();
      });
    });
    change.settingEl.classList.add("ac-setting-stacked");
    showChange();
    markChange();
    // Stacked: the label on top and a full-width, taller text box below.
    const responsibility = fieldHelp(new Setting(contentEl).setName("Responsibility"), "block.responsibility").addTextArea((text) => {
      text.inputEl.rows = 6;
      text.setValue(this.draft.responsibility).onChange((value) => (this.draft.responsibility = value));
    });
    responsibility.settingEl.classList.add("ac-setting-stacked");
    if (mode === "edit") {
      technology = fieldHelp(new Setting(contentEl).setName("Technology"), "block.technology")
        .addText((text) => text.setValue(this.draft.technology).onChange((value) => (this.draft.technology = value)));
      showTechnology();
      if (others.length > 0) {
        const heading = contentEl.createEl("h4", { text: "Depends on", cls: "ac-field-label" });
        addHelpIcon(obsidianIcons, heading, FIELD_HELP["block.dependsOn"]);
        for (const other of others) {
          new Setting(contentEl)
            .setName(other.name)
            .setDesc(other.kind)
            .addToggle((toggle) =>
              toggle.setValue(this.draft.dependsOn.includes(other.id)).onChange((on) => {
                const rest = this.draft.dependsOn.filter((id) => id !== other.id);
                this.draft.dependsOn = on ? [...rest, other.id] : rest;
              }),
            );
        }
      }
    }
    const confirm = mode === "add" ? "Add" : "Save";
    new Setting(contentEl).setName(confirm).addButton((button) => {
      confirmButton = button;
      button.setButtonText(confirm).setCta().onClick(() => this.submit());
      updateConfirm();
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private async submit(): Promise<void> {
    await this.once(async () => {
      if (await this.options.onsubmit({ ...this.draft, dependsOn: [...this.draft.dependsOn] })) this.close();
    });
  }
}
