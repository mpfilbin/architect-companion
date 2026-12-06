# Layers in sketches

Status: approved 2026-12-05, with the four choices under "Decisions".

## Goal

Let a sketch be drawn in layers, as in a drawing or design tool: create, name, rename, delete, show and hide layers,
and move them up and down. A new sketch opens with one layer, the **Base layer**. Someone who never opens the
panel notices nothing, and every existing sketch opens as it was, entirely on the Base layer.

## What a layer is

tldraw has no layers. Its pages are separate canvases, and its groups and frames change how shapes move and nest. The
example on tldraw.dev, "layer panel", is a list of shapes with an eye icon, not layers in this sense. So a layer here
is a name that top-level shapes carry, plus an order and a visibility flag the editor enforces:

- **Which layers exist:** a list on the page record, `page.meta.layers`, ordered bottom to top:
  `{ id, name, hidden }`. The Base layer has the fixed id `base`; when the list is missing it is implied, so an old
  sketch needs no migration.
- **Which layer a shape is on:** `shape.meta.layerId`. A shape with no `layerId`, or one naming a layer that does not
  exist (pasted from another sketch, or its layer was deleted), counts as being on the Base layer. Only top-level
  shapes matter: what is inside a group or frame goes with it.
- **The active layer** is the layer new shapes go to. It is part of the editor session, not the file, so choosing it
  does not change the sketch.

Both pieces of metadata live in tldraw's own record `meta` fields, which tldraw keeps and saves in the `.tldr` file.
The file stays an ordinary tldraw file, and `SCHEMA_VERSION` is untouched.

## Behaviour

- **New shapes** are stamped with the active layer as they are created, whatever made them: a tool, a paste, a
  duplicate of a shape on another layer keeps that shape's layer, a stencil dropped from the panel. A shape that
  already names a layer keeps it, even one the sketch does not have: undo brings back what a deleted layer held
  before it brings back the layer, so the name cannot be checked at that moment, and a name with no layer reads as
  the Base layer. Grouping puts the new group on the active layer, and a shape taken out of a group keeps whatever
  layer it had, or none (the Base layer).
- **Order.** Shapes on a higher layer draw above shapes on a lower one. The editor keeps this true by re-indexing the
  page's top-level shapes whenever one is added, changes layer, or a layer moves, keeping the existing order within
  each layer. "Bring to front" and "Send to back" therefore work within a shape's own layer.
- **Hiding.** A hidden layer's shapes are not drawn, cannot be selected or hit, and are left out of every export and of
  the report, because the editor itself treats them as hidden (`getShapeVisibility`). The flag is saved with the file.
- **Delete.** Removing a layer asks first and says how many shapes go with it. The layer and its shapes are removed in
  one undo step.
- **Undo.** Every layer change is one undo step.

## The panel

A **Layers** button in the toolbar, beside Stencils, opens a floating panel in the editor, drawn in React like the
Stencils panel and hidden in focus mode. It floats over the left of the canvas, beside the Stencils panel when both are
open, because tldraw's style panel takes the right whenever something is selected. Layers are listed top to bottom, as they draw. Each row has:

- an eye to show or hide it;
- its name, which is renamed in place (double-click, or the rename button), with Enter to accept and Escape to cancel;
- how many shapes it holds;
- move up and move down (disabled at the ends);
- delete (absent on the Base layer);
- **Move selection here**, which puts the selected shapes on that layer.

Clicking a row makes it the active layer, shown highlighted. **Add layer** at the bottom creates "Layer 2", "Layer 3"
and so on above the active layer, makes it active, and puts its name straight into edit mode. Names may repeat; a
blank name is refused and the old one kept.

The Base layer can be renamed, hidden and moved like any other.

## Out of scope

Locking a layer, per-layer opacity, selecting every shape on a layer, dragging rows to reorder, merging layers, layers
inside a group or frame, and a different layer list per tldraw page (sketches use one page).

## Limits

Plugin versions without layers show a layered sketch with every layer visible, in the saved order, and keep the layer
data when they save it, since tldraw preserves `meta`.

## Testing

Domain tests for the layer rules: reading the list, the Base layer implied and fixed, unknown layers resolving to Base,
moving, renaming, adding names, counts, and the stacking order. Component tests for the panel: rows, rename, add,
delete with its confirmation, show and hide, move, move selection, active layer. Editor-level tests, with a fake editor,
since the suite has no real tldraw editor, that a new shape takes the active layer, that a hidden layer's shapes drop
out of the export, and that the order holds after each change. The existing sketch tests pass, but their tldraw mocks
gain the calls the editor now makes (`isShapeHidden` and the side-effect hooks). The behaviour was also checked in a
real tldraw editor in a headless browser, and a manual checklist is in `docs/testing/`.

## Delivery

One pull request, version 0.38.0 (a new feature).

## Decisions

1. **A layer is a tag on top-level shapes, with the order enforced**, not a group, a frame or a tldraw page. It is the
   only form that keeps normal drawing and selection working, at the cost that "bring to front" stops at the layer's
   edge.
2. **Deleting a layer deletes its shapes** (after a confirmation, in one undo step), rather than moving them to the
   Base layer. Moving them there stays one click away: select them, press Move selection here on Base, then delete.
3. **The Base layer cannot be deleted**, but can be renamed, hidden and moved. It is where old and pasted shapes land,
   so there is always somewhere for a shape to be.
4. **Move selection here** is included, although you did not list it: without it a layer can only be filled by
   drawing on it, and a shape cannot change layer once drawn.
