import {
  diagramExtension,
  diagramFileName,
  diagramTitle,
  diagramTypeForFile,
  isDiagramType,
  isValidDiagramFileName,
  isValidDiagramPath,
  withTrailingNewline,
  type DiagramDoc,
  type DiagramInfo,
} from "../domain/diagrams";
import { joinPath } from "../domain/folders";
import { withReportRemoved } from "../domain/report-inclusion";
import type { FileEntry } from "../kernel/ports/FileSystem";
import type { FolderCatalog } from "./FolderCatalog";
import { pathTaken } from "./path-taken";
import { DIAGRAM_EXTENSIONS, projectPath } from "./paths";
import type { ProjectCore } from "./ProjectCore";

const DIAGRAM_INVALID = "Diagram file name is not valid";
const DIAGRAM_GONE = "That diagram no longer exists";

/** The diagrams: text files under diagrams/, at any depth, grouped in the user's folders. */
export class DiagramRepository {
  constructor(
    private readonly core: ProjectCore,
    private readonly folders: FolderCatalog,
  ) {}

  private get files() {
    return this.core.files;
  }

  list(): DiagramInfo[] {
    return this.core
      .listTree("diagrams", DIAGRAM_EXTENSIONS)
      .filter((file) => isValidDiagramFileName(file.name))
      .map((file) => this.info(file))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.fileName.localeCompare(b.fileName));
  }

  /** The diagram's file, or null when the name is not a safe one or there is none. */
  file(fileName: string): FileEntry | null {
    if (!isValidDiagramPath(fileName)) return null;
    return this.core.file(`diagrams/${fileName}`);
  }

  /** The diagram's file; throws when the name is not a safe one or the diagram is gone. */
  existing(fileName: string): FileEntry {
    if (!isValidDiagramPath(fileName)) throw new Error(DIAGRAM_INVALID);
    const file = this.core.file(`diagrams/${fileName}`);
    if (!file) throw new Error(DIAGRAM_GONE);
    return file;
  }

  private info(file: FileEntry): DiagramInfo {
    const fileName = this.core.pathUnder("diagrams", file);
    return { fileName, title: diagramTitle(file.name), type: diagramTypeForFile(file.name) ?? "", updatedAt: file.mtime };
  }

  async read(fileName: string): Promise<DiagramDoc> {
    const file = this.existing(fileName);
    return { ...this.info(file), source: await this.files.readTextFresh(file.path) };
  }

  create(title: string, type: string, source: string, folder = ""): Promise<DiagramDoc> {
    return this.core.serialize(async () => {
      if (!isDiagramType(type)) throw new Error("Choose a supported diagram type");
      this.folders.requireFolder("diagrams", folder);
      const fileName = joinPath(folder, diagramFileName(title, type, (name) => pathTaken(this.files, projectPath(this.core.root, `diagrams/${joinPath(folder, name)}`))));
      await this.core.writeText(`diagrams/${fileName}`, withTrailingNewline(source));
      await this.core.touchMeta();
      return this.read(fileName);
    });
  }

  saveSource(fileName: string, source: string): Promise<DiagramDoc> {
    return this.core.serialize(async () => {
      const file = this.existing(fileName);
      const text = withTrailingNewline(source);
      await this.files.update(file.path, () => text);
      await this.core.touchMeta();
      return { ...this.info(file), source: text };
    });
  }

  delete(fileName: string): Promise<void> {
    return this.core.serialize(async () => {
      const file = this.existing(fileName);
      await this.files.trash(file.path);
      await this.core.touchMeta((selection) => withReportRemoved(selection, "diagram", (path) => path === fileName));
    });
  }

  /** Renames a diagram to `title`, keeping its folder and type, and returns its new path. */
  rename(fileName: string, title: string): Promise<string> {
    return this.core.serialize(() => {
      const file = this.existing(fileName);
      return this.folders.renameItem("diagrams", file, fileName, diagramExtension(diagramTypeForFile(file.name)!), "diagram", title);
    });
  }

  /** Moves a diagram into `folder` ("" for the top level) and returns its new path. */
  move(fileName: string, folder: string): Promise<string> {
    return this.core.serialize(() => this.folders.moveItem("diagrams", this.existing(fileName), fileName, folder));
  }
}
