import { diagramTypeForFile } from "../domain/diagrams";
import { base64Bytes } from "../domain/encoding";
import type { NoteBlock } from "../domain/note-markdown";
import { svgToDataUrl, type ReportBlock } from "../domain/report";
import { parseSketch } from "../domain/sketches";

export function placeholderFor(name: string): string {
  return `Embedded: ${name} (not included)`;
}

/** Note blocks for the report without rendering anything: diagrams as code, embeds as placeholders. */
export function plainNoteBlocks(blocks: NoteBlock[]): ReportBlock[] {
  return blocks.map((block): ReportBlock => {
    switch (block.kind) {
      case "diagram":
        return { kind: "code", lang: block.type, text: block.source };
      case "embed":
        return { kind: "picture", alt: block.name, url: null, placeholder: placeholderFor(block.name) };
      default:
        return block;
    }
  });
}

export const IMAGE_MAX_BYTES = 512 * 1024;

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
};

export interface NoteFile {
  path: string;
  name: string;
  /** Everything after the first dot of the name, e.g. "png" or "excalidraw.md". */
  extension: string;
  size: number;
}

export interface NoteRenderContext {
  resolve(target: string, sourcePath: string): NoteFile | null;
  readText(file: NoteFile): Promise<string>;
  readBinary(file: NoteFile): Promise<ArrayBuffer>;
  mermaidSvg(source: string): Promise<string>;
  kroki: { enabled: boolean; svg(type: string, source: string): Promise<string> };
  excalidrawSvg: ((file: NoteFile) => Promise<string>) | null;
  tldrawSvg: ((snapshot: unknown) => Promise<string | null>) | null;
}

async function diagramBlock(type: string, source: string, ctx: NoteRenderContext): Promise<ReportBlock> {
  let url: string | null = null;
  try {
    if (type === "mermaid") url = svgToDataUrl(await ctx.mermaidSvg(source));
    else if (ctx.kroki.enabled) url = svgToDataUrl(await ctx.kroki.svg(type, source));
  } catch {
    url = null;
  }
  return { kind: "image", alt: `${type} diagram`, url, embed: null, lang: type, source };
}

function picture(name: string, url: string | null, placeholder = placeholderFor(name)): ReportBlock {
  return { kind: "picture", alt: name, url, placeholder };
}

async function embedBlock(target: string, name: string, sourcePath: string, ctx: NoteRenderContext): Promise<ReportBlock> {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return picture(name, null);
  const file = ctx.resolve(target, sourcePath);
  if (!file) return picture(name, null);
  const lower = file.name.toLowerCase();
  try {
    if (lower.endsWith(".excalidraw.md") || lower.endsWith(".excalidraw")) {
      if (ctx.excalidrawSvg) return picture(name, svgToDataUrl(await ctx.excalidrawSvg(file)));
      if (lower.endsWith(".excalidraw") && ctx.kroki.enabled) return picture(name, svgToDataUrl(await ctx.kroki.svg("excalidraw", await ctx.readText(file))));
      return picture(name, null);
    }
    const diagramType = diagramTypeForFile(file.name);
    if (diagramType) return diagramBlock(diagramType, await ctx.readText(file), ctx);
    if (lower.endsWith(".tldr")) {
      if (!ctx.tldrawSvg) return picture(name, null);
      const svg = await ctx.tldrawSvg(parseSketch(await ctx.readText(file)).snapshot);
      return picture(name, svg ? svgToDataUrl(svg) : null);
    }
    const mime = IMAGE_TYPES[lower.slice(lower.lastIndexOf(".") + 1)];
    if (mime) {
      if (file.size > IMAGE_MAX_BYTES) return picture(name, null, `Image too large for the PDF (over 512 KB): ${name}`);
      return picture(name, `data:${mime};base64,${base64Bytes(await ctx.readBinary(file))}`);
    }
  } catch {
    return picture(name, null);
  }
  return picture(name, null);
}

/** Note blocks for the PDF, with diagrams, diagram files, sketches and vault images rendered. */
export async function renderNoteBlocks(blocks: NoteBlock[], sourcePath: string, ctx: NoteRenderContext): Promise<ReportBlock[]> {
  const out: ReportBlock[] = [];
  for (const block of blocks) {
    if (block.kind === "diagram") out.push(await diagramBlock(block.type, block.source, ctx));
    else if (block.kind === "embed") out.push(await embedBlock(block.target, block.name, sourcePath, ctx));
    else out.push(block);
  }
  return out;
}
