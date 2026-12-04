# Editable stencil import: design

## Intent

Importing an Excalidraw library today draws each item as a picture. That keeps the look of cloud icons and logos, but a diagram set, such as the **Decision flow control** library (diamonds labeled "Condition", "Yes" and "No" ellipses, and arrows attached to them), cannot be edited: you can't retype a label or drag an arrow's end. This adds a second way to import a library, as real tldraw shapes, so the pieces stay editable after they are placed.

## Goals, non-goals, anti-goals

- **Goals**
  - When importing a library, choose **Pictures (exact look)** or **Editable shapes**, with a suggestion based on what is in the library.
  - Editable shapes are ordinary tldraw shapes once placed: labels can be retyped, arrows stay attached to the shapes they were attached to and can be dragged, colors and styles can be changed.
  - Library colors map to the nearest of tldraw's 13 colors.
  - Fix the two legacy Excalidraw details the picture import gets wrong (below).
- **Non-goals**
  - Exact colors (tldraw 4.5.12 has a fixed palette; exact colors need a tldraw 5 upgrade, a separate project); editing a stencil inside the library (place it, edit it, then **Save selection** as a new stencil); turning an already-imported picture group into shapes (import the library again); mixed groups; importing Excalidraw images or frames; SVG files (always pictures).
- **Anti-goals**
  - Any network request.
  - Any string from the library reaching tldraw other than label text and numbers: every color, font, dash, size and arrowhead is mapped to tldraw's own fixed values.
  - A stencil that is listed but cannot be placed.

## Constraints

- Everything from the stencils design stays in force: sketches make no network requests, `src/domain/` stays pure, tldraw and React stay under `src/ui/sketches/react/`, `StencilStore` is the only writer, a library file is untrusted input, and the limits (25 MB file, 2,000 items, 2,000 shapes per item, 10,000 points per shape, 2 MB per saved stencil, measured in bytes).
- tldraw is 4.5.12. Its shape records need tldraw's defaults, which only the editor knows (`editor.getShapeUtil(type).getDefaultProps()`), so the final records are built where the editor is. Its own Excalidraw importer (`putExcalidrawContent`) is the reference for how Excalidraw maps to tldraw, but it is not used: it throws on libraries without `boundElements`, maps colors by exact open-color shade (the decision-flow green and red come out black), and loses the fill of closed lines.
- Saved-shapes stencils already exist (`kind: "shapes"`: content, thumbnail, size). Editable imports are exactly that kind, so placing, validation (`isValidStencilContent`), the sanitised paste path and tldraw's schema migrations all apply unchanged.
- Version 1 Excalidraw libraries use older field names: freehand strokes are type `draw`, there is no `boundElements`, and rounded corners are `strokeSharpness: "round"`.

## Approaches

How the native shapes are made:

- **A. Build the shapes at import (picked).** A pure converter describes each shape in plain terms; the editor completes them with tldraw's defaults into saved-shapes content. Reuses all the existing machinery. Importing needs the sketch editor ready.
- **B. Store the descriptions, build at placement.** Works without an editor at import, and could re-map colors later, but is a new stencil kind and more code.
- **C. Use tldraw's own importer.** Dismissed, for the reasons above.

## Design

### Importing

- **Import library…** picks the file as before, then asks **Import as**: **Pictures (exact look)** or **Editable shapes**, with one chosen and a short reason shown ("Mostly diagram shapes, so editable shapes are suggested", or "Mostly line art, so pictures are suggested").
- The suggestion is **Editable shapes** when more than half of the library's shapes are rectangles, diamonds, ellipses, text or arrows, otherwise **Pictures**. On the libraries checked: Decision flow control (all diagram shapes) is editable; AWS, GCP, Azure, Kubernetes and the logo sets (mostly line art) are pictures.
- **Editable shapes** is offered only when the sketch editor is ready; otherwise only Pictures is, with a note saying why.
- A group is one or the other. Everything else about import is unchanged: the group is named after the file, importing over an existing group asks first, and the notice reports how many were imported and skipped. An item whose saved shapes would be over 2 MB, or that has nothing drawable, is skipped and counted; a library with nothing drawable is refused and writes nothing.
- Editable items show a thumbnail: the picture rendering (an SVG data URL, which saved-shapes stencils already allow), drawn with the same nearest colors, so it matches what is placed. The 13 colors are a table of tldraw's light-theme values for each name, copied into the code and pinned by a test against tldraw's own palette. An item's size is the bounds of what it draws.

### The mapping (pure, in `src/domain/`)

- **Shapes:** rectangle, ellipse and diamond become tldraw geo shapes, with rounded corners where set, rotation and opacity kept, and a label from text bound inside them. Standalone text becomes text shapes. Freehand strokes become draw shapes. Lines become line shapes (curved where rounded); a closed line with a fill becomes a filled freehand shape, since tldraw lines cannot be filled.
- **Arrows:** arrow shapes with start and end points, arrowheads (arrow, triangle, bar and dot; anything else none), elbow or curved where set, and a label from bound text. An end attached to a shape in the same item is attached to it in tldraw too; an end attached to nothing, or to something outside the item, stays free.
- **Groups:** Excalidraw groups become tldraw groups; a group that holds the whole item is dropped.
- **Colors:** each stroke and fill color becomes the nearest of tldraw's 13 colors by perceived color difference (black and white included; `transparent` is no fill). Nothing but those 13 names is ever stored.
- **Styles:** a solid fill is a solid fill and a hatched one is a patterned fill, none stays none. Stroke width maps to tldraw's four sizes. Dashed and dotted keep their style. Roughness 0 is tldraw's clean line style; any roughness uses its hand-drawn style. Fonts: code font to monospace, the hand-drawn family to tldraw's hand-drawn font, everything else to sans. Font sizes map to the nearest tldraw size, scaled to match.
- **Skipped:** deleted shapes, images, frames, embeds and iframes.
- Everything is validated as in the picture converter: finite, clamped numbers; unknown types ignored; the point and shape limits; no markup. Label text is plain text.

### In the editor

- A new bridge call turns the descriptions into saved-shapes content (shapes, bindings, assets, root shape ids and the current tldraw schema), using the editor's defaults. Nothing is placed on the canvas by importing.
- Editable stencils are placed exactly as saved-shapes stencils are, by click or drag.

### The two legacy fixes (both import modes)

- Type `draw` is read as freehand, so the freehand stroke in the version 1 logos library is no longer dropped from pictures.
- `strokeSharpness: "round"` is read as rounded corners.

## Security and docs

- No new capability: the same file picker, the same store and the same folder. The converter adds a second parser over untrusted library JSON; it reads fixed fields and emits only validated numbers, mapped enum names and label text. Update C-18 (the converter's second output, and the editor's defaults completing it), and add a review-log row. The PR description says `Threat model: updated (C-18)`.
- README: describe the **Import as** choice and the nearest-color rule. Add checks to `docs/testing/stencils-manual-checks.md`.

## Verification

- Automated: the mapping on small hand-made libraries in both formats (labels, bound arrows with one or both ends attached, groups, rotation, fills, dashes, fonts, the legacy field names, hostile values, and the limits); the nearest-color table, including that every output is one of the 13 names; the suggestion rule; the editor call with a stand-in editor (content is complete and valid); the import dialog's choice and its disabled state without an editor; that an item over 2 MB is skipped and counted; and the legacy fixes in the picture converter.
- Manual, in Obsidian, with your Decision flow control file: import as editable shapes, place a diamond, retype "Condition", drag an arrow's end, move a shape and see attached arrows follow, change a color, and **Save selection** the edited result. Import a cloud icon library as pictures to confirm nothing changed there, and check that the thumbnails match the placed colors.

## Release

New feature, so a minor bump: 0.24.0 to 0.25.0. Branch `feat/edit-stencils`.

## Left to the builder

File and function names; the exact description format between the converter and the editor; the color-difference formula; how arc bends and elbows are derived from Excalidraw points (follow tldraw's own importer where it is sound); the import dialog's wording and layout; whether the suggestion's threshold needs tuning on real libraries.
