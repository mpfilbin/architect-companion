import { overBytes } from "../domain/encoding";
import { LIBRARY_LIMITS, convertExcalidrawLibrary, type LibrarySource } from "../domain/excalidraw-library";
import { convertLibraryToShapes, type ShapesSpec } from "../domain/excalidraw-shapes";
import { MAX_NAME_LENGTH, MAX_SHAPES_STENCIL_BYTES, MAX_SVG_BYTES, isValidStencilContent } from "../domain/stencils";
import type { NewStencil } from "../storage/StencilStore";
import { svgSize } from "./rasterize";

export type NewPicture = NewStencil & { kind: "picture" };
export type NewShapes = NewStencil & { kind: "shapes" };

/** The part of the sketch editor that turns shape descriptions into saved-shapes content. */
export interface ContentBuilder {
  buildStencilContent(spec: ShapesSpec): unknown | null;
}

/**
 * Asks for files with the system file picker. Gives back none when the picker is cancelled. The input sits in
 * the document while the picker is open and is removed afterwards.
 */
export function pickFiles(accept: string, multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    input.hidden = true;
    const finish = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish(Array.from(input.files ?? [])));
    input.addEventListener("cancel", () => finish([]));
    document.body.appendChild(input);
    input.click();
  });
}

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsText(file);
  });
}

/** An SVG as a stencil picture, sized from its width and height or viewBox; null if it is not well-formed SVG. */
export function readSvgStencil(name: string, text: string): NewPicture | null {
  const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  if (root.localName !== "svg" || root.getElementsByTagName("parsererror").length > 0) return null;
  const { width, height } = svgSize(text);
  return { name, kind: "picture", svg: text, width, height };
}

function stencilName(fileName: string): string {
  const name = fileName.replace(/\.svg$/i, "").trim().slice(0, MAX_NAME_LENGTH).trim();
  return name || "SVG";
}

/** Reads SVG files as stencil pictures, named after the file; each one it cannot use is reported with a reason. */
export async function importSvgFiles(files: File[]): Promise<{ items: NewPicture[]; skipped: { name: string; reason: string }[] }> {
  const items: NewPicture[] = [];
  const skipped: { name: string; reason: string }[] = [];
  for (const file of files) {
    if (!/\.svg$/i.test(file.name)) skipped.push({ name: file.name, reason: "not an SVG file" });
    else if (file.size > MAX_SVG_BYTES) skipped.push({ name: file.name, reason: "larger than 2 MB" });
    else {
      const picture = readSvgStencil(stencilName(file.name), await readFileText(file));
      if (picture) items.push(picture);
      else skipped.push({ name: file.name, reason: "not valid SVG" });
    }
  }
  return { items, skipped };
}

/** The text of a library file. Throws an Error fit to show the user when the file is too large. */
export async function readLibraryFile(file: File): Promise<string> {
  if (file.size > LIBRARY_LIMITS.fileBytes) throw new Error("This library file is too large");
  return readFileText(file);
}

/** A library (its text, or already read) as stencil pictures. Throws an Error fit to show the user. */
export function importLibraryText(source: LibrarySource): { items: NewPicture[]; skipped: number } {
  const { pictures, skipped } = convertExcalidrawLibrary(source);
  return { items: pictures.map((picture) => ({ name: picture.name, kind: "picture", svg: picture.svg, width: picture.width, height: picture.height })), skipped };
}

/**
 * Library text as editable shapes, built through the sketch editor. An item the editor cannot build, whose content
 * is not valid, or that is over 2 MB is skipped and counted. Throws an Error fit to show the user.
 */
export function importLibraryShapes(source: LibrarySource, builder: ContentBuilder): { items: NewShapes[]; skipped: number } {
  const { items: editable, skipped: unreadable } = convertLibraryToShapes(source);
  const items: NewShapes[] = [];
  let skipped = unreadable;
  for (const item of editable) {
    const content = builder.buildStencilContent(item.spec);
    let json: string | undefined;
    try {
      json = content === null ? undefined : JSON.stringify(content);
    } catch {
      json = undefined;
    }
    if (json === undefined || !isValidStencilContent(content) || overBytes(json, MAX_SHAPES_STENCIL_BYTES)) skipped += 1;
    else items.push({ name: item.name, kind: "shapes", content, thumbnail: item.thumbnail, width: item.width, height: item.height });
  }
  if (items.length === 0) throw new Error("This library has nothing that can be drawn");
  return { items, skipped };
}

/** Reads an Excalidraw library file as stencil pictures. Throws an Error fit to show the user. */
export async function importLibraryFile(file: File): Promise<{ items: NewPicture[]; skipped: number }> {
  return importLibraryText(await readLibraryFile(file));
}
