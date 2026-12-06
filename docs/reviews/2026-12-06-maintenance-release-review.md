# Code review: `feat/required-field-highlight` (0.45.0)

**Status: all seven findings are fixed, each with tests, in the commit that follows this review.** Re-run the manual checks listed at the end.

Reviewed 2026-12-06 against `master`, before pushing. Each finding below was confirmed by reading the code; none has been reproduced in Obsidian yet. Fix the four **Must fix** items before the PR; the **Should fix** items can go in this PR or a follow-up.

No CLAUDE.md rule is broken: the 0.44.0 → 0.45.0 bump is in its own `chore:` commit.

## Must fix

### 1. Kroki diagram jumps to an edge on the first zoom
- **Where:** `src/ui/diagrams/ZoomableImage.svelte` (`current()`, around line 39), with `styles.css` `.ac-zoom-view:not(.is-zoomed) .ac-diagram-image`.
- **What:** the fitted image is now drawn centred by `object-fit: contain` inside an image element that fills the view, but `current()` still starts zooming from `{ x: 0, y: 0 }` (the scroll offset). `clampView` then pins the zoomed image to the left or top edge.
- **How it shows:** a tall PlantUML diagram in a wide pane sits centred. Zoom in or double-click, and it jumps to the left edge; the point under the pointer does not stay put. A wide diagram in a tall pane jumps to the top.
- **Fix:** start the fitted view from the centred offset: `x = (box.width - measured.width) / 2`, `y = (box.height - measured.height) / 2`. Add a test that the first zoom step keeps the middle of a tall image in the middle.

### 2. Delete folder can say "It is empty." and still delete files
- **Where:** `src/ui/components/folder-actions.ts` `deleteFolder` (around line 193), with `ProjectStore.deleteFolder`.
- **What:** the count in the question only covers what the list shows (diagrams, sketches, `.md` notes). The store trashes the whole vault folder, including images, PDFs, canvases and `*.excalidraw.md` drawings, which the lists leave out (`isNoteFile`, `listTree`).
- **How it shows:** `notes/Research/` holds only `diagram.png` and `sketch.excalidraw.md`. **Delete folder…** says "It is empty." Confirming trashes both files, permanently if Obsidian is set to delete files permanently.
- **Fix:** count every file under the vault folder (walk `TFolder.children`) and say how many other files go too, for example "Its 2 notes and 3 other files…". Add store or module tests for a folder holding non-listed files.

### 3. Clearing the characteristic search reopens the whole list
- **Where:** `src/ui/quality/AddCharacteristicModal.ts` (the clear-button handler, around line 67, and the `input` event sent in `onSelect`).
- **What:** to keep the red border in step, the clear button now sends a synthetic `input` event 0 ms after closing the list. `CharacteristicSuggest` hears it, sets `wanted = "matches"`, and Obsidian then asks for suggestions for `""`. `searchCharacteristics(defs, "")` returns every characteristic, so the list opens again. Closing that stale list is what the handler was for.
- **How it shows:** in **Add characteristic**, pick "Availability", then click the clear (×) button. The list closes, then reopens with the whole catalogue under the empty box.
- **Fix:** keep the refresh function that `markRequired` returns and call it instead of sending `input`, in both places. Add a test that clearing leaves the list closed.

### 4. A Notes folder called `exports` is listed but cannot be used
- **Where:** `src/storage/ProjectStore.ts` `folderPath`, `listFolders` and `requireFolder` (around line 544), and `src/domain/folders.ts` `isValidFolderPath` and `newFolderName`.
- **What:** the `exports` reservation is for the diagrams and sketches export folders. Notes now share the folder code, so it applies there too. But `projectNoteFiles` still lists notes in `notes/exports/`, and `folderTree` makes a folder for them.
- **How it shows:** a vault with `notes/exports/meeting.md` shows an **exports** folder in Notes. Renaming it, deleting it, adding a note in it, or dragging a note into it all fail with "That folder no longer exists". Creating a top-level Notes folder named `exports` is refused as "reserved for exported files".
- **Fix:** make the reservation depend on the module: pass the module, or a `reserved` flag, to `isValidFolderPath` and `newFolderName`, so `notes` has none. Note that `NewFolderModal`'s red-border check uses `newFolderName` too. Add tests for Notes with an `exports` folder.

## Should fix

### 5. An approved vision with no approver traps the user in edit mode
- **Where:** `src/ui/vision/VisionTab.svelte` (Save button, around line 55).
- **What:** Save is disabled whenever `needsApprover` is true, even with no changes, and Save is the only way back to view mode.
- **How it shows:** an existing `vision.json` has `status: approved` and `approvedBy: ""`. Click **Edit** just to look: Save is greyed out, and there is no way back to the view without typing an approver or changing the status.
- **Fix:** `disabled={$saving || ($dirty && needsApprover)}`, or add a Cancel button. Add a test for the unchanged-but-incomplete case.

### 6. Format no longer guards against breaking a valid diagram
- **Where:** `src/ui/diagrams/validate-format.ts` `formatSource` (around line 24).
- **What:** on `master`, `validateAndFormat` checked the formatted source again and kept the original, saying "Formatting was skipped because it would have broken the source". The split-out `formatSource` applies `formatDiagram` and reports a green "Source formatted." with no check. Dropping validation from Format was deliberate, to keep it local, but the guard went with it.
- **How it shows:** where `formatDiagram` hits an edge case that changes meaning, Format says "Source formatted." in green and the diagram stops rendering, with nothing saying Format caused it. The user can undo, but has no hint to.
- **Fix:** either re-check with Kroki after a change when Kroki is on (keep the old "skipped" message), or word the result as unchecked, for example "Source formatted (not validated)." in orange.

### 7. Rename with the name unchanged can still rename the file
- **Where:** `src/storage/ProjectStore.ts` `renameItem` (around line 558), and `openRenameItem` in `src/ui/components/folder-actions.ts`.
- **What:** the store compares `slugify(title) + ext` with the current file name. Files made outside the plugin are not slugs, so an unchanged title still differs. Separately, `openRenameItem` asks `confirmLeave` and closes the open editor before it knows whether anything will change.
- **How it shows:** `diagrams/My Flow.mmd` shows as "My Flow". **Rename… → Rename** without editing moves it to `my-flow.mmd`, changing its path, links and export names. If it is open, the editor also closes and reopens.
- **Fix:** in `openRenameItem`, close the dialog without doing anything when the typed title (trimmed) equals the title it opened with. Do this before `releaseOpenItem` and the store call. Add tests for a non-slug file name and for the open item not being reopened.

## After fixing

Run `npm run typecheck`, `npm test` and `npm run build`. Then re-run the affected manual checks:
- `docs/testing/diagram-menu-bar-manual-checks.md`, check 10 (zoom).
- `docs/testing/rename-delete-manual-checks.md`, checks 2 and 8.
- `docs/testing/note-folders-manual-checks.md`, check 8.
- `docs/testing/required-fields-manual-checks.md`: the Add characteristic and vision checks.
