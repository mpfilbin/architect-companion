import type { TFile } from "obsidian";
import type { DiagramDoc } from "../domain/diagrams";
import { noteToBlocks } from "../domain/note-markdown";
import { buildReport, reportNote, svgToDataUrl, type ReportDiagram, type ReportNote } from "../domain/report";
import { summarize } from "../domain/summary";
import type { ProjectSnapshot } from "../domain/types";
import type { ProjectStore } from "../storage/ProjectStore";
import type { KrokiClient } from "./kroki";
import { mermaidSvg } from "./mermaid";
import { plainNoteBlocks } from "./note-report";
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

/** The report's notes: the Markdown note embeds each one; the HTML/PDF report carries its converted content. */
async function reportNotes(store: ProjectStore, from: string, html: boolean): Promise<ReportNote[]> {
  return (await store.reportNotes(from)).map((entry) => ({
    title: entry.title,
    missing: entry.missing,
    embed: html || entry.missing ? null : entry.linktext,
    blocks: html && !entry.missing ? plainNoteBlocks(noteToBlocks(entry.markdown)) : [],
  }));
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
  const notes = await reportNotes(input.store, REPORT_NOTE, false);
  const markdown = buildReport("md", summarize(input.store.root, input.snapshot), input.snapshot, entries, now, notes);
  return input.store.writeExport(REPORT_NOTE, reportNote(markdown, now));
}

/** The report as a PDF, printed from self-contained HTML in a sandboxed window (C-13). */
export async function exportReportPdf(input: ReportInput & { BrowserWindow: BrowserWindowCtor }): Promise<TFile> {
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
  const summary = summarize(input.store.root, input.snapshot);
  const notes = await reportNotes(input.store, REPORT_PDF, true);
  let html = buildReport("html", summary, input.snapshot, entries, now, notes);
  if (pdfDataUrl(html).length > PDF_MAX_URL_CHARS) {
    // Too big for Chromium's URL limit: drop the rendered images and show each diagram's source instead.
    const withoutImages = entries.map((entry) => ({ ...entry, imageUrl: null }));
    html = buildReport("html", summary, input.snapshot, withoutImages, now, notes);
    if (pdfDataUrl(html).length > PDF_MAX_URL_CHARS) throw new Error(PDF_TOO_LARGE);
  }
  return input.store.writeExport(REPORT_PDF, await htmlToPdf(html, input.BrowserWindow));
}
