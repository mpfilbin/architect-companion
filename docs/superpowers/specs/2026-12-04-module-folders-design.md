# Folders for diagrams and sketches

## Goal

Group diagrams and sketches into folders from their modules: create a folder, create a diagram or sketch inside
a folder, and drag existing ones into a folder.

## Storage

Folders are ordinary vault folders under the project's `diagrams/` and `sketches/` folders, at any depth. Nothing
new is persisted: no index file, no settings. Folders made or renamed in Obsidian's file explorer show up in the
module, and the module's folders show up in the file explorer.

- A diagram or sketch is identified by its path under the module folder (`payments/checkout.mmd`; just the file
  name at the top level). This is the `fileName` of `DiagramInfo` and `SketchInfo`, and the route `item`, so
  existing top-level items and saved view state keep working.
- File names are unique per folder, not per module.
- The top-level `exports/` folder holds exports and is never listed. Folders and files starting with a dot are
  ignored.
- Before this change, files in subfolders of `diagrams/` and `sketches/` were ignored. They are now listed.

## Behaviour

- The list header has **New** and **New folder**. The tree shows folders first (by name), then items (newest
  first). Empty folders are shown. A folder row opens and closes, and its **+** button creates a diagram or sketch
  in it.
- The New diagram and New sketch dialogs get a **Folder** field once a folder exists. New folder asks for a name
  and, once a folder exists, which folder to put it **Inside**.
- Folder names keep the user's spelling. Characters Obsidian can't use in links or Windows can't use in names
  (`\ / : * ? " < > | # ^ [ ]`), a leading or trailing dot, a name already used there (ignoring case) and a
  top-level `exports` are refused.
- Drag an item onto a folder to move it there. Drop it anywhere else in the list, or on **Move to top level**, to
  take it out. A move never renames: if the folder already has a file of that name it is refused.
- Moves go through `fileManager.renameFile`, so Obsidian updates links to the file.
- Moving the open item keeps it open: the module closes the editor, waits for its last save, moves the file and
  reopens it at the new path. If the editor holds changes it can't save (a disk conflict, or an unreadable
  sketch), it asks before discarding them, as navigation does.
- Which folders are closed is remembered while the workspace tab stays on the project; it is not persisted.

## Exports and the report

Export paths mirror the item's folder: `diagrams/exports/payments/checkout.mmd.svg`,
`sketches/exports/…`, `report-assets/payments/…`. `writeExport` accepts nested paths under those three folders,
with no empty, dot-prefixed or backslash segments. Moving an item does not move earlier exports. The report titles
a foldered item "Payments / Checkout".

## Out of scope

Renaming, moving and deleting folders in the module (use Obsidian's file explorer), dragging folders, selecting
several items, and a keyboard alternative to dragging (the file explorer can move files).
