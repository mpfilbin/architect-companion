// esbuild loads .css as text (esbuild.config.mjs); injected by services/tldraw-css.ts only while a sketch is open.
import css from "tldraw/tldraw.css";

export const TLDRAW_CSS: string = css;
