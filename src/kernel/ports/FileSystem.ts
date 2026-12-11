/**
 * The vault, as the rest of the plugin sees it: files and folders addressed by vault-relative paths. The Obsidian
 * adapter is `infrastructure/obsidian/VaultFileSystem`; tests use an in-memory double that passes the same contract
 * (tests/contract/file-system.ts).
 */

export interface FileEntry {
  /** Vault-relative path, such as `Projects/Payments/architect.json`. */
  path: string;
  /** The last segment, with its extension. */
  name: string;
  /** The name without its extension. */
  basename: string;
  /** The extension without the dot; empty when there is none. */
  extension: string;
  /** When it last changed, in milliseconds. */
  mtime: number;
}

export type FileChange =
  | { type: "create" | "modify" | "delete"; path: string }
  | { type: "rename"; path: string; oldPath: string };

export interface FileSystem {
  /** The file at `path`, or null when there is none (or it is a folder). */
  file(path: string): FileEntry | null;
  /** Whether a folder has this path. */
  isFolder(path: string): boolean;
  /** Every file in the vault. */
  files(): FileEntry[];
  /** Every folder's path, without the vault root. */
  folders(): string[];
  /** The text of a file. It may lag behind an edit made outside Obsidian; use `readTextFresh` when that matters. */
  readText(path: string): Promise<string>;
  /** The text of a file, read from disk. */
  readTextFresh(path: string): Promise<string>;
  /** Creates a file; fails when the path is taken or its folder does not exist. */
  create(path: string, data: string | ArrayBuffer): Promise<FileEntry>;
  /** Replaces the content of an existing file. */
  overwrite(path: string, data: string | ArrayBuffer): Promise<void>;
  /** Changes a file's text in one atomic step: `change` gets the text as it is now. Resolves to the new text. */
  update(path: string, change: (text: string) => string): Promise<string>;
  /** Creates a folder, and any missing folders above it; fails when the path is taken. */
  createFolder(path: string): Promise<void>;
  /** Moves or renames a file or folder, updating links to it as the user's settings say. */
  rename(path: string, to: string): Promise<void>;
  /** Moves a file or folder to the trash; rejects, leaving it in place, when that fails. */
  trash(path: string): Promise<void>;
  /** Calls `listener` for every change in the vault until the returned function is called. */
  watch(listener: (change: FileChange) => void): () => void;
}
