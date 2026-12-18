/** Prints self-contained HTML to a PDF (C-13). Where the platform cannot, there is no `PdfRenderer` at all. */
export interface PdfRenderer {
  /** Whether `html` is small enough to print. */
  fits(html: string): boolean;
  /** The PDF's bytes. Rejects when `html` does not fit, or printing fails or times out. */
  render(html: string): Promise<ArrayBuffer>;
}
