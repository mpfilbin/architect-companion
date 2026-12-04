# Picture and editable variants of a stencil group: design

## Intent

A library can be imported as pictures (exact look) or as editable shapes, but only one at a time: importing again with the other choice replaces the group. Icons are best used as pictures, and the moment you need to change one, you want the editable version. This lets one import keep both, and a switch on the group chooses which version the panel shows and places.

## Goals, non-goals, anti-goals

- **Goals**
  - The import dialog offers **Both** next to **Pictures** and **Editable shapes**.
  - A group imported as both keeps each library item as a linked pair: its picture and its editable shapes.
  - A group with pairs shows a **Pictures | Editable** switch. It decides what the panel lists and what a click or drag places. The choice is remembered with the group.
  - Renaming or deleting a stencil acts on both versions of a pair.
- **Non-goals**
  - Adding the second version to an existing group without importing the library again (importing a library whose group name exists still replaces the whole group, after asking); switching a single stencil on its own; turning a picture group into shapes (the library file is not kept); mixing variants of different libraries.
- **Anti-goals**
  - A stencil that disappears from both views.
  - Older plugin versions silently rewriting a group file they do not understand.
  - Anything new reaching the network, or any string from a library other than label text reaching tldraw.

## Constraints

- Everything from the stencils and editable import designs stays in force: sketches make no network requests, `src/domain/` stays pure, tldraw and React stay under `src/ui/sketches/react/`, `StencilStore` is the only writer of the stencil folder, a library file and a stencil file are untrusted, and the limits (2 MB per stored stencil, 25 MB library file, and the rest).
- A stencil item stays one of two kinds, `picture` or `shapes`. The link is a field on the item, so a group's other items (saved selections, SVG files) are unchanged.
- The stencil file format is versioned: tldraw-free, human-readable JSON, validated field by field when read.

## Approaches

Where the link between the two versions lives:

- **A. One group holds both (picked).** Each library item is stored as two items sharing a `pair` id, and the group file records the chosen view. The link survives renames and syncing. Needs a small addition to the file format.
- **B. Two groups shown as one.** A Pictures group and an Editable group, paired by name in the panel. No format change, but renaming or deleting must keep both in step, and a name clash breaks the pairing.

## Design

### The file format

- An item may carry `pair`: a short id (letters, digits, `-` and `_`, up to 64 characters) shared by its picture and its shapes. A group file may carry `view`: `"pictures"` or `"shapes"`.
- An item is **paired** only when exactly one item of the other kind has the same `pair` id. A `pair` id that matches nothing, or matches two items of the same kind, makes the item behave as if it had no `pair`.
- The file's `version` is 2 when any item has a `pair` or the group has a `view`, otherwise 1. The reader accepts both. A plugin version that only knows version 1 ignores a version 2 file instead of rewriting it.
- Invalid `pair` or `view` values are dropped when the file is read, with the item kept as unpaired.

### What a group shows

- A group's visible stencils are its unpaired items plus, for each pair, the item of the kind named by the group's `view` (default: the one the import suggested, else pictures).
- A group with at least one pair has the switch in its header, between its name and its count; the count is the number of visible stencils. A group with no pairs shows no switch and ignores `view`.
- Search matches the names of the visible stencils only. Clicking or dragging a stencil places that item, as now.
- Switching saves the new `view` to the group's file.

### Renaming and deleting

- Renaming a stencil renames both items of its pair; the new name must not already be used by another stencil in the group.
- Deleting a stencil deletes both items of its pair.
- Renaming or deleting a group acts on the whole group, as now.

### Importing

- The **Import as** dialog gains **Both**. The suggestion decides the preselected choice, as now, and for **Both** the view starts as the suggested mode. **Both** and **Editable shapes** are offered only when the sketch editor is ready.
- **Both** builds the pictures and the editable shapes for each library item and links the two as a pair, keyed by the item's position in the library. An item that can be built one way only is stored unpaired, so it shows in both views. A library with nothing drawable either way is refused and writes nothing.
- Everything else about importing is unchanged, including the group name, the replace confirmation, the limits, and the notice, which says how many stencils were imported (counting a pair once) and how many were skipped.

### Storage

- One file per group, as now. A pair's two items share the group name and have different ids. Names are checked for uniqueness once per pair.
- The store gains one operation, to set a group's view. Renaming and deleting a stencil resolve the pair inside the same serialized, re-reading write as today.

## Security and docs

- No new capability: the same file picker, store and folder. The reader gains two validated fields (`pair`: a short id; `view`: one of two values). Update C-18 and the review log. The PR description says `Threat model: updated (C-18)`.
- README: describe **Both** and the switch. Add checks to `docs/testing/stencils-manual-checks.md`.

## Verification

- Automated: reading and writing groups with pairs and a view (including the version rule, invalid and dangling `pair` values, and a version 1 file); the visible-stencils rule and the switch's presence; renaming and deleting a pair, including a name clash; the store's set-view operation and its serialized, re-reading write; **Both** in the import dialog and its availability; building pairs (keyed by library position, partial pairs unpaired, nothing drawable refused); the panel's switch, what a click places in each view, search in the visible view, and the count.
- Manual, in Obsidian, with your Decision flow control file: import as **Both**, switch between the views and place from each, rename and delete a stencil and see both versions go, import again to replace, and confirm a group with no pairs shows no switch.

## Release

New feature, so a minor bump: 0.25.0 to 0.26.0. Branch `feat/stencil-variants`, built on `feat/edit-stencils` (PR #19), so that PR merges first.

## Left to the builder

Field and function names beyond those above; how the pair id is derived from the library position; the switch's look and accessibility labels; the wording of the notices and the **Both** option.
