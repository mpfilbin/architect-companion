import { Tldraw, getSnapshot, loadSnapshot, toRichText, type Editor, type TLEditorSnapshot } from "tldraw";
import { TLDRAW_ASSET_URLS } from "./assets";

export type ColorScheme = "light" | "dark";

export interface SketchCanvasProps {
  snapshot: unknown | null;
  colorScheme: ColorScheme;
  onReady(editor: Editor): void;
  onChange(snapshot: TLEditorSnapshot): void;
  onLoadError(): void;
}

/** Loads a snapshot into the editor; returns false when tldraw rejects it (e.g. schema mismatch). */
export function applySnapshot(editor: Editor, snapshot: unknown | null): boolean {
  if (snapshot === null) return true;
  try {
    loadSnapshot(editor.store, snapshot as TLEditorSnapshot);
    return true;
  } catch {
    return false;
  }
}

export function SketchCanvas(props: SketchCanvasProps) {
  return (
    <Tldraw
      assetUrls={TLDRAW_ASSET_URLS}
      onMount={(editor) => {
        props.onReady(editor);
        if (!applySnapshot(editor, props.snapshot)) props.onLoadError();
        editor.user.updateUserPreferences({ colorScheme: props.colorScheme });
        // No bookmark unfurling (it fetches the page): a pasted URL becomes plain text (spec §5.3).
        editor.registerExternalContentHandler("url", async ({ url, point }) => {
          const at = point ?? editor.getViewportPageBounds().center;
          editor.createShape({ type: "text", x: at.x, y: at.y, props: { richText: toRichText(url) } });
        });
        return editor.store.listen(() => props.onChange(getSnapshot(editor.store)), { source: "user", scope: "document" });
      }}
    />
  );
}
