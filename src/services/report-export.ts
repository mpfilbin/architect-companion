import type { TFile } from "obsidian";
import type { DiagramDoc } from "../domain/diagrams";
import { buildReport, reportNote, svgToDataUrl, type ReportDiagram } from "../domain/report";
import { summarize } from "../domain/summary";
import type { ProjectSnapshot } from "../domain/types";
import type { ProjectStore } from "../storage/ProjectStore";
import type { KrokiClient } from "./kroki";
import { mermaidSvg } from "./mermaid";
import { htmlToPdf, type BrowserWindowCtor } from "./pdf";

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

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "");
}

/** The report as a vault note. Mermaid stays a fenced block (Obsidian renders it); Kroki SVGs become embeds. */
export async function exportReportNote(input: ReportInput): Promise<TFile> {
  const now = input.now ?? new Date();
  const entries: ReportDiagram[] = [];
  for (const diagram of await diagrams(input.store)) {
    let embed: string | null = null;
    if (diagram.type !== "mermaid" && input.kroki.enabled) {
      try {
        const relative = `report-assets/${baseName(diagram.fileName)}.svg`;
        await input.store.writeExport(relative, await input.kroki.svg(diagram.type, diagram.source));
        embed = `${input.store.root}/${relative}`;
      } catch {
        embed = null;
      }
    }
    entries.push({ diagram, imageUrl: null, embed });
  }
  const markdown = buildReport("md", summarize(input.store.root, input.snapshot), input.snapshot, entries, now);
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
  const html = buildReport("html", summarize(input.store.root, input.snapshot), input.snapshot, entries, now);
  return input.store.writeExport(REPORT_PDF, await htmlToPdf(html, input.BrowserWindow));
}
