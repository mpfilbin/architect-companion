import type { App } from "obsidian";
import type { SketchCanvases } from "../../kernel/ports/SketchCanvas";
import { mountSketch, type ColorScheme } from "./mountSketch";

/** The sketch canvas as a tldraw island in an Obsidian view: it starts in the app's theme and follows it. */
export class TldrawSketchCanvases implements SketchCanvases {
  constructor(private readonly app: App) {}

  mount(el: HTMLElement, props: Parameters<SketchCanvases["mount"]>[1]): ReturnType<SketchCanvases["mount"]> {
    const scheme = (): ColorScheme => (document.body.classList.contains("theme-dark") ? "dark" : "light");
    const island = mountSketch(el, { ...props, colorScheme: scheme() });
    const theme = this.app.workspace.on("css-change", () => island.update({ colorScheme: scheme() }));
    return {
      ...island,
      unmount: () => {
        this.app.workspace.offref(theme);
        island.unmount();
      },
    };
  }
}
