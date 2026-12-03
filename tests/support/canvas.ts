import { vi } from "vitest";

/** Stands in for image decoding and the 2D canvas; returns the drawing calls in order. */
export function stubCanvas(blob: Blob | null = { arrayBuffer: async () => new ArrayBuffer(3) } as Blob): unknown[][] {
  const calls: unknown[][] = [];
  const context = {
    fillStyle: "",
    fillRect: (...args: number[]) => calls.push(["fillRect", context.fillStyle, ...args]),
    drawImage: (_image: unknown, ...args: number[]) => calls.push(["drawImage", ...args]),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(blob));
  vi.stubGlobal("Image", class { src = ""; decoding = ""; decode = async () => {}; });
  return calls;
}
