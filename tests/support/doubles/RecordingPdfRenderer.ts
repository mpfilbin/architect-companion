import type { PdfRenderer } from "../../../src/kernel/ports/PdfRenderer";

export const RECORDED_PDF = [37, 80, 68, 70];

/** Records the pages it is asked to print. `maxBytes` is how large a page may be and still fit. */
export class RecordingPdfRenderer implements PdfRenderer {
  readonly pages: string[] = [];

  constructor(private readonly maxBytes = 1_500_000) {}

  fits(html: string): boolean {
    return new TextEncoder().encode(html).length <= this.maxBytes;
  }

  async render(html: string): Promise<ArrayBuffer> {
    this.pages.push(html);
    return new Uint8Array(RECORDED_PDF).buffer;
  }
}
