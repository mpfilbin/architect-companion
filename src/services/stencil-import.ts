import { LIBRARY_LIMITS, convertExcalidrawLibrary } from "../domain/excalidraw-library";
import { MAX_NAME_LENGTH, MAX_SVG_BYTES } from "../domain/stencils";
import type { NewStencil } from "../storage/StencilStore";
import { svgSize } from "./rasterize";

export type NewPicture = NewStencil & { kind: "picture" };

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

/** Reads an Excalidraw library file as stencil pictures. Throws an Error fit to show the user. */
export async function importLibraryFile(file: File): Promise<{ items: NewPicture[]; skipped: number }> {
  if (file.size > LIBRARY_LIMITS.fileBytes) throw new Error("This library file is too large");
  const { pictures, skipped } = convertExcalidrawLibrary(await readFileText(file));
  return { items: pictures.map((picture) => ({ name: picture.name, kind: "picture", svg: picture.svg, width: picture.width, height: picture.height })), skipped };
}
