import { ItemView, WorkspaceLeaf } from "obsidian";
import { mount, unmount } from "svelte";
import CompanionApp from "./CompanionApp.svelte";

export const VIEW_TYPE_COMPANION = "architect-companion-view";

/** Hosts the Svelte UI in a workspace leaf. */
export class CompanionView extends ItemView {
  private component: ReturnType<typeof mount> | null = null;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
  }

  getViewType(): string {
    return VIEW_TYPE_COMPANION;
  }

  getDisplayText(): string {
    return "Architect Companion";
  }

  getIcon(): string {
    return "drafting-compass";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("architect-companion-view");
    this.component = mount(CompanionApp, { target: this.contentEl, props: {} });
  }

  async onClose(): Promise<void> {
    if (this.component) {
      await unmount(this.component);
      this.component = null;
    }
  }
}
