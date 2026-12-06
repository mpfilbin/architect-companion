# Full review 5: module screens (v0.45.0)

## Summary

Read: `CLAUDE.md`, `docs/security/threat-model.md` (sections 1 to 2.4), the shared `src/ui/components/{item-editor,autosave-file,debounce,required,folder-actions,FileList,ListField,LinksField,AdrLinksField,ToggleListField,ChoiceField,DateField,FieldLabel,help,AdmCycle}`, `src/ui/state.ts`, `ProjectShell.svelte`, every file under `src/ui/{adm,architecture,decisions,governance,notes,overview,principles,quality,report,requirements,risks,roadmap,vision}`, the note, folder and `updateDoc` parts of `src/storage/ProjectStore.ts`, the related `src/domain` files (`notes`, `folders`, `reviews`, `change-requests`, `risk-rules`, `roadmap`, `health`, `adm-view`, `quality`, `requirements`), and the test lists under `tests/ui` and `tests/storage/ProjectStore.notes.test.ts`.

Ran: `npm run typecheck` (clean) and `npx vitest run tests/ui` (77 files, 824 tests, all pass). No source, test or config file was changed. Findings were checked by reading the code and tracing a user sequence; none were reproduced by an added test (read-only brief), so each "Fix" names the test that would prove it.

Overall: the editors are consistent and carefully built (one `ItemEditor` drives nine screens, the guard, conflict and double-save cases are tested, required rules match the store for every item type). The new 0.45.0 notes folder, rename, move and delete code is sound in its normal paths: report entries follow renames and moves, deleting a folder cleans the report, the open note is released before its file moves, and the confirm for folder deletes counts what it will really delete. The real problems are at the edges: what the screens do when a data file is unreadable, a few unguarded modals, one destructive action with no confirm, a count that disagrees with the Overview, and keyboard access to row lists and the new notes actions. Count: 1 must fix, 8 should fix, 13 nits.

---

## Must fix

### 1. An unreadable data file makes every screen look empty, and closes open editors, dropping unsaved edits

**Where:** `src/ui/components/item-editor.ts:70-84` (the `gone` branch), `src/storage/ProjectStore.ts:1066-1085` (`readJson`), `src/ui/overview/Overview.svelte:49-55` (the only place `problems` are shown), `src/ui/ProjectShell.svelte` (no banner), and the same `find` returning `undefined` in `PrincipleEditor`, `RequirementEditor`, `RiskEditor`, `WorkPackageEditor`, `ReviewEditor`, `ChangeEditor`, `StakeholderEditor`, `QualityEditor`.

**What:** When a JSON document fails to parse (or `shapeProblem` rejects it), `readJson` records a problem and returns `normalize(null)`, an empty document. `ProjectState.reload` publishes that as the project view. Two things follow.

1. `ItemEditor` reads "item missing from the view" as "item deleted" (`syncFromDisk` returns `gone` whether or not the draft is dirty). It shows "That X no longer exists" and calls `close()`, which routes back to the list and unmounts the editor.
2. Every module list shows its normal empty state ("No risks yet", "Nothing planned yet", "No principles yet" with a prominent Add button). Only the Overview renders `view.problems`, so a user who reopens on a module (the workspace restores the last module) is never told the file is unreadable.

**How it shows:** Open a risk, edit its mitigation (unsaved). A sync client or `git pull` writes a half-merged `risks/risks.json` (conflict markers). The vault watcher reloads; `risks.items` is empty; the editor shows "That risk no longer exists" and closes. The typed mitigation is gone, although the file on disk was only unreadable. Back on the Risks screen: "No architecture risks yet". Add, fill in a risk, Save: the store refuses with "risks/risks.json could not be read; fix or remove it before saving" and the user has no earlier hint that the register was not really empty.

**Fix:**
- Show `$current.problems` as a banner at the top of `ProjectShell`'s `<main>` (or at least in each module header), worded "risks.json could not be read. Your data is untouched; fix the file to edit it."
- Give `ItemEditor` a way to tell "deleted" from "unreadable": pass the document's file (`PROJECT_FILES.risks`, etc.) in the options and treat `gone` as unreadable when `view.problems` has that file. In that case keep the draft, set a new `unreadable` store and show a banner in the editor ("This file could not be read; your edits are kept but cannot be saved until it is fixed"), and keep Save disabled. Only close for a real deletion.
- Tests: `item-editor.test.ts` "keeps a dirty draft when the document becomes unreadable" (seed a project, open an editor, type, replace the JSON with `{not json`, reload, expect no `onclose`, draft intact); a `ProjectShell.test.ts` case that a module screen shows the problem text.

---

## Should fix

### 2. Add transition can be submitted twice, creating two transitions

**Where:** `src/ui/roadmap/TransitionModal.ts:46-48`, with `ProjectStore.upsertTransition` (`ProjectStore.ts:1228-1236`) and `freeId` (`:202-206`).

**What:** `submit()` has no re-entry guard (`NewNoteModal`, `RenameItemModal`, `NewFolderModal` and `NewDiagramModal` all have one, and `NewNoteModal` has a test for it). The dialog stays open until the save and reload finish. Add mode calls `upsertTransition(transition, { isNew: true })`.

**How it shows:** Add transition, type "Orders split out", double-click Add (or press Enter, release, press again). The first save writes TR-001. The second runs with the same draft id TR-001; `isNew` makes `freeId` see it taken and renumber to TR-002. The roadmap now has two columns "Orders split out". (Add building block is safe only because its id is a fresh UUID, so a second save replaces instead of duplicating.)

**Fix:** Copy the `submitting` guard used in `NewNoteModal` into `TransitionModal.submit` (and, for tidiness, `BlockModal.submit` and `EditDetailsModal`). Test in `RoadmapModule.test.ts`: make `onsubmit` slow, click Add twice, expect one transition.

### 3. Export report: no re-entry guard and no sign that it is working

**Where:** `src/ui/report/ExportReportModal.ts:34-36`, `src/ui/report/export-report.ts:27-58`.

**What:** The Export button runs a PDF or note build that renders Mermaid, Kroki and tldraw output and can take seconds, with the dialog left open and the button live. A second click starts a second export. If a report already exists each export opens its own "Replace the existing report?" confirm; if not, two builds run (two hidden `BrowserWindow`s for PDF) and both write the same file.

**How it shows:** Export, PDF, click Export again because nothing seems to happen: two print windows, then two "Report saved to ..." notices, or two stacked Replace dialogs.

**Fix:** Add `submitting` to the modal as in `NewNoteModal`, disable the button and set its text to "Exporting..." while it runs. Test in `tests/ui/report/export-report.test.ts` or `modals.test.ts`: two clicks, one call to `onsubmit`.

### 4. "Remove" on a building block deletes it at once, with no confirmation

**Where:** `src/ui/architecture/BlocksTab.svelte:27-29` and `:94`; `ProjectStore.removeBlock` (`ProjectStore.ts:1393-1400`).

**What:** Every other destructive action in these screens asks first (decisions, requirements, risks, work packages, transitions, characteristics, notes). The block Remove button calls `removeBlock` directly. That also strips the block from every other block's `dependsOn`, and leaves work packages, reviews and change requests that name it pointing at "(missing block)".

**How it shows:** Architecture, Building blocks, click Remove next to the wrong row (it sits beside Edit). The block, its responsibility text, technology and dependency links are gone, the dependency lists of other blocks are rewritten, and the Roadmap shows "(missing block)". There is no undo.

**Fix:** Use `ConfirmModal` with a message that says how many other blocks depend on it and how many work packages cover it (`packagesCovering`). Test in `BlocksTab.test.ts` (which today only checks that clicking Remove removes, line 132-144): Remove opens a confirm, Cancel leaves the block, Confirm removes it.

### 5. Requirements "need qualification" counts rejected requirements; the Overview does not

**Where:** `src/ui/requirements/RequirementsModule.svelte:36,62,116-124`; `src/domain/health.ts:232-234`.

**What:** The Requirements header and the Qualify tab use `qualifyAll(items)`, which flags every requirement regardless of status. The Overview "Needs attention" item (`requirements-unqualified`) excludes `status === "rejected"`.

**How it shows:** Three requirements, one of them Rejected with no source. Overview: "2 requirements need work" (or none, if the other two are fine). Requirements header: "3 need qualification". The rejected one also keeps the Qualify tab from ever reaching "Nothing flagged", and the only way to clear the flag is to edit a requirement the user already rejected.

**Fix:** Filter rejected items in the module the same way (`qualifyAll(items.filter(i => i.status !== "rejected"))`), ideally by sharing one function with `health.ts`. Test in `RequirementsModule.test.ts`: a rejected requirement with no source is not counted and not listed.

### 6. Requirements and Risks registers cannot be opened from the keyboard

**Where:** `src/ui/requirements/RequirementsModule.svelte:79`, `src/ui/risks/RisksModule.svelte:91`.

**What:** The rows are `<tr onclick>` with no button, link or `tabindex` inside. The other tables (principles, stakeholders, work packages, governance, gaps) put a `button.ac-link` in the name cell, so keyboard users can reach and activate them. These two do not. In Requirements Register the only other routes are the Elicit tab's links and the Qualify tab's Edit button, which only reach some requirements; in Risks there is no other route.

**How it shows:** Tab through the Risks register: focus goes straight past the table. A keyboard-only user cannot open any risk or requirement.

**Fix:** Put `<button class="ac-link">{entry.statement}</button>` (and `{risk.name || "Untitled"}`) in the name cell, as `PrinciplesModule` does. Test: focus the button in a row, press Enter, expect `onroute` with that id.

### 7. New in 0.45.0: renaming, deleting and moving notes from the list is mouse-only

**Where:** `src/ui/components/FileList.svelte:102-107` (`itemMenu`, opened only by `oncontextmenu`), `:116-121,193-202` (drag to move); `src/ui/notes/NotePreview.svelte:115-124` (preview actions: Open, Open to the right, Reveal, Unlink or Delete only).

**What:** A project note can be renamed or deleted only through the right-click menu on its row, and moved only by dragging it onto a folder. Folders have a rename button but no delete or move control either. The preview offers Delete but no Rename or Move. A keyboard user can use the context-menu key (the code comments assume so), but there is no keyboard route to Move at all, and nothing visible says Rename exists. The same holds for diagrams and sketches, which share `FileList`.

**How it shows:** Tab to a note row and press Enter: it opens. Rename and Move are unreachable without a mouse; the "Move to top level" strip and the folder drop targets only exist during a drag.

**Fix:** Add "Move to..." to `itemMenu` (a submenu or a `FuzzySuggestModal` of folders, calling `onmove`), add Rename and Move buttons to `NotePreview`'s action row for project notes, and add a delete-folder entry to the folder header buttons. Test: `FileList.test.ts` menu offers Move when `onmove` is given; `NotePreview.test.ts` Rename opens the rename dialog.

### 8. A note whose file name has `#`, `^`, `[`, `]` or `|` cannot be linked or put in the report

**Where:** `src/storage/ProjectStore.ts:659-665` (`indexEntry`/`entryForPath` build `[[full/path]]`), `src/domain/notes.ts` (`WIKILINK`, `linkpathOf`), `ProjectStore.linkCandidates` (`:932-938`), `NotesModule.openLink`.

**What:** The index stores a wikilink to the note's full path. `linkpathOf` (like Obsidian) reads `#` as the start of a heading and `|` as an alias, so `[[Notes/C# guidelines]]` resolves as the file "Notes/C". `linkCandidates` offers every vault note, including those names, and `setInReport` does the same for project notes whose file already exists with such a name (the plugin's own `noteFileName` strips these characters, so only notes made elsewhere have them). No test covers it (`ProjectStore.notes.test.ts` has no such name).

**How it shows:** Link existing note, pick "Architecture/C# guidelines". The write succeeds, the route points at the note, but `listNotes` cannot resolve the entry, so the note shows in the list as "Missing" with a Remove button and the preview says "This note can no longer be found". For a project note with such a name, ticking Include in report makes the checkbox stay ticked (the preview sets `inReport = include` on `ok`) while the list badge never appears and the report prints "Missing note".

**Fix:** Either make the entry resolvable (for example, write the path with the offending characters percent-encoded as Obsidian does for link text, and decode in `linkpathOf`), or refuse early: `linkCandidates` drops such files and `linkNote`/`setInReport` throw "This note's name has characters a link cannot hold (# ^ [ ] |); rename it first". Tests in `ProjectStore.notes.test.ts`: link a note named `C# guidelines.md`; expect either that it resolves or that the refusal is thrown and nothing is written to the index.

### 9. "Record as decision" can be repeated and creates a new ADR every time

**Where:** `src/ui/quality/TradeoffCard.svelte:84-104`, `src/ui/architecture/StyleDetail.svelte:58-68`.

**What:** The buttons are only disabled while a record is in flight. After it finishes, the card still shows the button; a second click creates another "Trade-off: A and B" ADR (or another "Use ... architecture style" ADR) and, in the trade-off case, silently repoints the note's linked decision at the new one, leaving the first orphaned. The trade-off button also works with an empty Resolution, creating an ADR with a blank Decision section.

**How it shows:** Quality, Trade-offs: write a resolution, Record as decision (opens ADR-0004). Go back, click Record again: ADR-0005, same title; the card now links to ADR-0005.

**Fix:** When a linked decision exists (`linkedAdr`), replace the button with "Open decision" or ask "A decision is already linked. Record another?". Disable it while `text.trim() === ""`. Test in `TradeoffCard.test.ts`: with `adrFileName` set, Record does not create a second ADR without confirmation.

---

## Nits

### 10. Decision Save is enabled with a blank title; the other editors disable it
**Where:** `src/ui/decisions/DecisionEditor.svelte:173`. Every `ItemEditor` screen uses `disabled={!$dirty || $saving || !complete}`; here only `!dirty || saving`, so a new decision with no title can be saved and fails with a Notice (the test "refuses to save without a title" pins that). **Fix:** add `|| !draft.title.trim()` and update that test to assert the button is disabled.

### 11. Decision tags can make the guard ask about changes that are not changes
**Where:** `DecisionEditor.svelte:50-54`. `hasUnsavedChanges` also compares the raw tags text with `tagsText(base.tags)`. Re-typing "a, b" as "a,b" (or leaving a trailing comma) keeps `draft.tags` equal, so Save is disabled (`dirty` false) while leaving still asks "Discard unsaved changes?". **Fix:** compare `parseTags(tags)` with `base.tags`.

### 12. Decision conflict banner can go stale
**Where:** `DecisionEditor.svelte:92-104` (no `else conflict = null`) versus `item-editor.ts:82`. With a conflict open, if the disk text reverts to the editor's `loaded` version, the banner stays and "Reload" loads the older conflicting copy. It heals on the next reload. **Fix:** clear `conflict` on `unchanged`, as `ItemEditor` does.

### 13. Keystrokes typed while a save is in flight are overwritten
**Where:** `item-editor.ts:125-129` and `:151-155`, `DecisionEditor.svelte:111-116`. `save()` clones the draft, awaits the write, then `setFromDisk(value)` replaces the draft with the saved value. Text typed in that window (fields stay editable; only Save is disabled) is lost. **Fix:** after the save, replace the draft only if it still equals the clone that was sent; otherwise just update `loaded`.

### 14. "Moved to the trash" is not always true
**Where:** `DecisionEditor.svelte:142`, `NotePreview.svelte:87` say "will be moved to the trash"; both delete with `fileManager.trashFile`, which follows the user's Obsidian "Deleted files" setting (system trash, `.trash`, or permanent delete). `folder-actions.ts:172,201` use the neutral "removed from the project folder", so the same note says two different things depending on whether it is deleted from the list or the preview. **Fix:** use the neutral wording everywhere.

### 15. The note preview's "Include in report" is captured at mount
**Where:** `NotePreview.svelte:16`. `inReport` is seeded once; the list badge follows `notes`. If `_index.md` changes underneath (edited by hand, synced), the badge and the checkbox disagree until the note is reopened. **Fix:** derive the checkbox from `note.inReport` plus a pending-save override.

### 16. Saving a requirement silently changes Status
**Where:** `RequirementEditor.svelte:75` with `domain/requirements.ts:47-49`. A "captured" requirement with no quality issues is saved as "qualified"; a user who deliberately sets Captured sees the dropdown flip after Save, with no explanation. **Fix:** say so in the Status hint, or promote only when the status was not changed in this edit.

### 17. Help icons inside labels lengthen every field's accessible name
**Where:** `FieldLabel.svelte` is rendered inside `<label class="ac-field">`; `addHelpIcon` gives the icon `role="img"` and `aria-label` equal to the whole help sentence, which becomes part of the label's text alternative, so an input is announced as "Title, <help text>". **Fix:** `aria-describedby` for the help (or place the icon outside the `<label>`) and keep the label text short.

### 18. Requirement links drop extra characteristics
**Where:** `RequirementEditor.svelte:89-92`. The data field is an array (`linkedCharacteristics`) but the select writes `[value]`, replacing anything else in the file when the user touches it. Only a hand-edited or imported file can hold more than one. **Fix:** keep unmanaged ids when changing the first, or show all of them.

### 19. Compare tab shows four driver columns but scores on all drivers
**Where:** `CompareTab.svelte:11-14`. With five or more driving or high-priority characteristics, the Fit column reflects all of them while only four columns are shown, so the numbers cannot be checked against what is on screen. **Fix:** note "Fit uses all N drivers; the first four are shown".

### 20. Which kinds Add block offers depends on the style last browsed
**Where:** `ArchitectureModule.svelte:59,61` pass `selected.blockKinds`, where `selected` is the style highlighted on the Styles tab (session state), not the primary style. Browsing "Microservices" to read it changes the kinds offered later for a layered project. **Fix:** use the primary style's kinds, with the browsed style only as a fallback when none is chosen.

### 21. `NotesModule` applies list results in whatever order they arrive
**Where:** `NotesModule.svelte:37-43`. Each reload starts a `listNotes()` with no stale-result check and no `catch`; two overlapping calls (a write's reload and the watcher's reload) could apply the older result last. **Fix:** a ticket counter as in `AutosaveFile.sync`, and `.catch` to keep the last list.

### 22. Smaller items
- `RisksModule.svelte:19,38`: the `initialFilter` prop is never passed (dead parameter).
- `StakeholdersTab.svelte:30-44`: a filter that matches nobody (after the last stakeholder in a cell is deleted) shows an empty table with no "none match" line.
- `AdmModule.svelte:20-52`: `aria-live="polite"` on the whole phase panel re-announces the full text on every selection; announce only the heading.

---

## Reviewed and found sound

- **ItemEditor and syncFromDisk** (`item-editor.ts`): clean reload when the draft is clean, conflict banner when dirty, `keepEditing` rebases `loaded`, `save` is single-flight, `remove` only closes on success, `close` is idempotent, `leave` still lets the guard ask, `stop` unregisters the guard. New items renumber a taken id (`freeId`) and the editor adopts the stored id.
- **AutosaveFile**: saves are serialized, each save re-reads the disk first, a save requested during a save runs after it, a sync that overlaps a save is retried, `stop()` flushes the last edit and `draft()` reads a store (not the destroyed editor), a conflict cancels the timer, and a dropped last edit says so in a notice.
- **Required rules versus the store**: name or statement requirements for principle, requirement, risk, work package, stakeholder, change request, review and block agree with `upsert*`; reviews and blocks are stricter in the UI where that is the stated domain rule (outcome when done, departure text, "what changes" unless retained), and the store never rejects what the UI allows.
- **Notes (0.45.0)**: `renameNote`, `moveNote`, `renameFolder` and `deleteFolder` read report entries before the file moves and repoint or drop them after; indexes are only written through `processFrontMatter`; name checks in `NewNoteModal` and the rename dialog use the same `noteFileName` as the store; `releaseOpenItem` lets the open note go (and its last save finish) before its file changes; `deleteFolder`'s confirm counts notes and other files separately and truthfully; linked notes get no rename, move or delete; the Missing group dedupes by link path; `moving` is cleared when the route catches up.
- **FileList**: keyed each blocks tolerate duplicate names, the open item's folders are revealed without reopening one the user closed, and drags from outside the list are ignored.
- **Keyed lists and ids**: index-prefixed keys are used wherever duplicate ids could come from disk; stable ids elsewhere (`doc.items` in Quality is re-keyed on reorder, which is harmless).
- **Counts that agree with the domain**: Risks header, unacceptable callout, heat map (open risks only, and the register filter excludes closed ones the same way), Governance "done of total" and "open of total", Roadmap coverage text, ADM rows, Overview tiles and health ids (unique).
- **Autosaving cards** (`TradeoffCard`, `StyleDetail` integration pattern): the "adopt external text only when nothing is pending or writing" rule holds; both flush on unmount.
- **Vision tab**: one document, view and edit modes, Save acts as "done" when nothing changed, approver required only while approved and dirty, approval date filled in on approval.
- **Quality ranking**: drag and Alt+Up/Down share one `move` path with a single-flight guard, focus returns to the handle, and the move is announced in a live region.
- **Modals**: Enter submits only the call-to-action button and not in text areas, selects or while composing; disabled buttons are respected; the characteristic search enables Add only for a whole catalog name.
- **Security notes**: all module screens render user text through Svelte text bindings; the only HTML sink in this area is the notes preview through `MarkdownRenderer.render` (C-17), whose render is detached, generation-checked and unloaded on unmount.
