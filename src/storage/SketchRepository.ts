import { joinPath } from "../domain/folders";
import { withReportRemoved } from "../domain/report-inclusion";
import { isValidSketchFileName, isValidSketchPath, parseSketch, sketchFileName, sketchTitle, type SketchDoc, type SketchInfo } from "../domain/sketches";
import type { FileEntry } from "../kernel/ports/FileSystem";
import type { FolderCatalog } from "./FolderCatalog";
import { pathTaken } from "./path-taken";
import { SKETCH_EXTENSION, projectPath } from "./paths";
import type { ProjectCore } from "./ProjectCore";

const SKETCH_INVALID = "Sketch file name is not valid";
const SKETCH_GONE = "That sketch no longer exists";

/** The sketches: drawings under sketches/, at any depth, grouped in the user's folders. */
export class SketchRepository {
  constructor(
    private readonly core: ProjectCore,
    private readonly folders: FolderCatalog,
  ) {}

  private get files() {
    return this.core.files;
  }

  list(): SketchInfo[] {
    return this.core
      .listTree("sketches", [SKETCH_EXTENSION])
      .filter((file) => isValidSketchFileName(file.name))
      .map((file) => this.info(file))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.fileName.localeCompare(b.fileName));
  }

  /** The sketch's file; throws when the name is not a safe one or the sketch is gone. */
  existing(fileName: string): FileEntry {
    if (!isValidSketchPath(fileName)) throw new Error(SKETCH_INVALID);
    const file = this.core.file(`sketches/${fileName}`);
    if (!file) throw new Error(SKETCH_GONE);
    return file;
  }

  private info(file: FileEntry): SketchInfo {
    const fileName = this.core.pathUnder("sketches", file);
    return { fileName, title: sketchTitle(file.name), updatedAt: file.mtime };
  }

  private doc(file: FileEntry, text: string): SketchDoc {
    const parsed = parseSketch(text);
    return { ...this.info(file), text, snapshot: parsed.snapshot, ...(parsed.problem ? { problem: parsed.problem } : {}) };
  }

  async read(fileName: string): Promise<SketchDoc> {
    const file = this.existing(fileName);
    return this.doc(file, await this.files.readTextFresh(file.path));
  }

  create(title: string, folder = ""): Promise<SketchDoc> {
    return this.core.serialize(async () => {
      this.folders.requireFolder("sketches", folder);
      const fileName = joinPath(folder, sketchFileName(title, (name) => pathTaken(this.files, projectPath(this.core.root, `sketches/${joinPath(folder, name)}`))));
      await this.core.writeText(`sketches/${fileName}`, "{}\n");
      await this.core.touchMeta();
      return this.read(fileName);
    });
  }

  save(fileName: string, text: string): Promise<SketchDoc> {
    return this.core.serialize(async () => {
      const file = this.existing(fileName);
      await this.files.update(file.path, () => text);
      await this.core.touchMeta();
      return this.doc(file, text);
    });
  }

  delete(fileName: string): Promise<void> {
    return this.core.serialize(async () => {
      const file = this.existing(fileName);
      await this.files.trash(file.path);
      await this.core.touchMeta((selection) => withReportRemoved(selection, "sketch", (path) => path === fileName));
    });
  }

  /** Renames a sketch to `title`, keeping its folder, and returns its new path. */
  rename(fileName: string, title: string): Promise<string> {
    return this.core.serialize(() => this.folders.renameItem("sketches", this.existing(fileName), fileName, SKETCH_EXTENSION, "sketch", title));
  }

  /** Moves a sketch into `folder` ("" for the top level) and returns its new path. */
  move(fileName: string, folder: string): Promise<string> {
    return this.core.serialize(() => this.folders.moveItem("sketches", this.existing(fileName), fileName, folder));
  }
}
