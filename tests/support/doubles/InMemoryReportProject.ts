import { diagramTitle, diagramTypeForFile, type DiagramDoc, type DiagramInfo } from "../../../src/domain/diagrams";
import { parseSketch, sketchTitle, type SketchDoc, type SketchInfo } from "../../../src/domain/sketches";
import type { FileEntry } from "../../../src/kernel/ports/FileSystem";
import type { ReportNote } from "../../../src/project/ports/ProjectData";
import type { ReportProject } from "../../../src/report/ports/ReportProject";

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

/**
 * A `ReportProject` held in memory. Everything added is in the report until `takeOut` leaves it out; what is written
 * is kept in `written`, by project-relative path.
 */
export class InMemoryReportProject implements ReportProject {
  private readonly diagrams = new Map<string, string>();
  private readonly sketches = new Map<string, string>();
  private readonly notes = new Map<string, string>();
  private readonly left = new Set<string>();
  readonly written = new Map<string, ArrayBuffer | string>();

  constructor(readonly root = "P") {}

  addDiagram(fileName: string, source: string): this {
    this.diagrams.set(fileName, source);
    return this;
  }

  addSketch(fileName: string, text: string): this {
    this.sketches.set(fileName, text);
    return this;
  }

  addNote(title: string, markdown: string): this {
    this.notes.set(title, markdown);
    return this;
  }

  takeOut(fileName: string): void {
    this.left.add(fileName);
  }

  /** The text written to `relative`, or undefined. */
  text(relative: string): string | undefined {
    const found = this.written.get(relative);
    return typeof found === "string" ? found : undefined;
  }

  private diagram(fileName: string): DiagramDoc {
    const source = this.diagrams.get(fileName);
    if (source === undefined) throw new Error(`No such diagram: ${fileName}`);
    return { fileName, title: diagramTitle(baseName(fileName)), type: diagramTypeForFile(fileName)!, updatedAt: 0, source };
  }

  async reportDiagrams(): Promise<DiagramInfo[]> {
    return [...this.diagrams.keys()].filter((name) => !this.left.has(name)).map((name) => this.diagram(name));
  }

  async readDiagram(fileName: string): Promise<DiagramDoc> {
    return this.diagram(fileName);
  }

  async reportSketches(): Promise<SketchInfo[]> {
    return [...this.sketches.keys()].filter((name) => !this.left.has(name)).map((fileName) => ({ fileName, title: sketchTitle(fileName), updatedAt: 0 }));
  }

  async readSketch(fileName: string): Promise<SketchDoc> {
    const text = this.sketches.get(fileName);
    if (text === undefined) throw new Error(`No such sketch: ${fileName}`);
    return { fileName, title: sketchTitle(fileName), updatedAt: 0, text, ...parseSketch(text) };
  }

  async reportNotes(): Promise<ReportNote[]> {
    return [...this.notes].map(([title, markdown]) => ({ title, missing: false, linktext: title, path: `${this.root}/notes/${title}.md`, markdown }));
  }

  async writeExport(relative: string, data: ArrayBuffer | string): Promise<FileEntry> {
    this.written.set(relative, data);
    const name = baseName(relative);
    const dot = name.lastIndexOf(".");
    return { path: `${this.root}/${relative}`, name, basename: name.slice(0, dot), extension: name.slice(dot + 1), mtime: 0 };
  }
}
