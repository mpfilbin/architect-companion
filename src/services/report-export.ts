import type { App, TFile } from "obsidian";
import type { DiagramDoc } from "../domain/diagrams";
import { noteToBlocks } from "../domain/note-markdown";
import { buildReport, reportNote, svgToDataUrl, type ReportDiagram, type ReportNote } from "../domain/report";
import { summarize } from "../domain/summary";
import type { ProjectSnapshot } from "../domain/types";
import type { ProjectStore } from "../storage/ProjectStore";
import { excalidrawApi } from "./excalidraw";
import type { KrokiClient } from "./kroki";
import { mermaidSvg } from "./mermaid";
import { renderNoteBlocks, type NoteFile, type NoteRenderContext } from "./note-report";
import { PDF_MAX_URL_CHARS, PDF_TOO_LARGE, htmlToPdf, pdfDataUrl, type BrowserWindowCtor } from "./pdf";

export const REPORT_NOTE = "Architecture report.md";
export const REPORT_PDF = "Architecture report.pdf";

export interface ReportInput {
  store: ProjectStore;
  kroki: KrokiClient;
  snapshot: ProjectSnapshot;
  now?: Date;
}

async function diagrams(store: ProjectStore): Promise<DiagramDoc[]> {
  const docs: DiagramDoc[] = [];
  for (const info of store.listDiagrams()) {
    try {
      docs.push(await store.readDiagram(info.fileName));
    } catch {
      // Deleted between list and read; leave it out.
    }
  }
  return docs;
}

/** The report's notes for the Markdown note: each one is embedded. */
async function noteEmbeds(store: ProjectStore): Promise<ReportNote[]> {
  return (await store.reportNotes(REPORT_NOTE)).map((entry) => ({
    title: entry.title,
    missing: entry.missing,
    embed: entry.missing ? null : entry.linktext,
    blocks: [],
  }));
}

/** The report's notes for the PDF: converted content, with diagrams, sketches and images rendered. */
async function renderedNotes(store: ProjectStore, ctx: NoteRenderContext): Promise<ReportNote[]> {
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

function noteFile(file: TFile): NoteFile {
  const dot = file.name.indexOf(".");
  return { path: file.path, name: file.name, extension: dot >= 0 ? file.name.slice(dot + 1) : "", size: file.stat.size };
}

/**
 * The vault and renderers behind a note's embeds. `readText`/`readBinary` only receive files `resolve` returned;
 * if one vanished in between, the error becomes a placeholder in `renderNoteBlocks`.
 */
function renderContext(app: App, kroki: KrokiClient, tldrawSvg: ((snapshot: unknown) => Promise<string | null>) | null): NoteRenderContext {
  const fileAt = (path: string) => app.vault.getFileByPath(path);
  const excalidraw = excalidrawApi(app);
  return {
    resolve(target, sourcePath) {
      const file = app.metadataCache.getFirstLinkpathDest(target, sourcePath);
      return file ? noteFile(file) : null;
    },
    readText: async (file) => app.vault.cachedRead(fileAt(file.path)!),
    readBinary: async (file) => app.vault.readBinary(fileAt(file.path)!),
    mermaidSvg,
    kroki,
    excalidrawSvg: excalidraw?.canExport ? async (file) => excalidraw.exportSvg(fileAt(file.path)!) : null,
    tldrawSvg,
  };
}

/** The report as a vault note. Mermaid stays a fenced block (Obsidian renders it); Kroki SVGs become embeds. */
export async function exportReportNote(input: ReportInput): Promise<TFile> {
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
  const notes = await noteEmbeds(input.store);
  const markdown = buildReport("md", summarize(input.store.root, input.snapshot), input.snapshot, entries, now, notes);
  return input.store.writeExport(REPORT_NOTE, reportNote(markdown, now));
}

/**
 * The PDF's fallbacks, mildest first and cumulative: as is; note images, sketches and drawings become placeholders;
 * note diagrams fall back to their source; Diagrams-module images fall back to their source.
 */
export function budgetStages(notes: ReportNote[], diagrams: ReportDiagram[]): { notes: ReportNote[]; diagrams: ReportDiagram[] }[] {
  const mapBlocks = (list: ReportNote[], kind: "picture" | "image") =>
    list.map((n) => ({ ...n, blocks: n.blocks.map((b) => (b.kind === kind ? { ...b, url: null } : b)) }));
  const noPictures = mapBlocks(notes, "picture");
  const noNoteDiagrams = mapBlocks(noPictures, "image");
  return [
    { notes, diagrams },
    { notes: noPictures, diagrams },
    { notes: noNoteDiagrams, diagrams },
    { notes: noNoteDiagrams, diagrams: diagrams.map((entry) => ({ ...entry, imageUrl: null })) },
  ];
}

/** The report as a PDF, printed from self-contained HTML in a sandboxed window (C-13). */
export async function exportReportPdf(
  input: ReportInput & { BrowserWindow: BrowserWindowCtor; app: App; tldrawSvg?: ((snapshot: unknown) => Promise<string | null>) | null },
): Promise<TFile> {
  const now = input.now ?? new Date();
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
  const notes = await renderedNotes(input.store, renderContext(input.app, input.kroki, input.tldrawSvg ?? null));
  // Too big for Chromium's URL limit: trim the report in stages until it fits.
  const summary = summarize(input.store.root, input.snapshot);
  for (const stage of budgetStages(notes, entries)) {
    const html = buildReport("html", summary, input.snapshot, stage.diagrams, now, stage.notes);
    if (pdfDataUrl(html).length <= PDF_MAX_URL_CHARS) return input.store.writeExport(REPORT_PDF, await htmlToPdf(html, input.BrowserWindow));
  }
  throw new Error(PDF_TOO_LARGE);
}
