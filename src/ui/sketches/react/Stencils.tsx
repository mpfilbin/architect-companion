import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { DefaultToolbar, DefaultToolbarContent, TldrawUiToolbarButton, useEditor, useValue } from "tldraw";

/** Fills an element inside the editor with the stencil panel, which is not React; returns its teardown. */
export type MountStencilPanel = (el: HTMLElement) => () => void;

interface Stencils {
  open: boolean;
  toggle(): void;
  mountPanel: MountStencilPanel;
}

const StencilsContext = createContext<Stencils | null>(null);

/** Holds whether the panel is open. Without `mountPanel` (the hidden export) the editor has no stencil UI. */
export function StencilsProvider({ mountPanel, children }: { mountPanel?: MountStencilPanel; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const stencils = mountPanel ? { open, toggle: () => setOpen((was) => !was), mountPanel } : null;
  return <StencilsContext.Provider value={stencils}>{children}</StencilsContext.Provider>;
}

/** Lucide's "shapes" (ISC), drawn here because nothing under react/ may use Obsidian's icons. */
const SHAPES_ICON = (
  <svg className="ac-stencils-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <circle cx="17.5" cy="17.5" r="3.5" />
  </svg>
);

/**
 * One item more than tldraw's toolbar defaults (8 items at 470 px, 40 px each), so on a wide editor the added
 * button pushes no tool into the overflow menu.
 */
const TOOLBAR_MAX_ITEMS = 9;
const TOOLBAR_MAX_SIZE_PX = 510;

/** tldraw's toolbar with the Stencils button first, where no width pushes it into the overflow menu. */
export function StencilsToolbar() {
  return (
    <DefaultToolbar maxItems={TOOLBAR_MAX_ITEMS} maxSizePx={TOOLBAR_MAX_SIZE_PX}>
      <StencilsButton />
      <DefaultToolbarContent />
    </DefaultToolbar>
  );
}

/** Wrapped in a div: tldraw gives the number keys to the toolbar's own buttons in order, and 1 must stay Select. */
export function StencilsButton() {
  const stencils = useContext(StencilsContext);
  if (!stencils) return null;
  return (
    <div className="ac-stencils-tool">
      <TldrawUiToolbarButton type="tool" className="ac-stencils-toggle" aria-label="Stencils" data-tooltip-position="top" aria-pressed={stencils.open} onClick={stencils.toggle}>
        {SHAPES_ICON}
      </TldrawUiToolbarButton>
    </div>
  );
}

/** The floating panel's container: a child of the editor, so it hides with tldraw's own UI in focus mode. */
export function StencilsPanel() {
  const stencils = useContext(StencilsContext);
  const editor = useEditor();
  const focusMode = useValue("ac-focus-mode", () => editor.getInstanceState().isFocusMode, [editor]);
  const ref = useRef<HTMLDivElement>(null);
  const shown = stencils !== null && stencils.open && !focusMode;
  const mountPanel = stencils?.mountPanel;

  useEffect(() => {
    const el = ref.current;
    if (!shown || !el || !mountPanel) return;
    // tldraw takes Escape to cancel on the canvas, which would pull focus out of the panel.
    const keepEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") event.stopPropagation();
    };
    el.addEventListener("keydown", keepEscape);
    el.addEventListener("keyup", keepEscape);
    const teardown = mountPanel(el);
    return () => {
      el.removeEventListener("keydown", keepEscape);
      el.removeEventListener("keyup", keepEscape);
      teardown();
    };
  }, [shown, mountPanel]);

  return shown ? <div className="ac-stencil-slot" ref={ref} /> : null;
}
