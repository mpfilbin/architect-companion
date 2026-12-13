import { Component, MarkdownRenderer, type App } from "obsidian";
import type { MarkdownPreview } from "../../kernel/ports/MarkdownPreview";

/** The `MarkdownPreview` port over Obsidian's renderer and workspace. */
export class ObsidianMarkdownPreview implements MarkdownPreview {
  constructor(private readonly app: App) {}

  async render(markdown: string, el: HTMLElement, sourcePath: string): Promise<() => void> {
    const component = new Component();
    component.load();
    try {
      await MarkdownRenderer.render(this.app, markdown, el, sourcePath, component);
    } catch (error) {
      component.unload();
      throw error;
    }
    return () => component.unload();
  }

  openLink(href: string, sourcePath: string, inNewTab: boolean): void {
    void this.app.workspace.openLinkText(href, sourcePath, inNewTab);
  }

  watchFile(path: string, listener: () => void): () => void {
    const ref = this.app.vault.on("modify", (changed: { path: string }) => {
      if (changed.path === path) listener();
    });
    return () => this.app.vault.offref(ref);
  }
}
