import { base64Utf8 } from "../../kernel/encoding";

function dimension(value: string | null): number | null {
  if (!value) return null;
  const number = Number.parseFloat(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

export function svgSize(svg: string): { width: number; height: number } {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  const width = dimension(root.getAttribute("width"));
  const height = dimension(root.getAttribute("height"));
  if (width && height) return { width, height };
  const box = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  if (box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0) return { width: box[2], height: box[3] };
  return { width: 800, height: 600 };
}

/** Draws the SVG (as a data-URL <img>, so the canvas stays untainted) at `scale`, over `background` if given, and encodes PNG. */
export async function svgToPng(svg: string, background: string | null = null, scale = 2): Promise<ArrayBuffer> {
  const { width, height } = svgSize(svg);
  const image = new Image();
  image.decoding = "async";
  image.src = `data:image/svg+xml;base64,${base64Utf8(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create a drawing surface for PNG export");
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("PNG export failed");
  return blob.arrayBuffer();
}
