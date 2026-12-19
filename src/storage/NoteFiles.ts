import { NOTES_FOLDER, NOTES_INDEX } from "../domain/notes";
import { isUnder } from "../kernel/folders";
import type { FileEntry } from "../kernel/ports/FileSystem";
import { isNoteFile } from "./NotesIndexFile";
import { projectPath } from "./paths";
import type { ProjectCore } from "./ProjectCore";

/** The project's own notes: the Markdown files under notes/. */
export class NoteFiles {
  constructor(private readonly core: ProjectCore) {}

  /** Project notes: .md files under notes/ at any depth, except the index and dot files or folders. */
  list(): FileEntry[] {
    const prefix = `${projectPath(this.core.root, NOTES_FOLDER)}/`;
    const index = projectPath(this.core.root, NOTES_INDEX);
    return this.core.files.files().filter((file) => {
      if (!file.path.startsWith(prefix) || file.path === index || !isNoteFile(file)) return false;
      return !file.path.slice(prefix.length).split("/").some((segment) => segment.startsWith("."));
    });
  }

  isProjectNote(file: FileEntry): boolean {
    return this.list().some((candidate) => candidate.path === file.path);
  }

  /** The vault paths of the project notes inside the folder at this vault path. */
  pathsIn(folderPath: string): string[] {
    return this.list().filter((note) => isUnder(note.path, folderPath)).map((note) => note.path);
  }
}
