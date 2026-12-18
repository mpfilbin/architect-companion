import type { SketchRenderer } from "../../report/ports/SketchRenderer";
import { renderSketchPng, renderSketchSvg } from "./render-sketch-svg";

/** The `SketchRenderer` port over a hidden tldraw editor, given the user's tldraw license key. */
export function tldrawSketchRenderer(licenseKey?: string): SketchRenderer {
  return {
    svg: (snapshot) => renderSketchSvg(snapshot, undefined, licenseKey),
    png: (snapshot) => renderSketchPng(snapshot, undefined, licenseKey),
  };
}
