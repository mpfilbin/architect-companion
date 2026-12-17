import type { App, TFile } from "obsidian";
import type { FileEntry } from "../kernel/ports/FileSystem";
import type { DiagramDoc } from "../domain/diagrams";
import { titleInFolder } from "../domain/folders";
import { noteToBlocks } from "../domain/note-markdown";
import { SKETCH_PNG_PIXEL_RATIO, buildReport, pngPicture, reportNote, svgToDataUrl, type ReportDiagram, type ReportNote, type ReportSketch } from "../domain/report";
import { parseSketch } from "../domain/sketches";
import { summarize } from "../domain/summary";
import type { ProjectSnapshot } from "../domain/types";
import type { ProjectData } from "../project/ports/ProjectData";
import type { Kroki } from "../kernel/ports/Kroki";
import { mermaidSvg } from "../infrastructure/obsidian/mermaid";
import { renderNoteBlocks, type NoteFile, type NoteRenderContext } from "./note-report";
import { PDF_MAX_URL_CHARS, PDF_TOO_LARGE, htmlToPdf, pdfDataUrl, type BrowserWindowCtor } from "./pdf";

export const REPORT_NOTE = "Architecture report.md";
export const REPORT_PDF = "Architecture report.pdf";

/** Renders a tldraw snapshot to SVG text (the hidden export, `renderSketchSvg`), or null when it can't. */
export type TldrawSvg = (snapshot: unknown) => Promise<string | null>;
/**
 * Renders a tldraw snapshot to a light, opaque PNG (the hidden export, `renderSketchPng`), or null when it can't.
 * The PDF uses this rather than SVG: print-time layout can reflow the text in tldraw's foreignObject labels.
 */
export type TldrawPng = (snapshot: unknown) => Promise<ArrayBuffer | null>;

export interface ReportInput {
  store: ProjectData;
  kroki: Kroki;
  snapshot: ProjectSnapshot;
  now?: Date;
}

async function diagrams(store: ProjectData): Promise<DiagramDoc[]> {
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
async function noteEmbeds(store: ProjectData): Promise<ReportNote[]> {
  return (await store.reportNotes(REPORT_NOTE)).map((entry) => ({
    title: entry.title,
    missing: entry.missing,
    embed: entry.missing ? null : entry.linktext,
    blocks: [],
  }));
}

/** The report's notes for the PDF: converted content, with diagrams, sketches and images rendered. */
async function renderedNotes(store: ProjectData, ctx: NoteRenderContext): Promise<ReportNote[]> {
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

/** A tldraw sketch rendered by `render`, or null when there is no renderer, the file is gone or rendering fails. */
async function renderTldrawSketch<T>(store: ProjectData, fileName: string, render: ((snapshot: unknown) => Promise<T | null>) | null): Promise<T | null> {
  if (!render) return null;
  try {
    return await render(parseSketch((await store.readSketch(fileName)).text).snapshot);
  } catch {
    return null;
  }
}

/** The Sketches section for the Markdown note: each sketch is rendered to report-assets/<fileName>.svg and embedded (Obsidian can't render a .tldr embed). */
async function sketchEmbeds(store: ProjectData, tldrawSvg: TldrawSvg | null): Promise<ReportSketch[]> {
  const sketches: ReportSketch[] = [];
  for (const info of await store.reportSketches()) {
    let embed: string | null = null;
    const svg = await renderTldrawSketch(store, info.fileName, tldrawSvg);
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

/** The Sketches section for the PDF: each sketch as a data-URL PNG (see TldrawPng), or a placeholder. */
async function renderedSketches(store: ProjectData, tldrawPng: TldrawPng | null): Promise<ReportSketch[]> {
  const sketches: ReportSketch[] = [];
  for (const info of await store.reportSketches()) {
    const png = await renderTldrawSketch(store, info.fileName, tldrawPng);
    const picture = png ? pngPicture(png, SKETCH_PNG_PIXEL_RATIO) : { url: null };
    sketches.push({ title: titleInFolder(info.fileName, info.title), ...picture, embed: null });
  }
  return sketches;
}

function noteFile(file: TFile): NoteFile {
  const dot = file.name.indexOf(".");
  return { path: file.path, name: file.name, extension: dot >= 0 ? file.name.slice(dot + 1) : "", size: file.stat.size };
}

/**
 * The vault and renderers behind a note's embeds. `readText`/`readBinary` only receive files `resolve` returned;
 * if one vanished in between, the error becomes a placeholder in `renderNoteBlocks`.
 */
function renderContext(app: App, kroki: Kroki, tldrawPng: TldrawPng | null): NoteRenderContext {
  const fileAt = (path: string) => app.vault.getFileByPath(path);
  return {
    resolve(target, sourcePath) {
      const file = app.metadataCache.getFirstLinkpathDest(target, sourcePath);
      return file ? noteFile(file) : null;
    },
    readText: async (file) => app.vault.cachedRead(fileAt(file.path)!),
    readBinary: async (file) => app.vault.readBinary(fileAt(file.path)!),
    mermaidSvg,
    kroki,
    tldrawPng,
  };
}

/**
 * The report as a vault note. Mermaid stays a fenced block (Obsidian renders it); Kroki SVGs and rendered tldraw
 * sketches become embeds of files in report-assets/.
 */
export async function exportReportNote(input: ReportInput & { tldrawSvg?: TldrawSvg | null }): Promise<FileEntry> {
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
  const sketches = await sketchEmbeds(input.store, input.tldrawSvg ?? null);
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

/** Each diagram with its rendered picture as a data URL: Mermaid locally, other types through Kroki when it is on. */
async function renderedDiagrams(input: ReportInput): Promise<ReportDiagram[]> {
  const entries: ReportDiagram[] = [];
  for (const diagram of await diagrams(input.store)) {
    let imageUrl: string | null = null;
    try {
      if (diagram.type === "mermaid") imageUrl = svgToDataUrl(await mermaidSvg(diagram.source));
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
 * rasterized (`tldrawPng`) rather than embedded as SVG, so print layout can't reflow their text.
 */
export async function buildReportPdf(input: ReportInput & { BrowserWindow: BrowserWindowCtor; app: App; tldrawPng?: TldrawPng | null }): Promise<ArrayBuffer> {
  const now = input.now ?? new Date();
  const entries = await renderedDiagrams(input);
  const sketches = await renderedSketches(input.store, input.tldrawPng ?? null);
  const notes = await renderedNotes(input.store, renderContext(input.app, input.kroki, input.tldrawPng ?? null));
  // Too big for Chromium's URL limit: trim the report in stages until it fits.
  const summary = summarize(input.store.root, input.snapshot);
  for (const stage of budgetStages(notes, entries, sketches)) {
    const html = buildReport("html", summary, input.snapshot, stage.diagrams, now, stage.notes, stage.sketches);
    if (pdfDataUrl(html).length <= PDF_MAX_URL_CHARS) return htmlToPdf(html, input.BrowserWindow);
  }
  throw new Error(PDF_TOO_LARGE);
}

/** The report as a PDF in the project folder. */
export async function exportReportPdf(input: ReportInput & { BrowserWindow: BrowserWindowCtor; app: App; tldrawPng?: TldrawPng | null }): Promise<FileEntry> {
  return input.store.writeExport(REPORT_PDF, await buildReportPdf(input));
}

/** The Sketches section for a portable Markdown file: each sketch as a data-URL SVG, or a placeholder. */
async function inlineSketches(store: ProjectData, tldrawSvg: TldrawSvg | null): Promise<ReportSketch[]> {
  const sketches: ReportSketch[] = [];
  for (const info of await store.reportSketches()) {
    const svg = await renderTldrawSketch(store, info.fileName, tldrawSvg);
    sketches.push({ title: titleInFolder(info.fileName, info.title), url: svg ? svgToDataUrl(svg) : null, embed: null });
  }
  return sketches;
}

/**
 * The report as one self-contained Markdown file for use outside Obsidian: every diagram and sketch is an image
 * carried in the file as a data URL, and the report's notes are included as content, as in the PDF. There is no
 * front matter and no `![[…]]`, and nothing is written to the vault.
 */
export async function buildPortableReport(input: ReportInput & { app: App; tldrawSvg?: TldrawSvg | null; tldrawPng?: TldrawPng | null }): Promise<string> {
  const now = input.now ?? new Date();
  const entries = await renderedDiagrams(input);
  const sketches = await inlineSketches(input.store, input.tldrawSvg ?? null);
  const notes = await renderedNotes(input.store, renderContext(input.app, input.kroki, input.tldrawPng ?? null));
  return buildReport("md", summarize(input.store.root, input.snapshot), input.snapshot, entries, now, notes, sketches);
}
