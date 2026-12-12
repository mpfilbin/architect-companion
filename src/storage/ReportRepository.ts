import type { DiagramInfo } from "../domain/diagrams";
import { linkpathOf } from "../domain/notes";
import { inReport, withReportChoice, type ReportKind } from "../domain/report-inclusion";
import type { SketchInfo } from "../domain/sketches";
import type { FileEntry } from "../kernel/ports/FileSystem";
import type { Vault } from "../kernel/ports/Vault";
import type { DiagramRepository } from "./DiagramRepository";
import { isAllowedExport } from "./export-paths";
import type { NotesIndexFile } from "./NotesIndexFile";
import { projectPath } from "./paths";
import type { ProjectCore } from "./ProjectCore";
import { ensureFolder } from "./project-format";
import type { SketchRepository } from "./SketchRepository";

export interface ReportNote {
  title: string;
  missing: boolean;
  linktext: string;
  path: string | null;
  markdown: string;
}

/** What goes into the architecture report: the diagrams, sketches and notes chosen for it, and the files it writes. */
export class ReportRepository {
  constructor(
    private readonly core: ProjectCore,
    private readonly vault: Vault,
    private readonly diagrams: DiagramRepository,
    private readonly sketches: SketchRepository,
    private readonly noteIndex: NotesIndexFile,
  ) {}

  private get files() {
    return this.core.files;
  }

  /** The diagrams chosen for the report: all of them until a choice has been made. */
  async diagramsInReport(): Promise<DiagramInfo[]> {
    return inReport((await this.core.readMeta()).report, "diagram", this.diagrams.list());
  }

  /** The sketches chosen for the report: all of them until a choice has been made. */
  async sketchesInReport(): Promise<SketchInfo[]> {
    return inReport((await this.core.readMeta()).report, "sketch", this.sketches.list());
  }

  /** Puts a diagram or sketch in the report, or takes it out. The first choice writes the list of everything else as it is. */
  setIncluded(kind: ReportKind, fileName: string, include: boolean): Promise<void> {
    return this.core.serialize(async () => {
      if (kind === "diagram") this.diagrams.existing(fileName);
      else this.sketches.existing(fileName);
      const all = (kind === "diagram" ? this.diagrams.list() : this.sketches.list()).map((info) => info.fileName);
      // Not touchMeta, which ignores a failed save: the user asked for this one, so a failure must reach them.
      await this.core.changeMeta((meta) => ({ ...meta, updated: new Date().toISOString(), report: withReportChoice(meta.report, kind, all, fileName, include) }));
    });
  }

  /** The report's notes, resolved, with link text relative to `fromRelative` (a project-relative path). */
  async notes(fromRelative: string): Promise<ReportNote[]> {
    const { index } = await this.noteIndex.read();
    const from = projectPath(this.core.root, fromRelative);
    const out: ReportNote[] = [];
    for (const entry of index.report) {
      const file = this.noteIndex.resolve(entry);
      if (!file) {
        const linkpath = linkpathOf(entry);
        out.push({ title: linkpath.split("/").pop() ?? linkpath, missing: true, linktext: linkpath, path: null, markdown: "" });
      } else {
        out.push({
          title: file.basename,
          missing: false,
          linktext: this.vault.links.linktext(file.path, from),
          path: file.path,
          markdown: await this.files.readText(file.path),
        });
      }
    }
    return out;
  }

  exportExists(relative: string): boolean {
    return isAllowedExport(relative) && this.core.file(relative) !== null;
  }

  /** Writes a diagram export or report file. Only the fixed export locations are allowed (C-1). */
  writeExport(relative: string, data: ArrayBuffer | string): Promise<FileEntry> {
    return this.core.serialize(async () => {
      if (!isAllowedExport(relative)) throw new Error("Export path is not allowed");
      const path = projectPath(this.core.root, relative);
      if (this.files.file(path)) {
        await this.files.overwrite(path, data);
        return this.files.file(path)!;
      }
      await ensureFolder(this.files, path.slice(0, path.lastIndexOf("/")));
      return this.files.create(path, data);
    });
  }
}
