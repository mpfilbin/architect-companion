import type { FileEntry } from "../kernel/ports/FileSystem";
import type { DiagramDoc } from "../domain/diagrams";
import { titleInFolder } from "../kernel/folders";
import { noteToBlocks } from "../domain/note-markdown";
import { PDF_TOO_LARGE, SKETCH_PNG_PIXEL_RATIO, buildReport, pngPicture, reportNote, svgToDataUrl, type ReportDiagram, type ReportNote, type ReportSketch } from "../domain/report";
import { parseSketch } from "../domain/sketches";
import { summarize } from "../domain/summary";
import type { ProjectSnapshot } from "../domain/types";
import type { Kroki } from "../kernel/ports/Kroki";
import type { PdfRenderer } from "../kernel/ports/PdfRenderer";
import { renderNoteBlocks, type NoteRenderContext } from "./note-report";
import type { LinkedFiles } from "./ports/LinkedFiles";
import type { MermaidRenderer } from "./ports/MermaidRenderer";
import type { ReportProject } from "./ports/ReportProject";
import type { SketchRenderer } from "./ports/SketchRenderer";

export const REPORT_NOTE = "Architecture report.md";
export const REPORT_PDF = "Architecture report.pdf";

export interface ReportInput {
  store: ReportProject;
  kroki: Kroki;
  mermaid: MermaidRenderer;
  sketches: SketchRenderer;
  files: LinkedFiles;
  snapshot: ProjectSnapshot;
  now?: Date;
}

async function diagrams(store: ReportProject): Promise<DiagramDoc[]> {
  const docs: DiagramDoc[] = [];
  for (const info of await store.reportDiagrams()) {
    try {
      const doc = await store.readDiagram(info.fileName);
      docs.push({ ...doc, title: titleInFolder(doc.fileName, doc.title) });
    } catch {
      // Deleted between list and read; leave it out.
    }
  }
  return docs;
}

/** The report's notes for the Markdown note: each one is embedded. */
async function noteEmbeds(store: ReportProject): Promise<ReportNote[]> {
  return (await store.reportNotes(REPORT_NOTE)).map((entry) => ({
    title: entry.title,
    missing: entry.missing,
    embed: entry.missing ? null : entry.linktext,
    blocks: [],
  }));
}

/** The report's notes for the PDF: converted content, with diagrams, sketches and images rendered. */
async function renderedNotes(store: ReportProject, ctx: NoteRenderContext): Promise<ReportNote[]> {
  const notes: ReportNote[] = [];
  for (const entry of await store.reportNotes(REPORT_PDF)) {
    notes.push({
      title: entry.title,
      missing: entry.missing,
      embed: null,
      blocks: entry.missing || !entry.path ? [] : await renderNoteBlocks(noteToBlocks(entry.markdown), entry.path, ctx),
    });
  }
  return notes;
}

/** A sketch rendered by `render`, or null when the file is gone or rendering fails. */
async function renderSketch<T>(store: ReportProject, fileName: string, render: (snapshot: unknown) => Promise<T | null>): Promise<T | null> {
  try {
    return await render(parseSketch((await store.readSketch(fileName)).text).snapshot);
  } catch {
    return null;
  }
}

/** The Sketches section for the Markdown note: each sketch is rendered to report-assets/<fileName>.svg and embedded (Obsidian can't render a .tldr embed). */
async function sketchEmbeds(store: ReportProject, renderer: SketchRenderer): Promise<ReportSketch[]> {
  const sketches: ReportSketch[] = [];
  for (const info of await store.reportSketches()) {
    let embed: string | null = null;
    const svg = await renderSketch(store, info.fileName, (snapshot) => renderer.svg(snapshot));
    if (svg) {
      try {
        // The whole file name, like diagram assets, so a.tldr can't collide with another asset.
        const relative = `report-assets/${info.fileName}.svg`;
        await store.writeExport(relative, svg);
        embed = `${store.root}/${relative}`;
      } catch {
        embed = null;
      }
    }
    sketches.push({ title: titleInFolder(info.fileName, info.title), url: null, embed });
  }
  return sketches;
}

/** The Sketches section for the PDF: each sketch as a data-URL PNG (see `SketchRenderer.png`), or a placeholder. */
async function renderedSketches(store: ReportProject, renderer: SketchRenderer): Promise<ReportSketch[]> {
  const sketches: ReportSketch[] = [];
  for (const info of await store.reportSketches()) {
    const png = await renderSketch(store, info.fileName, (snapshot) => renderer.png(snapshot));
    const picture = png ? pngPicture(png, SKETCH_PNG_PIXEL_RATIO) : { url: null };
    sketches.push({ title: titleInFolder(info.fileName, info.title), ...picture, embed: null });
  }
  return sketches;
}

/**
 * The report as a vault note. Mermaid stays a fenced block (Obsidian renders it); Kroki SVGs and rendered tldraw
 * sketches become embeds of files in report-assets/.
 */
export async function exportReportNote(input: ReportInput): Promise<FileEntry> {
  const now = input.now ?? new Date();
  const entries: ReportDiagram[] = [];
  for (const diagram of await diagrams(input.store)) {
    let embed: string | null = null;
    if (diagram.type !== "mermaid" && input.kroki.enabled) {
      try {
        // The whole file name, so context.puml and context.d2 do not share an asset.
        const relative = `report-assets/${diagram.fileName}.svg`;
        await input.store.writeExport(relative, await input.kroki.svg(diagram.type, diagram.source));
        embed = `${input.store.root}/${relative}`;
      } catch {
        embed = null;
      }
    }
    entries.push({ diagram, imageUrl: null, embed });
  }
  const sketches = await sketchEmbeds(input.store, input.sketches);
  const notes = await noteEmbeds(input.store);
  const markdown = buildReport("md", summarize(input.store.root, input.snapshot), input.snapshot, entries, now, notes, sketches);
  return input.store.writeExport(REPORT_NOTE, reportNote(markdown, now));
}

interface BudgetStage {
  notes: ReportNote[];
  diagrams: ReportDiagram[];
  sketches: ReportSketch[];
}

/**
 * The PDF's fallbacks, mildest first and cumulative: as is; note images, sketches and drawings, and the Sketches
 * section's pictures, become placeholders; note diagrams fall back to their source; Diagrams-module images fall
 * back to their source.
 */
export function budgetStages(notes: ReportNote[], diagrams: ReportDiagram[], sketches: ReportSketch[] = []): BudgetStage[] {
  const mapBlocks = (list: ReportNote[], kind: "picture" | "image") =>
    list.map((n) => ({ ...n, blocks: n.blocks.map((b) => (b.kind === kind ? { ...b, url: null } : b)) }));
  const noPictures = mapBlocks(notes, "picture");
  const noNoteDiagrams = mapBlocks(noPictures, "image");
  const noSketches = sketches.map((sketch) => ({ ...sketch, url: null }));
  return [
    { notes, diagrams, sketches },
    { notes: noPictures, diagrams, sketches: noSketches },
    { notes: noNoteDiagrams, diagrams, sketches: noSketches },
    { notes: noNoteDiagrams, diagrams: diagrams.map((entry) => ({ ...entry, imageUrl: null })), sketches: noSketches },
  ];
}

/** The files and renderers behind a note's embeds. A file that vanished after it was resolved becomes a placeholder. */
function renderContext({ files, mermaid, kroki, sketches }: ReportInput): NoteRenderContext {
  return {
    resolve: (target, sourcePath) => files.resolve(target, sourcePath),
    readText: (file) => files.readText(file),
    readBinary: (file) => files.readBinary(file),
    mermaidSvg: (source) => mermaid.svg(source),
    kroki,
    tldrawPng: (snapshot) => sketches.png(snapshot),
  };
}

/** Each diagram with its rendered picture as a data URL: Mermaid locally, other types through Kroki when it is on. */
async function renderedDiagrams(input: ReportInput): Promise<ReportDiagram[]> {
  const entries: ReportDiagram[] = [];
  for (const diagram of await diagrams(input.store)) {
    let imageUrl: string | null = null;
    try {
      if (diagram.type === "mermaid") imageUrl = svgToDataUrl(await input.mermaid.svg(diagram.source));
      else if (input.kroki.enabled) imageUrl = svgToDataUrl(await input.kroki.svg(diagram.type, diagram.source));
    } catch {
      imageUrl = null;
    }
    entries.push({ diagram, imageUrl, embed: null });
  }
  return entries;
}

/**
 * The report as PDF bytes, printed from self-contained HTML in a sandboxed window (C-13). tldraw sketches are
 * rasterized (`SketchRenderer.png`) rather than embedded as SVG, so print layout can't reflow their text.
 */
export async function buildReportPdf(input: ReportInput & { pdf: PdfRenderer }): Promise<ArrayBuffer> {
  const now = input.now ?? new Date();
  const entries = await renderedDiagrams(input);
  const sketches = await renderedSketches(input.store, input.sketches);
  const notes = await renderedNotes(input.store, renderContext(input));
  // Too big for the renderer: trim the report in stages until it fits.
  const summary = summarize(input.store.root, input.snapshot);
  for (const stage of budgetStages(notes, entries, sketches)) {
    const html = buildReport("html", summary, input.snapshot, stage.diagrams, now, stage.notes, stage.sketches);
    if (input.pdf.fits(html)) return input.pdf.render(html);
  }
  throw new Error(PDF_TOO_LARGE);
}

/** The report as a PDF in the project folder. */
export async function exportReportPdf(input: ReportInput & { pdf: PdfRenderer }): Promise<FileEntry> {
  return input.store.writeExport(REPORT_PDF, await buildReportPdf(input));
}

/** The Sketches section for a portable Markdown file: each sketch as a data-URL SVG, or a placeholder. */
async function inlineSketches(store: ReportProject, renderer: SketchRenderer): Promise<ReportSketch[]> {
  const sketches: ReportSketch[] = [];
  for (const info of await store.reportSketches()) {
    const svg = await renderSketch(store, info.fileName, (snapshot) => renderer.svg(snapshot));
    sketches.push({ title: titleInFolder(info.fileName, info.title), url: svg ? svgToDataUrl(svg) : null, embed: null });
  }
  return sketches;
}

/**
 * The report as one self-contained Markdown file for use outside Obsidian: every diagram and sketch is an image
 * carried in the file as a data URL, and the report's notes are included as content, as in the PDF. There is no
 * front matter and no `![[…]]`, and nothing is written to the vault.
 */
export async function buildPortableReport(input: ReportInput): Promise<string> {
  const now = input.now ?? new Date();
  const entries = await renderedDiagrams(input);
  const sketches = await inlineSketches(input.store, input.sketches);
  const notes = await renderedNotes(input.store, renderContext(input));
  return buildReport("md", summarize(input.store.root, input.snapshot), input.snapshot, entries, now, notes, sketches);
}
