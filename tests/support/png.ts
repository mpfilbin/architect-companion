/** The first bytes of a PNG: signature and IHDR chunk with the given pixel size (enough for pngDimensions). */
export function pngHeader(width: number, height: number): ArrayBuffer {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes.buffer;
}
