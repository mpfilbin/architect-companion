import type { PickedFile, StencilFiles } from "../../../src/sketches/ports/StencilFiles";

/** A picked file holding `text`. */
export function pickedFile(name: string, text: string, size = text.length): PickedFile {
  return { name, size, text: () => Promise.resolve(text) };
}

/** A `StencilFiles` that picks what a test gives it, and takes only a whole `<svg>` element for an SVG. */
export class StubStencilFiles implements StencilFiles {
  picks: PickedFile[] = [];

  pick(): Promise<PickedFile[]> {
    return Promise.resolve(this.picks);
  }

  svgSize(text: string): { width: number; height: number } | null {
    return /^<svg[\s\S]*(\/>|<\/svg>)$/.test(text) ? { width: 10, height: 10 } : null;
  }
}
