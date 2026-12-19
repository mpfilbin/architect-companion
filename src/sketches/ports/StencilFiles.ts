/** A file the user picked. */
export interface PickedFile {
  name: string;
  /** In bytes, so an oversized file is refused without reading it. */
  size: number;
  text(): Promise<string>;
}

/** What importing stencils needs from the device: the user's files, and the size of a picture in them. */
export interface StencilFiles {
  /** Asks for files with the system file picker. Gives back none when the picker is cancelled. */
  pick(accept: string, multiple: boolean): Promise<PickedFile[]>;
  /** An SVG's size, from its width and height or viewBox; null when the text is not well-formed SVG. */
  svgSize(text: string): { width: number; height: number } | null;
}
