# Full-height diagram editor with a pannable preview: design

## Intent

The preview is only as tall as the rendered diagram, so seeing more of a large diagram means panning around a small view while much of the window stays empty. The editor and preview should use all the available space, and diagrams should be pannable where possible.

## Goals, non-goals, anti-goals

- **Goal:** the element holding the source editor and the preview fills the window's remaining height.
- **Goal:** long source scrolls inside the editor; the preview has the same height as the editor.
- **Goal:** Mermaid keeps Obsidian's zoom and pan, using the full preview. Kroki diagrams gain zoom and pan.
- **Non-goals:** a draggable divider or other column widths, remembered zoom or position, export output, sketches, the diagram list, the PDF and note reports.
- **Anti-goals:** the window scrolling to reach more source; Kroki SVG inserted into the page as markup (it stays an `<img>`); replacing or fighting Obsidian's Mermaid controls.

## Constraints

- Read from the Obsidian 1.16.0 bundle, not yet tried in the app: its Mermaid zoom controls appear only for a diagram shrunk to fit the width, a zoomed view expands to its containing element, and it resets when that element is resized. It listens on the `.mermaid` element, so that element must get the preview's height.
- The plugin's minimum Obsidian version is 1.14.0. The layout must not depend on Mermaid offering zoom.
- Kroki is off by default, and its off and error messages still show in the preview.

## Approaches

- **A. Layout only:** full height, Mermaid pans as it does today, Kroki only gets scrollbars. Least code, no real Kroki panning.
- **B. One viewer of our own for both:** identical behavior and drag at any zoom, but the most code and a likely clash with Obsidian's Mermaid handling.
- **C. Add zoom and pan to Kroki only (picked):** both kinds can pan without replacing what works. The two sets of controls may differ slightly.

## Design

```
title bar                                   [Export] [Delete]
(disk conflict banner, when shown)
┌─ source (scrolls) ──────┐  ┌─ preview ─────────────[+]┐
│                         │  │                       [−]│
│                         │  │        diagram        [⟲]│
└─────────────────────────┘  └──────────────────────────┘
bottom of the window
```

### Layout (all diagram types)

- The two columns stay side by side and equal in width, and fill the height left under the title bar and any banner.
- In a very short window they stop shrinking at 320px and the page scrolls instead.
- A diagram taller than the preview, when not zoomed, scrolls inside the preview.

### Kroki zoom and pan

- A new render appears at its natural size, shrunk if needed to fit the width, as now.
- Buttons at the top right of the preview: zoom in, zoom out, reset. Double-click toggles between fitted and zoomed in. ⌘/Ctrl + scroll zooms at the pointer. A plain scroll never zooms.
- Dragging moves the diagram once zoomed in. It cannot be dragged out of view.
- Zoom ranges from the fitted size to 3× natural size. Unlike Mermaid, this is available even when the diagram was not shrunk.
- With the preview focused: `+` and `-` zoom, `0` resets, arrow keys move.
- Each new render, including after an edit, starts fitted again, as Mermaid does.

## Verification

- Automated tests: zoom limits, reset, dragging and its bounds, keyboard, and reset on a new render. jsdom does no layout, so heights cannot be tested there.
- Manual, in Obsidian: short and tall windows, long source, a wide and a tall diagram for both Mermaid and Kroki, Mermaid zoom filling the preview.

## Release

New feature, so a minor bump: 0.22.0 to 0.23.0. Branch `feat/diagram-preview-fill`, stacked on `feat/opaque-mermaid-export` (PR #16).

## Left to the builder

Component and function names, zoom step sizes, how zoom and position are applied, button styling.
