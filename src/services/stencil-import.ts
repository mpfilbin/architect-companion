import { overBytes } from "../domain/encoding";
import { LIBRARY_LIMITS, convertExcalidrawLibrary, readLibraryItems, type LibrarySource } from "../domain/excalidraw-library";
import { convertLibraryToShapes, type ShapesSpec } from "../domain/excalidraw-shapes";
import { MAX_NAME_LENGTH, MAX_SHAPES_STENCIL_BYTES, MAX_SVG_BYTES, isValidStencilContent } from "../domain/stencils";
import type { NewStencil } from "../storage/StencilStore";
import { svgSize } from "./rasterize";

export type NewPicture = NewStencil & { kind: "picture" };
export type NewShapes = NewStencil & { kind: "shapes" };
/** An item with its position in the library file, which pairs the two versions of one item. */
export type Indexed<T> = T & { index: number };
const NOTHING_DRAWABLE = "This library has nothing that can be drawn";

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
export function importLibraryText(source: LibrarySource): { items: Indexed<NewPicture>[]; skipped: number } {
  const { pictures, skipped } = convertExcalidrawLibrary(source);
  return {
    items: pictures.map((picture) => ({ name: picture.name, kind: "picture", svg: picture.svg, width: picture.width, height: picture.height, index: picture.index })),
    skipped,
  };
}

/**
 * Library text as editable shapes, built through the sketch editor. An item the editor cannot build, whose content
 * is not valid, or that is over 2 MB is skipped and counted. Throws an Error fit to show the user.
 */
export function importLibraryShapes(source: LibrarySource, builder: ContentBuilder): { items: Indexed<NewShapes>[]; skipped: number } {
  const { items: editable, skipped: unreadable } = convertLibraryToShapes(source);
  const items: Indexed<NewShapes>[] = [];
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
    else items.push({ name: item.name, kind: "shapes", content, thumbnail: item.thumbnail, width: item.width, height: item.height, index: item.index });
  }
  if (items.length === 0) throw new Error("This library has nothing that can be drawn");
  return { items, skipped };
}

/** Runs one side of an import; an Error saying it has nothing drawable means that side is empty. */
function orNothing<T>(run: () => T): T | null {
  try {
    return run();
  } catch (error) {
    if (error instanceof Error && error.message === NOTHING_DRAWABLE) return null;
    throw error;
  }
}

function withoutIndex<T extends { index: number }>(item: T): Omit<T, "index"> {
  const { index: _index, ...rest } = item;
  return rest;
}

/**
 * Library text as both versions of every item. An item built both ways becomes a picture then a shapes item
 * sharing the pair id `p<position>` and one name; an item built one way becomes a single, unpaired stencil.
 * Throws only when neither side has anything.
 */
export function importLibraryBoth(source: LibrarySource, builder: ContentBuilder): { items: (NewPicture | NewShapes)[]; stencils: number; pairs: number; total: number; skipped: number } {
  const read = readLibraryItems(source);
  const pictures = orNothing(() => importLibraryText(read));
  const shapes = orNothing(() => importLibraryShapes(read, builder));
  if (!pictures && !shapes) throw new Error(NOTHING_DRAWABLE);
  const byIndex = new Map<number, { picture?: Indexed<NewPicture>; shapes?: Indexed<NewShapes> }>();
  for (const picture of pictures?.items ?? []) byIndex.set(picture.index, { picture });
  for (const item of shapes?.items ?? []) byIndex.set(item.index, { ...byIndex.get(item.index), shapes: item });
  const items: (NewPicture | NewShapes)[] = [];
  let pairs = 0;
  for (const index of [...byIndex.keys()].sort((a, b) => a - b)) {
    const { picture, shapes: editable } = byIndex.get(index)!;
    if (picture && editable) {
      const pair = `p${index}`;
      pairs += 1;
      items.push({ ...withoutIndex(picture), pair } as NewPicture, { ...withoutIndex(editable), pair } as NewShapes);
    } else {
      items.push(withoutIndex((picture ?? editable)!) as NewPicture | NewShapes);
    }
  }
  const total = read.items.length + read.skipped;
  return { items, stencils: byIndex.size, pairs, total, skipped: total - byIndex.size };
}

/** Reads an Excalidraw library file as stencil pictures. Throws an Error fit to show the user. */
export async function importLibraryFile(file: File): Promise<{ items: NewPicture[]; skipped: number }> {
  return importLibraryText(await readLibraryFile(file));
}
