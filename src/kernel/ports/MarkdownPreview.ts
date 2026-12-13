/** Shows Markdown the way the vault does, with its links, embeds and plugins, and follows what the user clicks in it. */
export interface MarkdownPreview {
  /** Renders `markdown` into `el`, as if it were the note at `sourcePath`. Resolves the function that releases what the render set up. */
  render(markdown: string, el: HTMLElement, sourcePath: string): Promise<() => void>;
  /** Follows a link written in the note at `sourcePath`: in the current tab, or a new one. */
  openLink(href: string, sourcePath: string, inNewTab: boolean): void;
  /** Calls `listener` each time the file at `path` is modified, until the returned function is called. */
  watchFile(path: string, listener: () => void): () => void;
}
