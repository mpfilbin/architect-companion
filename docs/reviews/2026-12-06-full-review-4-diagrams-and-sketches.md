# Full review 4: Diagrams and Sketches UI (v0.45.0, `master`)

Reviewed 2026-12-06, read-only. I read `CLAUDE.md` and `docs/security/threat-model.md`, then every file in the area: `src/ui/diagrams/*`, `src/ui/sketches/*` and `src/ui/sketches/react/*`, `FileList.svelte`, `folder-actions.ts`, `MenuBar.svelte`, `autosave-file.ts`, `debounce.ts`, `state.ts`, `navigation-guard.ts`, the modals they open, `src/services/tldraw-css.ts`, the relevant parts of `ProjectStore.ts`, `kroki.ts`, `diagram-check.ts`, and the diagram and sketch styles in `styles.css`. I ran `npm run typecheck` (clean) and `npx vitest run tests/ui/diagrams tests/ui/sketches tests/ui/components` (35 files, 405 tests, all pass). Two suspicions were checked with throwaway Node scripts against the repo's real `@codemirror/state` and `@codemirror/commands` (kept in the session scratchpad, nothing written to the repo). Nothing was run in Obsidian, so layout, focus and tldraw runtime points are from reading only, and the findings say so where that matters.

Overall: the autosave engine (`AutosaveFile`) is careful and its move, rename, delete and conflict paths hold up under a close read. The weak spots are at the CodeMirror and tldraw boundaries, where tests use jsdom or a mocked tldraw. Two **Must fix** items are silent data corruption or loss in the diagram source editor, both reproduced against the real CodeMirror packages. Findings 3 to 8 are **Should fix**.

No CLAUDE.md rule is broken by anything reviewed. None of the findings touches a threat-model row, so no model update is needed beyond the "Threat model: no impact" line.

## Must fix

### 1. Opening a CRLF diagram doubles every line break in the editor, and the first edit saves that
- **Where:** `src/ui/diagrams/source-editor.ts:71` (`changesTo`) and `:126` (`setText`), called at mount by the `$effect` in `src/ui/diagrams/SourceEditor.svelte`.
- **What:** CodeMirror splits any string it is given on `\r\n`, `\r` or `\n`. The editor is created from the raw file text (CRLF), so its document holds `\n` lines. The `$effect` then calls `setText(text)` with the same raw CRLF text. `setText` compares `text === doc.toString()`, which is false for CRLF text, and goes to `changesTo`. The line counts match, so it takes the per-line path and inserts a bare `"\r"` at the end of each line. CodeMirror reads that `"\r"` as a line break. The change carries the `external` annotation, so nothing is reported and `model.source` keeps the CRLF original, while the editor shows doubled lines.
- **How it shows:** a Windows user (or one using git `autocrlf`, or a tool that wrote CRLF) has `diagrams/flow.mmd` containing `graph TD\r\n  A-->B\r\n`. Open it: the editor shows `graph TD`, a blank line, `  A-->B`, a blank line. The preview is fine because it renders the stored CRLF text. Type one character anywhere: `onchange` hands `doc.toString()`, which now has a blank line between every line, and autosave writes it. Every line of the file is now separated by an empty line. The same happens on every "reload from disk" (`apply` -> `source.set` -> `setText`) of a CRLF file. Verified: `EditorState.create({doc:"graph TD\r\n  A-->B\r\n"})` then applying `changesTo` gives `"graph TD\n\n  A-->B\n\n"`. LF files are not affected, and the existing property check of `changesTo` on LF text found no failures in 20,000 random cases.
- **Fix:** normalise line endings at the editor boundary: in `setText` (and `createSourceEditor`'s `options.text`) do `const next = text.replace(/\r\n?/g, "\n")` and use `next` for both the equality check and `changesTo`. Decide separately whether the file keeps its CRLF on save (today it is silently rewritten with LF on the first edit, because `draft()` is LF and `loaded` is CRLF); the simplest consistent choice is to normalise in `DiagramEditorModel` (`source`, `initial` and `read` all pass through one `normalizeEol`) so `loaded` and `draft` agree. Tests to add: in `tests/ui/diagrams/source-editor.test.ts`, a CRLF `setText` leaves the document equal to the LF text and reports no edit; in `DiagramEditor.test.ts`, open a CRLF file and assert the CodeMirror line count equals the file's line count, then type and assert the saved text has no blank lines added.

### 2. Ctrl+Z after a reload from disk undoes the reload and overwrites the newer file
- **Where:** `src/ui/diagrams/source-editor.ts:110` (`history()`) and `:126` (`setText` dispatches with only `annotations: external.of(true)`); consumer `src/ui/diagrams/SourceEditor.svelte`; engine `AutosaveFile.sync` / `setFromDisk` in `src/ui/components/autosave-file.ts`.
- **What:** the `external` annotation only stops the change being reported as an edit. It does not keep it out of CodeMirror's undo history, so a reload from disk becomes one undo step. The undo transaction itself has no `external` annotation, so it is reported as a user edit, and autosave writes it.
- **How it shows:** the user types in a diagram; autosave saves T1. A sync client, a second device or another tool changes the file to B. The editor is clean, so `sync()` reloads B silently into the editor. The user presses Ctrl+Z, meaning "undo my last typing". The undo reverts the reload, the editor goes back to T1, `onchange` fires, and 600 ms later `save()` finds `disk === loaded` (both B) and writes T1 over B. No conflict banner, no notice. The same happens with **Reload (discard my edits)** followed by Ctrl+Z, which brings back the edits the user chose to discard and saves them. Verified with the real packages: after an annotated external change, `undo()` returns the previous text and the undo transaction carries no `external` annotation. The sketch editor already handles this (`applySnapshot` calls `editor.clearHistory()`, with a comment saying why); the diagram editor does not.
- **Fix:** make a disk reload not undoable. Give `setText` a mode: for reloads dispatch with `Transaction.addToHistory.of(false)` (and keep `external`); for Format keep it undoable (Format calls `model.edit`, which then goes through the same `setText`, so pass the mode from the caller or have `SourceEditor` distinguish "reload" from "format"). Alternative: on reload replace the whole state (`view.setState(EditorState.create(...))`) so history starts empty. Tests to add: `source-editor.test.ts`: `setText(...)` then `undo(view)` leaves the new text in place, and `onchange` is never called; `DiagramEditor.test.ts`: reload from disk, press undo, advance the autosave timer, assert `saveDiagramSource` was not called.

## Should fix

### 3. A failing sketch export is an unhandled rejection with no message
- **Where:** `src/ui/sketches/SketchEditor.svelte:42` (`exportAs`, the `island.exportSvg()` / `island.exportPng()` call), driven by `src/ui/modals/ExportFormatModal.ts:37`.
- **What:** `exportAs` awaits tldraw's `getSvgString` and `toImage` with no `try/catch`, unlike the diagram editor's `exportAs`, which wraps `diagramExport` and shows a Notice. `ExportFormatModal`'s click handler awaits `onsubmit` with no catch either. Anything tldraw throws (a font or asset failure, a canvas it cannot allocate for a very large drawing at scale 2 times pixel ratio, an editor disposed after the license gate or unmount) becomes an unhandled promise rejection.
- **How it shows:** the user picks **Export** -> PNG on a large sketch; tldraw throws. The dialog stays open, nothing is written, and no Notice is shown. The only trace is a console error.
- **Fix:** wrap the two export calls in `try/catch` and `new Notice(errorText(error))`, returning false, as `DiagramEditor.exportAs` does. Test: in `SketchEditor.test.ts`, make `exportPng` reject and assert a Notice and a false result (and that the dialog stays open).

### 4. Create, Export and Save-as-stencil dialogs have no double-submit guard, and Enter now submits them
- **Where:** `src/ui/sketches/NewSketchModal.ts:28` (Create button), `src/ui/modals/ExportFormatModal.ts:33`, `src/ui/sketches/StencilGroupModal.ts:56`. Compare `NewDiagramModal.ts`, `RenameItemModal.ts`, `NewFolderModal.ts`, `RenameFolderModal.ts` and `NewNoteModal.ts`, which all have a `submitting` flag (the one in `NewDiagramModal` carries the comment "a second click ... would create a suffixed duplicate").
- **What:** since 0.45.0 `FormModal` clicks the main button on Enter (`FormModal.ts:23-29`), which only ignores held-down repeats. A double-click, or Enter pressed twice quickly, calls `onsubmit` twice while the first write is in flight.
- **How it shows:** in **New sketch**, type a name and press Enter twice: `createSketch` runs twice, and because the first file is not yet visible the second gets the suffixed name, so the user ends up with `context.tldr` and `context-2.tldr`, and the module is routed twice. In **Save as stencil**, a double click adds the stencil twice. In Export, a double click renders twice and, when the file already exists, stacks two "Replace the existing export?" prompts.
- **Fix:** copy the `submitting` pattern from `NewDiagramModal` into these three (ideally move it into `FormModal` as a helper so a new dialog cannot forget it). Tests: for each, click the button twice before the promise resolves and assert one call, as `NewDiagramModal.test.ts` already does.

### 5. Every canvas change serialises the whole sketch, on the UI thread, every frame
- **Where:** `src/ui/sketches/react/SketchCanvas.tsx:147` (`props.onChange(getSnapshot(editor.store))`) and `src/ui/sketches/sketch-editor.ts:85` (`this.pending = serializeSketch(snapshot)`, which is `JSON.stringify(snapshot, null, 2)` in `src/domain/sketches.ts:53`).
- **What:** the 700 ms debounce only delays the write. The snapshot is built and pretty-printed in `changed()`, on every store event, so while a shape is dragged or resized it runs once per frame. `draft()` and `loaded` are then compared as full strings in `sync()` and `save()`.
- **How it shows:** measured with a stand-in snapshot (Node 20): about 3 ms per stringify for 2,000 simple shapes, about 13 ms with one 5 MB pasted image, about 27 ms with 10,000 shapes plus the image, before `getSnapshot` and the string comparisons. At 60 frames a second that is most or all of a frame, so dragging in a sketch with a pasted screenshot stutters. Small sketches are unaffected.
- **Fix:** keep the latest snapshot object (or a `() => getSnapshot(editor.store)` getter) in `changed()` and serialise only inside the debounced save and when `draft()` is called from `sync()`. A `dirty` flag can stand in for `pending !== null` between those points. Test: a fake `onChange` firing 100 times in one tick calls `serializeSketch` at most once after the delay.

### 6. A reload from disk that arrives before tldraw has mounted is dropped, and the next save overwrites the new file
- **Where:** `src/ui/sketches/react/mountSketch.tsx:142-143` (`update` returns when `editor` is null), reached from `SketchEditor.svelte:30` (`onreload: (snapshot) => island?.update({ snapshot })`).
- **What:** `SketchHost` calls `onready(island)` straight after `mountSketch`, but the tldraw editor only exists once its `onMount` runs, a short time later. If `AutosaveFile.sync()` decides to reload in that gap, `setFromDisk` records the new text as `loaded` and the canvas update is silently skipped. The canvas keeps the old snapshot.
- **How it shows:** the file is changed on disk (Obsidian Sync, git, another tool) in the moment between `readSketch` and tldraw mounting, and a vault event reaches the editor. The canvas shows the old drawing, `loaded` is the new text, `draft()` equals `loaded`, so there is no conflict banner. The first stroke makes `pending` differ from `loaded` and the save overwrites the new file with old drawing plus stroke. Low likelihood (a window of roughly tens of milliseconds), but silent loss when it hits and a cheap fix.
- **Fix:** in `update`, when `editor` is null and a snapshot is given, remember it and apply it from `onReady` (or `await whenReady()` first). Test: in `mount-sketch.test.ts`, call `update({snapshot})` before the editor mounts and assert it is applied once the editor mounts.

### 7. Popped-out windows get no tldraw styles, and the menu bar arrow keys stop working
- **Where:** `src/services/tldraw-css.ts:5` (`acquireTldrawCss(css, doc = document)`, called without a document from `mountSketch.tsx:98`), `src/ui/components/MenuBar.svelte:41` (`document.activeElement`), `src/ui/diagrams/DiagramPreview.svelte` and `DiagramsModule.svelte` (`window.addEventListener("focus", ...)`).
- **What:** Obsidian lets any tab be moved to its own window, which has its own `document` and `window`. The tldraw `<style>` is appended to the main window's `<head>` only; `document.activeElement` is the main window's, and the focus listeners are on the main window. The code never refers to `el.ownerDocument`, `activeWindow` or `activeDocument` (searched `src/`: no matches).
- **How it shows (from reading; not run in a popout):** move a project tab to a new window and open a sketch: tldraw renders without its stylesheet. In a popout diagram editor, ArrowLeft/ArrowRight on the menu bar do nothing because `at < 0`, and turning Kroki on in settings is not noticed on refocus.
- **Fix:** pass `el.ownerDocument` to `acquireTldrawCss`/`releaseTldrawCss` (count holders per document), use `bar.ownerDocument.activeElement` in `MenuBar`, and listen on `el.ownerDocument.defaultView`. If popouts are out of scope, say so in `docs/` and set the view to not allow them; either way add a manual check to `docs/testing/`. Test: `tldraw-css.test.ts` with a second `Document`.

### 8. Items can only be moved between folders by dragging
- **Where:** `src/ui/components/FileList.svelte` (`dragStart`, `drop`, `itemMenu`; the item menu has only Rename and Delete).
- **What:** the new explorer lists move a diagram or sketch into a folder only by a mouse drag. A keyboard or switch user can open the item menu (context-menu key) but there is no **Move to...** entry, so they cannot reorganise. WCAG 2.2 criterion 2.5.7 (Dragging Movements) asks for a non-drag alternative.
- **Fix:** add a **Move to folder...** item that opens a dialog with the existing folder dropdown (`addFolderField` already does this) and calls `onmove(fileName, folder)`. Test: `FileList.test.ts` right-click shows the entry and choosing a folder calls `onmove`.

## Nits

### 9. The Kroki preview blanks, flashes and loses its zoom on every render
- **Where:** `src/ui/diagrams/DiagramPreview.svelte:48` and `:57` (`imageUrl = null`).
- **What:** each debounced render clears the image before the request starts. A 20 s timeout is allowed, so on a slow Kroki the diagram disappears for the whole round trip after every pause in typing, and a transient 400 for half-typed source blanks it and shows only the red callout. This is deliberate (tests "drops the previous image when a later render fails" and "starts each new Kroki render fitted"), but it makes live editing of PlantUML and similar jumpy.
- **Fix:** keep the last good image (dimmed, with the "Rendering..." hint) until a new result or error arrives, and reset zoom with `{#key imageUrl}` around `ZoomableImage`. Update the two tests above to say so.

### 10. A failed Mermaid preview leaks its `Component`
- **Where:** `src/ui/diagrams/DiagramPreview.svelte:61-77`.
- **What:** `owner` is created and loaded inside `try`; if `renderMermaidPreview` throws, the `catch` only sets `error` and the owner is never unloaded, so whatever `MarkdownRenderer` registered on it stays alive.
- **Fix:** hold `owner` outside the `try` and `owner.unload()` in the `catch`. Test: make `renderMermaidPreview` reject and assert `unload` was called.

### 11. The "Rendering..." hint shifts the Mermaid diagram on each render
- **Where:** `src/ui/diagrams/DiagramPreview.svelte` template (`{#if rendering}<span class="ac-hint">` above `.ac-mermaid`) with `styles.css:326` (`.ac-mermaid` is `flex: 1`).
- **What:** the hint takes a line out of the box that `.ac-mermaid` fills, so the `ResizeObserver` refits the SVG twice per render and the diagram visibly shrinks and grows by one line.
- **Fix:** overlay the hint (position it absolutely in the preview corner) instead of putting it in the flow.

### 12. Menu bar ARIA and keyboard are partial
- **Where:** `src/ui/components/MenuBar.svelte:48-62`, `styles.css:298`.
- **What:** `role="menubar"` is used with menu items that are all Tab stops (no roving tabindex); ArrowDown does not open a menu; a `role="status"` span sits inside the menubar, which is not a valid child; and `tabindex="-1"` on the bar has no purpose. Clicking the button of an open menu probably closes it on mousedown and reopens it on click, which I could not check outside Obsidian.
- **Fix:** roving tabindex with ArrowDown/Enter/Space opening the menu; move the status span outside the menubar element; if the click-to-close issue shows in a manual check, ignore the click when `openId === spec.id` was cleared in the last 100 ms.

### 13. The divider in the "below" layout is out of tab order, and its focus ring is one colour change
- **Where:** `src/ui/diagrams/DiagramEditor.svelte` markup (DOM order source, divider, preview) with `styles.css:312-322` (`grid-row` places the source last), and `styles.css:320` (`.ac-diagram-divider:focus-visible { outline: none }`).
- **What:** with "Editor below diagram", Tab goes source, divider, preview but the screen shows preview, divider, source. The only focus indicator is the 2 px line turning accent coloured.
- **Fix:** order the DOM to match each layout (or use `order` plus matching `tabindex` handling), and give the divider a visible outline or a thicker focus state.

### 14. A rename or move done outside the plugin is handled as a deletion, dropping the last edits
- **Where:** `src/ui/components/autosave-file.ts` `sync()`, branch `disk === null` (`autosave.cancel()`, then a "no longer exists" notice).
- **What:** if the open file is renamed in Obsidian's file explorer, `readDiagram(fileName)` fails, so the editor closes with "That diagram no longer exists" and cancels a pending save. Edits typed in the last 600 ms are lost, and the message is misleading.
- **Fix:** low priority. Flush before checking if the file still exists, or word the notice as "was moved, renamed or deleted". Test: `autosave-file.test.ts` with a pending save and a missing file.

### 15. Layer rename: Escape may still commit the typed name
- **Where:** `src/ui/sketches/react/Layers.tsx:225-228`.
- **What:** `onBlur` calls `onRename(draft)`, and Escape calls `onCancelEdit()`, which unmounts the focused input. If Chromium fires `blur` for a removed focused element, the rename is committed after Escape. jsdom does not fire it, so the existing test ("cancels with Escape") cannot show this. Unverified in Obsidian.
- **Fix:** a `cancelled` ref set by Escape and checked in `onBlur`. Check manually.

### 16. `acquireTldrawCss` runs before `createRoot`
- **Where:** `src/ui/sketches/react/mountSketch.tsx:98-100`.
- **What:** if `createRoot` throws, the holder count is never released and the style tag stays until plugin unload.
- **Fix:** acquire after `createRoot`, or release in a `catch`.

### 17. Saving settings after a divider click, and unhandled `saveSettings`
- **Where:** `src/ui/diagrams/DiagramEditor.svelte` `endDrag` and `setLayout`.
- **What:** `endDrag` calls `rememberSplit()` even when the divider did not move (a plain click or the first half of a double-click), and every `void host.plugin.saveSettings()` is an unhandled rejection on failure.
- **Fix:** compare before saving; add a `.catch(new Notice)`.

## Test gaps where jsdom hides browser behaviour
- No test has a CRLF source, an undo after a reload, or a real CodeMirror view driving a reload (findings 1 and 2). Both can be tested in jsdom with the real CodeMirror packages.
- tldraw is mocked in every sketch test (`vi.mock("tldraw", ...)`), so the real `registerOperationCompleteHandler` restack, `getShapeVisibility`, `loadSnapshot` failure rollback, `toImage` limits and the blur-on-unmount case (finding 15) are untested. One Electron or browser-mode smoke test that opens a `.tldr` with layers and a pasted image would cover most of it, and the manual checks in `docs/testing/` should list the points marked "from reading" above.
- No layout test is possible in jsdom (the `ResizeObserver` paths are guarded with `typeof ResizeObserver`). The grid and flex rules were checked by reading only. Add a manual check for both orientations with a long error callout, a narrow window, and a 3000-line source.
- Drag and drop is tested with synthetic `DragEvent`s only; nothing covers a drag whose source row is removed mid-drag (the list re-sorts by modified time after each autosave, and rows are keyed by index plus name). I could not find a realistic sequence that triggers it, so it is not a finding.

## Reviewed and found sound
- `AutosaveFile`: one save at a time (`saving`, `saveAgain`), a disk read before each write, `resyncAfterSave`, stale `sync()` results discarded by ticket, `stop()` flushing the last save, and `closed`/`stopped` stopping closes and notices after unmount. I could not construct a sequence that gives a false conflict after the editor's own save, or a write after delete (`deleting` and `closed` are checked after the disk read, and `ProjectStore.serialize` orders a queued delete after an in-flight write; `saveDiagramSource` and `saveSketch` also throw for a missing file, so they cannot recreate it).
- `moveToFolder`, `openRenameFolder`, `releaseOpenItem`, `deleteItem`, `deleteFolder`: the open editor is taken off screen, `tick()` lets `onDestroy` start the last save, `project.settled()` waits for it (including the `saveAgain` restart, since the restart is tracked before the first promise resolves), and a failed operation remounts from disk.
- Navigation guard: registered only for unresolved conflicts or an unconfirmed unreadable-sketch write; `closed` stops the guard blocking after a delete.
- Mermaid and Kroki preview races: `ticket` makes the newest render win, the Mermaid scratch element is only swapped in for the current ticket, the superseded `Component` is unloaded, timers, listeners and observers are all released in `onDestroy` or effect teardown, and `fitMermaid` cannot loop (the `MutationObserver` watches child lists only and the box size does not depend on the SVG size).
- Divider: pointer capture, `pointercancel`, clamped shares, keyboard Home/End/arrows with the right direction per layout, settings validated by `clampShare` on load, and the fr sum rounding leaves under a pixel unused.
- `ZoomableImage`: wheel is not forced passive, so `preventDefault` works; the `ResizeObserver` only resets zoom and cannot loop; zoom math is DOM-free and tested.
- Sketch island lifecycle: the React root, license-gate interval, `css-change` listener and Svelte stencil panel are all torn down; `mounted` makes `teardown` idempotent, so `unmountAllSketches` plus a late `island.unmount()` do not double-release the CSS holder; the hidden export is queued, bounded by a timeout, removes its host in `finally`, and does not touch the global colour preference.
- tldraw user preferences: only `colorScheme`, only for visible editors, and the `NO_USERS` store keeps opening a sketch from rewriting the file.
- Sanitising of loaded and pasted records, inline-only assets and no-embed shape utils, as the threat model describes (C-15).
- Layer data handling: `readLayers` drops malformed entries and repeated ids, names are rendered as text, and the restack uses `history: "ignore"` guarded against re-entry.
- Kroki off or failing: preview shows the settings prompt or the error, Validate reports "unchecked" rather than failing, Format works without Kroki, and a stale Validate/Format result is dropped if the source changed.
- `FileList` drag and drop: only drags that the list started are accepted, the innermost folder claims the drop, drops into the same folder are refused, and Svelte's delegated events honour `stopPropagation` for nested menus.
- Styles: `minmax(0, ...)` tracks, `min-height: 0` and `min-width: 0` are present along the flex and grid chains for both orientations; the explorer zebra rule counts sibling buttons, as its test asserts.
