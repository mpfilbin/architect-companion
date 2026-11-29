import { diagramTypeForFile } from "../domain/diagrams";
import { base64Bytes } from "../domain/encoding";
import type { NoteBlock } from "../domain/note-markdown";
import { pngPicture, svgToDataUrl, type ReportBlock } from "../domain/report";
import { parseSketch } from "../domain/sketches";

export function placeholderFor(name: string): string {
  return `Embedded: ${name} (not included)`;
}

export const IMAGE_MAX_BYTES = 512 * 1024;

/** tldraw's default PNG pixel ratio; renderSketchPng exports at scale 1, so its PNGs are twice the drawing's size. */
export const SKETCH_PNG_PIXEL_RATIO = 2;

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
  /** tldraw sketches are rasterized for the PDF: print layout can reflow their foreignObject text (spec §5.4). */
  tldrawPng: ((snapshot: unknown) => Promise<ArrayBuffer | null>) | null;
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

function sketchPicture(name: string, png: ArrayBuffer | null): ReportBlock {
  if (!png) return picture(name, null);
  return { kind: "picture", alt: name, placeholder: placeholderFor(name), ...pngPicture(png, SKETCH_PNG_PIXEL_RATIO) };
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
      if (!ctx.tldrawPng) return picture(name, null);
      const png = await ctx.tldrawPng(parseSketch(await ctx.readText(file)).snapshot);
      return sketchPicture(name, png);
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
