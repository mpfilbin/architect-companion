import { isValidItemPath } from "../kernel/folders";
import { slugify } from "../kernel/slug";

/** The app's diagram types and their source-file extensions (project-store.ts). */
export const DIAGRAM_TYPE_EXTENSIONS: Record<string, string> = {
  plantuml: ".puml",
  c4plantuml: ".c4",
  mermaid: ".mmd",
  graphviz: ".dot",
  d2: ".d2",
  structurizr: ".dsl",
  bpmn: ".bpmn",
  excalidraw: ".excalidraw",
  ditaa: ".ditaa",
  blockdiag: ".diag",
  erd: ".erd",
};

export interface DiagramInfo {
  /** The file's path under diagrams/ ("payments/context.puml"); just its name at the top level. */
  fileName: string;
  title: string;
  type: string;
  /** File modification time, ms. */
  updatedAt: number;
}

export interface DiagramDoc extends DiagramInfo {
  /** The raw file text. */
  source: string;
}

export function isDiagramType(type: string): boolean {
  return Object.prototype.hasOwnProperty.call(DIAGRAM_TYPE_EXTENSIONS, type);
}

export function diagramTypeForFile(fileName: string): string | null {
  const found = Object.entries(DIAGRAM_TYPE_EXTENSIONS).find(([, ext]) => fileName.endsWith(ext));
  return found ? found[0] : null;
}

export function diagramExtension(type: string): string {
  if (!isDiagramType(type)) throw new Error("Choose a supported diagram type");
  return DIAGRAM_TYPE_EXTENSIONS[type];
}

/** The app's titleFromFile: drop the extension, split on "-", capitalize each part. */
export function diagramTitle(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "");
  return base
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function isValidDiagramFileName(name: string): boolean {
  if (typeof name !== "string" || !name || name.startsWith(".") || name.includes("/") || name.includes("\\")) return false;
  const type = diagramTypeForFile(name);
  return type !== null && name.length > DIAGRAM_TYPE_EXTENSIONS[type].length;
}

/** A diagram file name, optionally inside folders under diagrams/. */
export function isValidDiagramPath(path: string): boolean {
  return isValidItemPath(path, isValidDiagramFileName);
}

export function diagramFileName(title: string, type: string, taken: (name: string) => boolean): string {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("Diagram name is required");
  const ext = diagramExtension(type);
  const base = slugify(trimmed);
  let name = `${base}${ext}`;
  for (let suffix = 2; taken(name); suffix += 1) name = `${base}-${suffix}${ext}`;
  return name;
}

/** Line breaks as "\n": CodeMirror reads "\r\n" and a bare "\r" as breaks too, so the editor and the file must agree. */
export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

export function withTrailingNewline(text: string): string {
  return text.endsWith("\n") ? text : `${text}\n`;
}

const EXPORT_SUFFIX = { svg: ".svg", png: ".png", "png-transparent": ".transparent.png" } as const;

/** Where a diagram's export is written inside the project. */
export function diagramExportPath(fileName: string, format: keyof typeof EXPORT_SUFFIX): string {
  return `diagrams/exports/${fileName}${EXPORT_SUFFIX[format]}`;
}
