/** A vault file a note links to or embeds. */
export interface NoteFile {
  path: string;
  name: string;
  /** Everything after the first dot of the name, e.g. "png" or "excalidraw.md". */
  extension: string;
  size: number;
}

/** The files behind a note's embeds. `readText` and `readBinary` only receive files `resolve` returned. */
export interface LinkedFiles {
  /** The file a link to `target`, written in the note at `sourcePath`, opens; null when there is none. */
  resolve(target: string, sourcePath: string): NoteFile | null;
  readText(file: NoteFile): Promise<string>;
  readBinary(file: NoteFile): Promise<ArrayBuffer>;
}
