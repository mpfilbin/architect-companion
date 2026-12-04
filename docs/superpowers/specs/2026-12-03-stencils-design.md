# Stencils for tldraw sketches: design

## Intent

A software architect draws the same things again and again: cloud provider icons and their own building blocks. tldraw has no stencil library, so today each one is dragged in as a loose file or redrawn. This adds a stencil panel to tldraw sketches, filled in two ways: by importing Excalidraw libraries and SVG files (mainly cloud icons), and by saving part of a drawing as a stencil (your own blocks).

## Goals, non-goals, anti-goals

- **Goals**
  - One vault-wide stencil library, shown in a panel beside the sketch canvas.
  - Import an Excalidraw library file (`.excalidrawlib`) as a whole: each library becomes its own group.
  - Add SVG files to a group.
  - Save the selected shapes of the current sketch as a stencil.
  - Click or drag a stencil onto the canvas.
  - Imported cloud icons keep their colors and fills.
- **Non-goals**
  - Excalidraw sketches (they open in the Excalidraw plugin, which has its own libraries); per-project libraries; browsing or downloading libraries from the web; choosing items before importing; editing a stencil in place; moving stencils between groups; reordering; recoloring pictures; exporting a library; other formats (draw.io, `.tldrlib`).
- **Anti-goals**
  - Any network request.
  - Writing outside the stencil folder.
  - Any file-supplied text placed into the page, or into generated SVG, unescaped.
  - A sketch depending on the library: a drawing must stay complete and portable on its own.

## Constraints

- Sketches make no network requests (threat model C-15). Stencils are local files only.
- tldraw and React live only under `src/ui/sketches/react/`. `src/domain/` must not import `obsidian`, `svelte` or the DOM.
- Vault files are written through the vault API only. Stencil JSON is user-editable and synced, so everything read from it is validated, as `data.json` is.
- tldraw is 4.5.12. It has `Editor.getContentFromCurrentPage` and `putContentOntoCurrentPage`, and pasted content goes through `registerExternalContentHandler("tldraw")`, which this plugin already wraps with the snapshot sanitiser.
- Sketch images are stored inline, and only `data:` URLs are ever resolved. A placed picture must be an inline image asset.
- Desktop only (`isDesktopOnly`), minimum Obsidian 1.14.0.
- tldraw's own Excalidraw importer is not used: on seven public cloud libraries it turned 17–100% of color uses black, dropped the fill from filled shapes, and would throw on libraries lacking `boundElements`.
- The docs under `docs/superpowers/` are a historical record; do not edit older ones.

## Approaches

How to turn an Excalidraw library item into a picture:

- **A. Our own converter (picked).** No new dependency, works offline. Looks clean rather than hand-drawn, and hatched fills and the handwriting font are approximated. In the seven sample libraries (4,119 shapes) none used images, frames or embeds, 70% used the clean "architect" style, and only a few used dashes or transparency.
- **B. Bundle Excalidraw's exporter.** Exact look, but a large new dependency, and fonts it fetches would have to be switched off.
- **C. Use the installed Excalidraw plugin.** Needs that plugin, and a temporary file per item, which is slow and fragile for hundreds of items.

## Design

### The panel

- A **Stencils** button in the sketch header, before Export, toggles a panel beside the canvas. It appears for tldraw sketches only, and starts closed.
- The panel has a search box and the groups, then **Import library…**, **Add SVG files…** and **Save selection…**.
- Groups are collapsible. "My stencils" comes first, the rest alphabetical. Each shows its stencils as a grid of thumbnails with names. An empty library shows a short hint.
- Search matches stencil names, case-insensitively, across all groups, and opens the groups that match.
- A picture's thumbnail is the picture itself. Each stencil has a menu: Rename, Delete. Each group has Rename and Delete, with a confirmation naming how many stencils go. Renaming a stencil or group to a name already in use is refused with a message. Names are trimmed, required, and at most 80 characters.
- The panel talks to tldraw through small additions to the existing Svelte-to-tldraw bridge (`SketchIsland`): place a picture, place saved shapes, read the selection as saved content, and report when the selection changes.

### Placing a stencil

- A click places it in the middle of the visible canvas and selects it. A drag places it where it is dropped. Either is one undo step.
- A picture keeps its natural size, shrunk if its longest side exceeds 160 units, never enlarged. Saved shapes keep their saved size.
- A picture is placed as an inline image asset. Saved shapes are placed through the existing sanitised, schema-migrating paste path.
- The panel reflects changes to the stencil files made outside the plugin, such as a sync, without reopening the sketch.

### Importing

- **Import library…** opens the system file picker for one `.excalidrawlib` file. The whole library becomes one group named after the file (without its extension). Importing a library whose group name exists asks before replacing that group.
- Both Excalidraw library formats are read: version 2 (`libraryItems`) and version 1 (`library`). Items keep their names; unnamed items become "Item 1", "Item 2", and so on. Anything else is refused with a message saying why.
- The result is reported: "Imported 249 stencils into AWS Architecture Icons", or how many were skipped and why.
- **Add SVG files…** opens the file picker for one or more `.svg` files. A small dialog asks for the group, defaulting to "SVG icons" and offering existing groups. Each file becomes a stencil named after the file; a repeated name in a group gets "(2)". A file that isn't well-formed SVG is skipped and reported.
- Limits, starting points the builder may adjust: a library file ≤ 25 MB, ≤ 2,000 items per library, ≤ 2,000 shapes per item, ≤ 10,000 points per shape, an SVG file ≤ 2 MB.

### The converter

- It is pure and lives in `src/domain/`. Each library item becomes one SVG picture, sized from the item's bounds plus room for the stroke.
- Supported: rectangle, diamond and ellipse (rounded corners where set); lines, open or closed (closed when the last point meets the first), with closed filled lines drawn as filled polygons; arrows with arrowheads; freehand; text, including text bound inside a shape (centered in it), with size, alignment and color; rotation; opacity; stroke width and dashed or dotted strokes; solid fills.
- Hatched and cross-hatched fills become a lighter solid fill of the same color. Roughness is ignored.
- Skipped: deleted shapes, images, frames, embeds, iframes. An item with nothing left to draw is dropped.
- Fonts: the code font maps to monospace, every other to sans-serif.
- The SVG is built only from validated values: numbers must be finite and are clamped, colors must match a strict pattern (otherwise black, or none for "transparent"), text is escaped, and no other string from the file reaches the output.

### Saving your own

- **Save selection…** is available when something is selected. A dialog asks for a name (required, trimmed) and a group (existing groups, or a new one), defaulting to "My stencils". A repeated name in a group gets "(2)".
- A saved stencil holds the selected shapes with their bindings and assets as native, editable shapes, plus a small thumbnail. One over 2 MB is refused with a message.

### Storage and settings

- One JSON file per group, `<slug>.stencils.json`, in the stencil folder. The format has a marker and version, and is human-readable. A file in the folder that is not a valid stencil file is ignored, never overwritten.
- New setting **Stencil folder**, default `Stencils`, relative to the vault root, stored in `data.json` and validated on load. A value that is empty, absolute, hidden, or has `..` or `.` parts is rejected; the old value stays. Changing it moves nothing, and the setting's description says so.
- The folder is created on the first write. Writes are confined to it, group file names come only from slugs (two names with the same slug get a numeric suffix), and writes are serialized and re-read the file before changing it, as the project store does.
- A `StencilStore` in `src/storage/` is the only writer. The plugin exposes it to the UI the way it exposes Kroki.

### What a drawing keeps

- Placing a stencil copies it into the sketch's `.tldr` file. Moving a project, or opening it in another vault, keeps every placed stencil. Changing or deleting a stencil later does not touch drawings that used it.

## Security and docs

- This adds a new file-system capability (the stencil folder), a native file dialog, a new `data.json` key, and parsers over untrusted JSON and SVG. In the threat model: extend C-1 for the new write location, add a control (C-18) covering the file picker, the caps, the converter's safe construction, SVG used only as an inline image, and the setting validation, and add a log row. The PR description must call these out and say "Threat model: updated (C-1, C-18)".
- README: the feature list and the settings table. Add `docs/testing/stencils-manual-checks.md`.

## Verification

- Automated: the converter on small hand-made libraries in both formats, including a missing `boundElements`, unnamed items, unsupported shapes, and hostile values (non-finite numbers, bad colors, markup in text, over-limit sizes); the store round trip, name collisions, ignored invalid files and path confinement; the setting's validation; the panel's search, insert, rename, delete, import and save flows with the file picker stubbed; and that a placed picture is an inline `data:` asset.
- Manual, in Obsidian, with real libraries: a large AWS library (hundreds of items), a GCP one with unnamed items, and an older v1 one. Compare the icons with excalidraw.com, place by click and by drag, undo, move a project into another vault and confirm its drawings keep their stencils, and confirm the DevTools network panel stays empty.

## Release

New feature, so a minor bump: 0.23.0 to 0.24.0. Branch `feat/stencils`.

## Left to the builder

File and component names; the stencil file's fields; how thumbnails are made for saved shapes (SVG or small PNG, whichever keeps files small); how the drag is carried to the canvas; how curves and arrowheads are drawn; the limits above if a real library needs different ones; panel styling.
