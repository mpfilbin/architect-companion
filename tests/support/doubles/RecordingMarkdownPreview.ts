import type { MarkdownPreview } from "../../../src/kernel/ports/MarkdownPreview";

/** A `MarkdownPreview` that shows the markdown as text, keeps what it was asked, and lets a test modify a watched file. */
export class RecordingMarkdownPreview implements MarkdownPreview {
  readonly renders: { markdown: string; sourcePath: string }[] = [];
  readonly links: { href: string; sourcePath: string; inNewTab: boolean }[] = [];
  /** How many renders have been released. */
  released = 0;
  /** Makes the next render fail with this error. */
  failWith: Error | null = null;
  private readonly watchers: { path: string; listener: () => void }[] = [];

  async render(markdown: string, el: HTMLElement, sourcePath: string): Promise<() => void> {
    if (this.failWith) throw this.failWith;
    this.renders.push({ markdown, sourcePath });
    const pre = el.ownerDocument.createElement("pre");
    pre.textContent = markdown;
    el.appendChild(pre);
    return () => {
      this.released++;
    };
  }

  openLink(href: string, sourcePath: string, inNewTab: boolean): void {
    this.links.push({ href, sourcePath, inNewTab });
  }

  watchFile(path: string, listener: () => void): () => void {
    const watcher = { path, listener };
    this.watchers.push(watcher);
    return () => {
      this.watchers.splice(this.watchers.indexOf(watcher), 1);
    };
  }

  /** How many listeners are watching this file now. */
  watching(path: string): number {
    return this.watchers.filter((watcher) => watcher.path === path).length;
  }

  /** Tells the listeners of this file that it was modified. */
  modified(path: string): void {
    for (const watcher of this.watchers.filter((candidate) => candidate.path === path)) watcher.listener();
  }
}
