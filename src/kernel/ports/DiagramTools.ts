/** Whether a diagram source is valid. "unchecked" means nothing here could decide. */
export type DiagramCheck = { status: "valid" } | { status: "invalid"; message: string } | { status: "unchecked"; reason: string };

/** "png" is opaque for Mermaid; "png-transparent" is only offered for Mermaid. */
export type DiagramFormat = "svg" | "png" | "png-transparent";

export type CopyFormat = "png" | "svg";

/** The clipboard calls used; Electron's (Chromium's) navigator.clipboard has both. */
export interface DiagramClipboard {
  write(items: ClipboardItem[]): Promise<void>;
  writeText(text: string): Promise<void>;
}

/** What the diagram screens do with a diagram's source: check it, export it, copy it. Mermaid is local; the rest go through Kroki. */
export interface DiagramTools {
  /** Whether the source is valid. Mermaid is parsed locally; other types need Kroki on, else only a structure check. */
  check(type: string, source: string): Promise<DiagramCheck>;
  /** The export bytes (or SVG text) for one diagram. Kroki types refuse while Kroki is off. */
  export(type: string, source: string, format: DiagramFormat): Promise<ArrayBuffer | string>;
  /** Puts the diagram on `clipboard` (the window's own, by default) as a PNG image or SVG markup. */
  copy(type: string, source: string, format: CopyFormat, clipboard?: DiagramClipboard): Promise<void>;
}
