# Full review 1: storage and data integrity

Branch `master`, v0.45.0. Read-only review; no source, test or config file was changed.

## Summary

I read all of `src/storage/*` (`ProjectStore.ts` in full, `StencilStore.ts`, `StoreRegistry.ts`, `discovery.ts`, `paths.ts`), `src/settings.ts`, `src/domain/{preserve,normalize,collections,folders,encoding,errors,slug,notes,adr}.ts`, the schema constants and project types in `src/domain/types.ts`, the consumers in `src/main.ts`, `src/ui/WorkspaceView.ts` and `src/ui/state.ts`, `tests/support/vault.ts`, the mock `normalizePath`/`parseYaml` in `tests/support/obsidian.ts`, and the test inventory under `tests/storage`. I also read `docs/security/threat-model.md` and the SCHEMA_VERSION rules (they are in `AGENTS.md` and the ADM spec, not in `CLAUDE.md`).

I ran `npm run typecheck` (clean) and the full suite through a scratch vitest config outside the repo (148 files, 1573 tests, all pass). I confirmed the suspicions below with throw-away probe tests kept outside the repo (scratchpad `review1/a.test.ts`, `review1/b.test.ts`, using the repo's own `FakeVault`). `git status` is clean.

Overall the item-level write path is well built: serialised queue, re-read inside `vault.process`, dropped-entry refusal, unknown-field preservation, newer-format gating, and path confinement are all sound and tested. The defects are at the edges of that path: places where a save is not tied to the project still existing, documents outside the shape guard, ADR Markdown round-tripping, id reuse after deletes, and the stencil store, which has none of the project store's safeguards for entries it cannot read. Several real-Obsidian behaviours (case-insensitive file systems, stale `cachedRead`) cannot be exercised by the fake vault; those items are marked as needing a manual check.

Counts: 3 Must fix, 8 Should fix, 11 Nits.

---

## Must fix

### 1. A save after the project folder is renamed or deleted recreates a ghost project at the old path

**Where:** `src/storage/ProjectStore.ts:1097-1099` (`updateDoc`, the `!existing` branch), `:1439-1449` (`writeText` creates parent folders), `:1007-1032` (`watch`), `src/ui/state.ts:27-35` (`reload`), `src/ui/ProjectShell.svelte:71-72`.

**What:** A `ProjectStore` holds a fixed `root`. `updateDoc`, `writeText` and `ensureFolder` treat "file not found" as "create it", and nothing checks that `architect.json` (the project marker) still exists. When the user renames, moves or deletes the project folder in Obsidian's file explorer while a workspace tab is open, the store's `root` is stale. `watch` fires, `ProjectState.reload()` fails with "Project folder not found", and the only effect is `error.set(...)`, which renders a one-line warning. The previous `current` view stays on screen and every editor stays usable.

**How it shows:** Open a project at `P`, rename the folder to `Q` in the file explorer. In the still-open tab, edit and save a requirement (or any item in a module whose file exists or not). `updateDoc` finds `P/requirements/requirements.json` missing, normalizes `null`, and `writeText` calls `ensureFolder("P/requirements")`, which recreates `P/` and `P/requirements/`. Result: a stray `P/requirements/requirements.json` containing only the one new item, the user's real data in `Q/` untouched, the edit lost to the user, `touchMeta` silently failing, and a folder at the old path that is not a project (no `architect.json`). Confirmed by probe: after deleting `P`, `upsertRequirement` resolved "ok" and the vault contained `P/requirements/requirements.json`. The same happens for `saveAdr` (`decisions/`) and `createDiagram`/`createSketch`/`createNote`.

**Fix:** Refuse to create anything unless the project marker exists. In `ProjectStore`, add a private `assertAlive()` that throws `NOT_A_PROJECT` when `this.file(PROJECT_FILES.meta)` is null, and call it at the top of `serialize` (so every mutating operation is covered) rather than per method. Also make `ProjectState.reload()` put the shell into a read-only state (or close the tab) when the error is `NOT_A_PROJECT`, instead of leaving the stale view editable. Tests to add in `tests/storage/ProjectStore.test.ts`: "refuses to write after the project folder is deleted" and "refuses to write after the project folder is renamed" (assert the promise rejects and `vault.getAbstractFileByPath(oldRoot)` is still null), covering `upsertRequirement`, `saveAdr`, `createDiagram`, `createNote`.

### 2. ADR round trip corrupts a decision whose section contains a line starting with `## ` inside a code fence

**Where:** `src/domain/adr.ts:84-102` (`splitSections`), `:159-174` (`serializeAdr`), called from `ProjectStore.doSaveAdr` (`ProjectStore.ts:356-389`).

**What:** `splitSections` starts a new section at every line beginning with `## `, with no awareness of fenced code blocks (or indented code, HTML comments, or blockquotes). Known sections are written back in a fixed order, and unknown ones after them, so the text after such a line is moved to the end of the file under a made-up heading, and the fence is left unclosed. C-3 promises "saving never drops note-editor content"; here nothing is dropped, but the document is restructured and broken.

**How it shows:** A decision written in Obsidian's note editor:

````
## Context

Setup:

```bash
## install deps
npm i
```

after fence

## Decision

Go.
````

Parse then serialize (what the first save of this decision does) gives Context = `Setup:\n\n```bash` (unclosed fence), then Decision, Consequences, Alternatives, Compliance, Notes, and finally an extra section `## install deps` holding `npm i\n```\n\nafter fence`. In a Markdown renderer the unclosed fence now swallows every following heading as code. Reproduced with `parseAdr`/`serializeAdr` in probe `a.test.ts`. A related, smaller loss: `body.trim()` (`adr.ts:89`, `:169`) removes the first line's indentation, so a section that starts with an indented code block turns into plain text.

**Fix:** Make `splitSections` track fence state (a line starting with three or more backticks or tildes toggles it, closing only with the same character and at least the same length) and ignore `## ` while inside a fence. Strip only trailing whitespace and leading blank lines (`replace(/^\n+|\s+$/g, "")`) rather than `trim()`. Tests in `tests/domain/adr.test.ts`: "keeps a `## ` line inside a fenced block in its section" (round trip is byte-stable for that input) and "keeps the indentation of a section that starts with an indented code block".

### 3. Documents outside `COLLECTIONS` are overwritten when valid JSON has the wrong shape

**Where:** `src/storage/ProjectStore.ts:170-180` (`COLLECTIONS` has no entry for `PROJECT_FILES.vision`), `:186-199` (`shapeProblem` returns null for files not listed), `:1258-1260` (`saveVision`), `:1092-1122` (`updateDoc`), `src/domain/normalize.ts:352-362` (`normalizeVision`, `asEntries`).

**What:** The dropped-entry guard (C-11) only covers files listed in `COLLECTIONS`. `vision/vision.json` is not listed, so `updateDoc` accepts any file that merely parses. `normalizeVision` turns a non-object root into defaults, and `keepUnknownFields` returns `next` when `onDisk` is not an object, so the on-disk content is discarded. Inside the document, list entries that are not strings (for example objects a newer version stored in `drivers`) are dropped by `asEntries`, with nothing to stop the save.

**How it shows:** `vision/vision.json` contains `["important","stuff"]` (a hand edit, a bad merge, a different tool). `loadAll` reports no problem (`problems []`), the Vision tab shows an empty form, and the first Save writes a fresh object over the file. Confirmed by probe. The same applies to a `vision.json` with `"drivers": [{"text":"..."}]`: the entries vanish on save. This is exactly the "refuses to overwrite what it could not read" behaviour that T-3/C-4 claim, just not applied to this document.

**Fix:** Extend `shapeProblem` so a document of any listed or unlisted structured file must have an object root, and add a `LIST_OF_STRINGS` check for vision (`drivers`, `goals`, `inScope`, `outOfScope`: each entry must be a string; a legacy string value stays accepted). The simplest form: `COLLECTIONS` gets a vision entry with a separate string-list rule, and the root-object test runs for every file in `PROJECT_FILES` except `meta`. Tests in `tests/storage/ProjectStore.items.test.ts` (alongside "files the normalizer would drop entries from"): "refuses to save vision over an array root", "refuses to save vision when a list holds non-string entries", for both `loadAll` (reported as a problem) and `saveVision` (rejects, file untouched).

---

## Should fix

### 4. Saving an open decision recreates it if the file was deleted meanwhile

**Where:** `src/storage/ProjectStore.ts:356-381` (`doSaveAdr`), `:1439-1449` (`writeText`).

**What:** For an existing decision (`input.fileName` set) the code never checks that the file still exists; `writeText` simply creates it. `deleteAdr`, a sync delete, or the user trashing the file all lead to a silent resurrection when an editor that still has the old `Adr` saves.

**How it shows:** Probe: `saveAdr` a new decision, `deleteAdr`, then `saveAdr({ ...saved, context: "edited" })`: the file `decisions/0001-use-postgres.md` exists again. `readAdr` correctly throws "That decision no longer exists" for the same input, so the intent is clear.

**Fix:** In `doSaveAdr`, when `input.fileName` is set, require `this.app.vault.getFileByPath(decisionPath(...))` and throw `GONE` otherwise. Test: "refuses to save a decision whose file was deleted" in `ProjectStore.test.ts`. (Fixing finding 1 with `assertAlive` does not cover this; the project is alive here.)

### 5. Deleting by id removes every entry with that id; replacing edits only the first

**Where:** `src/domain/collections.ts:1-9` (`replaceById`, `removeById`), used by all `delete*`/`upsert*` methods in `ProjectStore.ts` (e.g. `:1286-1292`, `:1350-1354`).

**What:** C-9 says the plugin tolerates duplicate ids. Two devices that each create `REQ-005` and then sync or merge produce exactly that. `removeById` filters out all matches, so deleting one of the two silently deletes both, and `replaceById` (`findIndex`) always edits the first, so the second can never be edited or saved by id.

**How it shows:** `requirements.json` with `{items:[{id:"REQ-001",statement:"one"},{id:"REQ-001",statement:"two"}]}`; `deleteRequirement("REQ-001")` leaves `{"items": []}` (confirmed by probe). Quality, risks, principles, stakeholders, reviews, change requests, work packages, transitions and blocks behave the same.

**Fix:** Either make `updateDoc` refuse (with the same "fix it before saving" message) when a collection holds a duplicate id, which fits the existing `shapeProblem` approach and gives the user a clear way out, or renumber duplicates on load. The first is smaller: extend `shapeProblem` with a duplicate-id check. Test: "refuses to save over a file with duplicate ids and reports it", per collection (table-driven like `files the normalizer would drop entries from`).

### 6. Ids are reused after the highest item is deleted, silently re-linking stale references

**Where:** `src/domain/adr.ts:176-179` (`nextAdrId`), `src/domain/requirements.ts:28-31`, `risks.ts:271`, `principles.ts:18`, `roadmap.ts:34-40`, `reviews.ts:31`, and the delete methods in `ProjectStore.ts` which do not clear references (`doDeleteAdr` `:391-397`, `deleteWorkPackage` `:1221-1225`, `deleteRequirement`).

**What:** New ids are "highest number + 1". After deleting the highest-numbered item, the next new item takes the same id. References to the deleted item (`adrIds` on requirements, risks and quality items; `dependsOn`, `workPackageIds`, `links` on others) are never scrubbed, and `brokenLinks` only reports links to ids that currently do not resolve. Once the id is reused, a broken link becomes a valid link to an unrelated item.

**How it shows:** Probe: decisions 0001 and 0002; a requirement with `adrIds: ["0002"]`; delete 0002; create a new decision "Three unrelated": it gets id 0002, and `requirements.json` still contains `"0002"`, so the requirement now claims it is satisfied by the unrelated decision. Work packages: delete WP-005 then create a new package: it is WP-005 again, and a surviving package's `dependsOn` still lists a deleted `WP-002`.

**Fix:** Do not reuse ids: persist a high-water mark per file (for example `"nextNumber"` in each collection document, kept by `keepUnknownFields`) or use the max over ids ever seen. Alternatively scrub references on delete, as `removeBlock` and `deleteTransition` already do, across the other documents. Tests: "does not give a new decision the id of a deleted one" and "does not reuse a deleted work package id".

### 7. Case-insensitive file systems: collision guards are case-sensitive and the scaffold write can overwrite

**Where:** `src/storage/ProjectStore.ts:237-249` (`create`: `getAbstractFileByPath(root)`), `:429`, `:602` (`taken` uses `this.file()`), `:562-571` (`renameItem`), `:574-583` (`moveItem`), `:1439-1449` (`writeText` overwrites when `getFileByPath` finds the exact path), `src/storage/StencilStore.ts:148`.

**What:** Obsidian's `getAbstractFileByPath`/`getFileByPath` are case-sensitive, but macOS and Windows file systems are not. Folder creation and renaming have case-insensitive checks (`:485-488`, `:507-510`), but project creation and file creation/rename do not. File names are always slugified to lower case, so a pre-existing `Payments` folder or `Foo.mmd` file is invisible to the check for `payments` / `foo.mmd`.

**How it shows (needs a manual check; I could not verify real Obsidian's behaviour):** In a vault with an existing folder `Projects/Payments`, create a new project named "Payments" under `Projects`. The slug is `payments`, so `getAbstractFileByPath("Projects/payments")` is null and the "already exists" guard passes. If Obsidian's `createFolder` and `create` do not throw on a case-different path (they hit the same directory on disk), the scaffold is written into the existing folder, and `writeText` for `architect.json` overwrites an existing `architect.json` if one is there. Similarly renaming diagram `Foo.mmd` to "foo" or creating "foo" next to `Foo.mmd` depends entirely on Obsidian's own guard. The fake vault is case-sensitive everywhere, so no test can see this.

**Fix:** Compare lower-cased paths against `vault.getAllLoadedFiles()` (or a lower-cased set of existing paths) in `create`, `diagramFileName`/`sketchFileName`/`noteFileName` `taken` callbacks, `renameItem` and `moveItem`, as the folder code already does. In `writeScaffold`, use create-only semantics for `architect.json` (never `process` over an existing file). Add a `caseInsensitive` option to `FakeVault` (case-fold keys in `getAbstractFileByPath`, `create`, `rename`) and run the creation and rename tests with it. Manually verify on macOS first, since the severity depends on Obsidian's own behaviour.

### 8. `StencilStore` rewrites a group file and permanently drops every item it could not read

**Where:** `src/storage/StencilStore.ts:140-164` (`mutate`), `:228-242` (`renameGroup`), `src/domain/stencils.ts:112-134` (`parseGroup`, `parseItem`), `:70-73` (`serializeGroup`).

**What:** `parseGroup` silently drops items that are invalid (name over 80 characters, bad size, bad `thumbnail`), duplicated by id, or of a `kind` this version does not know, and ignores unknown fields. Every mutation re-serializes the parsed result. The project store refuses to save over entries the normalizer would drop (C-11); the stencil store does not, and its own claim that "the store never writes an item that `parseGroup` would drop" only covers new items.

**How it shows:** Probe: a group file holds a good item, an item with a 100-character name, an item with `kind: "text"`, and a duplicate of the good item's id. `renameItem("G", "a", "Good renamed")` leaves a file with only `a:Good renamed`; the other three items are gone from disk with no warning. The file `version` check protects only a bumped version number, not a new `kind` or field in version 1 or 2.

**Fix:** In `mutate`, compare the parsed item count with the raw `items` array length (and the set of unknown top-level keys) and throw "That stencil file has entries this version cannot read; fix or remove it before saving", like `shapeProblem`. Preserve unknown group keys with `keepUnknownFields`. Tests in `tests/storage/StencilStore.test.ts`: "refuses to rewrite a group file that holds items it cannot read" and "keeps unknown group fields".

### 9. `touchMeta`/`writeMeta` overwrite `architect.json` fields from a possibly stale cached read, including `schemaVersion`

**Where:** `src/storage/ProjectStore.ts:1455-1462` (`touchMeta`), `:1420-1437` (`writeMeta`), `:265-277` (`readMeta` uses `cachedRead`), `:399-406` (`doUpdateMeta`), `:1414-1418` (`requireFormat`).

**What:** Every data write bumps `updated` by reading `architect.json` with `cachedRead`, building a whole `ProjectMeta` and writing it back; known fields (`name`, `description`, `created`, `schemaVersion`) from the cached read replace the on-disk values inside `process`, and only unknown fields come from disk. In real Obsidian `cachedRead` can return content older than the file if it was changed externally and the watcher has not caught up. The fake vault's `cachedRead` equals `read`, so tests cannot show this.

**How it shows:** A sync client brings in `architect.json` with `"schemaVersion": 2` (another device stamped a business block) while this device's cache still holds the version-1 text; the next save's `touchMeta` writes `schemaVersion: 1` back (the on-disk value 2 is not newer than `SCHEMA_VERSION`, so `isNewerFormat` does not stop it). The project is no longer stamped, and an older plugin version will edit it. The same stale read can revert an externally edited `name` or `description`.

**Fix:** Make `touchMeta` change only `updated` on the JSON read inside `vault.process`, and make `requireFormat` set `schemaVersion = Math.max(onDisk, version)` inside `process`. For `doUpdateMeta`, read the current value inside `process` too. Test (with a `FakeVault` whose `cachedRead` can be made stale): "touching architect.json keeps a schemaVersion and name changed on disk".

### 10. ADR `status` outside the four values is silently reset to `proposed` on save

**Where:** `src/domain/adr.ts:134-138` (`parseAdr`), `:160` (`serializeAdr`).

**What:** `status` is compared exactly and case-sensitively against `proposed|accepted|deprecated|superseded`. Anything else, such as `Accepted`, `rejected` (a MADR value), `accepted ` or `superseded by ADR-0005`, parses as `proposed` and is written back as `proposed`. The editor shows `proposed` and gives no hint that the file said otherwise.

**How it shows:** A decision imported from another ADR tool with `status: Accepted` shows as proposed; the first save changes the file's frontmatter from `Accepted` to `proposed`.

**Fix:** Normalise case and whitespace on read (`Accepted` becomes `accepted`); for an unrecognised value, keep the original in `extraFrontmatter` (for example under a `statusOriginal` key, or refuse to touch the field) and surface a problem through `problems()`. Tests in `tests/domain/adr.test.ts`: "reads `Accepted` as accepted" and "does not overwrite an unrecognised status without saying so".

### 11. Multi-step operations have no rollback and report failure after partial success

**Where:** `src/storage/ProjectStore.ts:356-389` (`doSaveAdr`: ADR write, then superseded-ADR write), `:499-521` (`renameFolder`), `:528-541` (`deleteFolder`), `:870-877` (`relocateNote`), `:879-893` (`deleteNote`).

**What:** Each does one change on disk, then a dependent change (supersede rewrite, `_index.md` update). If the second fails (target file gone, index became unparseable, `processFrontMatter` throws), the first stays, but the caller gets an error. `touchMeta` is made best-effort for exactly this reason, but the others are not.

**How it shows:** Saving a new decision that supersedes 0003 while 0003 has just been deleted: the new decision file is already written, `process` on the missing file throws, the editor still has no `fileName`, and a retry creates a second decision. Deleting a notes folder whose index became unreadable between the pre-read and the update: the folder is already in the trash, the user sees "could not be read; fix or remove it before saving", and stale `report` entries remain.

**Fix:** For `doSaveAdr`, resolve the superseded target first and write it only if still present (skipping it otherwise), or write the target first. For the index follow-ups, catch and log the failure after the file operation succeeded, and report "done, but the report list could not be updated" instead of an error. Test: "creates one decision when the superseded one vanished" and "folder delete reports success when only the index update fails".

---

## Nits

### 12. Windows-reserved and over-long names are accepted

**Where:** `src/domain/slug.ts:19-25`, `src/domain/diagrams.ts:68-76`, `src/domain/notes.ts:56-64`, `src/domain/folders.ts:66-74`.

`slugify("CON")` gives `con`, so a diagram titled "CON" becomes `con.mmd`, and a project named "nul" becomes a folder `nul`; both are reserved device names on Windows. `noteFileName("CON")` gives `CON.md`. `noteFileName` has no length cap (a 300-character title gives a 303-character file name, past the 255-byte limit) and does not strip control characters. `newFolderName` also accepts `CON`, `NUL`, `COM1` and a trailing space inside the name. These end as raw file system errors from `vault.create`, not data loss. Fix: reject or suffix the Windows reserved set, cap the stem at 100 characters, strip `\u0000-\u001f`. Tests in `tests/domain/slug.test.ts` and `notes.test.ts`.

### 13. A note titled `Something.excalidraw` is created but never listed

**Where:** `src/domain/notes.ts:56-64`, `src/storage/ProjectStore.ts:651-653` (`isNoteFile`), `:816-830` (`createNote`).

`noteFileName("Design.excalidraw")` gives `Design.excalidraw.md`, which `isNoteFile` excludes, so the new file never appears in the Notes list and cannot be renamed or deleted from the plugin. Also `Notes.md` gives `Notes.md.md`. Fix: strip a trailing `.md` and refuse a trailing `.excalidraw` in `noteFileName`.

### 14. `setInReport` accepts any vault path

**Where:** `src/storage/ProjectStore.ts:919-930`.

`setInReport(key, true)` only checks that the file exists; it does not require `noteFile(key)` (a project note or a linked note). A caller bug could put an arbitrary vault file into the report. No external input reaches it today. Fix: throw `NOTE_GONE` unless `this.noteFile(key)` is non-null. Test in `ProjectStore.notes.test.ts`.

### 15. `linkpathOf` cannot represent linked notes whose names contain `#`, `^`, `[`, `]` or `|`

**Where:** `src/domain/notes.ts:36-41` and `indexEntry` (`ProjectStore.ts:659-661`).

A linked note `Dev/C# notes.md` is stored as `[[Dev/C# notes]]`, which `linkpathOf` reads as path `Dev/C` with heading `notes`; it resolves to nothing and shows as "missing". Obsidian allows such file names. Fix: refuse to link such files with a clear message, or store them with a `[[path|alias]]` form that avoids the ambiguity. Test in `ProjectStore.notes.test.ts`.

### 16. `settings.ts` drops unknown keys of `data.json` on every save

**Where:** `src/settings.ts:125-142`, `src/main.ts:183-189`.

`mergeSettings` builds a fresh object from known keys and `saveData(this.settings)` writes only that, so settings a newer plugin version stored (or a user added) disappear when this version saves, for example on opening a project. Harmless today; it will bite the first time a device runs an older version. Fix: keep the raw `data.json` record and merge validated values over it on save. Test: "keeps unknown keys of data.json when settings are saved".

### 17. UTF-8 BOM makes a project file "unreadable"

**Where:** `src/storage/ProjectStore.ts:270`, `:1072`, `src/storage/discovery.ts:20`, `src/domain/sketches.ts:62-68`.

`JSON.parse` fails on a leading BOM, which some Windows editors add, so `architect.json` or a module file shows "could not be read" with no hint of the cause, and `readMeta` (`:272-275`) discards the parse error message. Fix: strip a leading `﻿` before parsing and include `errorText(error)` in the `readMeta` message. Test: "reads a project file with a BOM".

### 18. `requireFormat` stamps the project before the block save is validated

**Where:** `src/storage/ProjectStore.ts:1387-1388`.

For a business block, the project is stamped format 2 and only then does `updateArchitecture` run; if that refuses (unreadable `system.json`, dropped entries), the project is left stamped 2 with no business block and older versions can no longer edit it. Fix: run the same checks first, or stamp inside the same `updateDoc` step. Test: "does not stamp the project when the business block cannot be saved".

### 19. `architect.json` is rewritten after every save

**Where:** `src/storage/ProjectStore.ts:1455-1462`.

Each data write touches `architect.json`'s `updated`, so projects kept in git or synced between devices get a merge conflict in `architect.json` for almost any pair of concurrent edits to unrelated items, which is the one file that must not conflict. It also doubles every watcher event. Design choice rather than a defect; consider updating `updated` at most once per minute, or dropping the field from the on-disk format.

### 20. `ProjectState.reload` is not sequenced

**Where:** `src/ui/state.ts:27-35`.

Two overlapping `loadAll` calls (post-save `reload`, then the debounced watcher reload) can finish out of order, and the older snapshot then overwrites the newer in `current`. Timing-dependent and I did not reproduce it; whole-document saves (`saveVision`, `saveAdr`) from a stale view would then overwrite newer data. Fix: a counter, discarding results of all but the latest call.

### 21. Stray Markdown files in `decisions/` are treated as ADRs

**Where:** `src/storage/ProjectStore.ts:320` (`list("decisions", [".md"])`).

A `README.md` in `decisions/` is listed with id `READ`, and saving it restructures it (see finding 2). Fix: list only files matching `^\d{4}-.*\.md$`, or report the others as a problem.

### 22. Dead and divergent types in `src/domain/types.ts`

**Where:** `src/domain/types.ts:340-358` and `RecentProject`/`AppSettings` earlier in the file.

`DiagramInfo`/`SketchInfo` here have `updatedAt: string` while the real ones (in `diagrams.ts`/`sketches.ts`) use a number from `stat.mtime`; `RecentProject` (`folderPath`, `missing`) differs from `settings.ts`. Only the real ones are imported. Delete the unused ones so a future import cannot pick the wrong shape.

---

## Important behaviour with no test

- Any save after the project folder is renamed or deleted (finding 1); a decision save for a deleted file (4).
- A structured file whose root is valid JSON but the wrong type, for the documents outside `COLLECTIONS` (3); duplicate ids in a collection (5); id reuse after deleting the highest id (6).
- ADR parse/serialize with fenced code, indented code, `status` variants and CRLF files (2, 10). The CRLF round trip rewrites the whole file with LF endings.
- `StencilStore` rewriting a file that contains unreadable items, unknown fields, duplicate ids or a duplicate group name across two files (8).
- Any case-insensitive collision (7): the fake vault is case-sensitive, so none can be written today.
- `touchMeta`/`requireFormat` against a stale `cachedRead` (9).
- `ProjectStore.watch` firing when the project root itself is renamed or deleted (the handler only tests `startsWith(root + "/")`; this relies on Obsidian also emitting events for the children, which the fake does but I could not confirm for real Obsidian).
- `mergeSettings` round trip of unknown keys (16); BOM handling (17).
- `ProjectStore.create` followed by an immediate open of a folder that already exists in a different case (7).

## What the fake vault hides

- `cachedRead` equals `read`; real Obsidian can return stale text (finding 9, and `listAdrs`/`assertKnownFormat`/`readNotesIndex` all use it).
- All path lookups are case-sensitive and `create`/`createFolder`/`rename` never collide case-insensitively (finding 7).
- `fileManager.renameFile` does not rewrite links. Real Obsidian rewrites `[[...]]` links, including frontmatter wikilinks in `notes/_index.md`, possibly to a shorter link form depending on the user's link settings. The plugin's design (resolve entries rather than compare strings; map entries read before the rename) copes, but the tests only cover the case where Obsidian changed nothing.
- `metadataCache.getFirstLinkpathDest` ignores `sourcePath` and returns the first basename match; real Obsidian prefers the closest match, so ambiguous short links in a hand-edited index resolve differently.
- Events are synchronous and fire once per write; real events are asynchronous, and `process` plus `touchMeta` produce two `modify` events per save.
- `processFrontMatter` in the fake reserialises with the `yaml` package; real Obsidian uses its own writer and also fails on invalid frontmatter, which the fake cannot raise.
- `trashFile` always deletes; real Obsidian follows the user's trash setting and can fail.

## Reviewed and found sound

- **Path confinement:** `assertProjectRoot` and `projectPath` reject empty, vault-root and `.`/`..` segments before and after normalisation; `isAllowedExport` and `isValidFolderPath` reject dot-prefixed, empty and backslash segments; `decisionPath` rejects separators and leading dots; `listTree` and `list` exclude hidden folders and the `exports` folder.
- **Serialisation:** `serialize` keeps the queue alive after a failure; every mutating store method, including `writeExport` and the folder operations, goes through it; `StoreRegistry` shares one store per root, and its reference counts are right for failed opens and stale-token renders (`WorkspaceView.render`).
- **`updateDoc`:** re-reads inside `vault.process`, normalises the live content, refuses unparseable files and dropped entries (including when the file broke after the last load), renumbers a taken id, and creates a missing file only through `writeText`.
- **`keepUnknownFields`:** matches list entries by id (links by kind plus id), handles repeated ids in order, keeps `__proto__` as data via `Object.fromEntries`, and drops items removed from `next`.
- **Newer-format gating:** `assertKnownFormat` for structured and decision writes, the `isNewerFormat` check inside `writeMeta`'s `process`, and `requireFormat` stamping for business blocks are consistent with the AGENTS.md rules and tested.
- **Notes index:** never written when unparseable; entries read before a move or trash; unmanaged entries kept by `updateNotesIndex`; report entries followed on rename and folder rename; `_index` name reserved case-insensitively.
- **Folders:** `createFolder`/`renameFolder` compare case-insensitively and allow case-only renames; `requireFolder` always runs first; `deleteFolder` refuses the module root.
- **Settings validation:** `mergeSettings` and its helpers validate every field, reject arrays and non-objects, cap lists, and fall back to defaults; the stencil folder is validated on load and on every call.
- **`StencilStore` write path:** serialised, re-parses inside `process`, refuses invalid existing files, builds file names from slugs, caps sizes. (The problem is only what it does with unreadable entries, finding 8.)
- **`discovery.findProjects`:** excludes a root-level `architect.json`, tolerates unreadable files, sorts deterministically.
- **Test support:** the fake's `rename` and `delete` of folders emit per-child events and move content, `normalizePath` matches Obsidian's rules, and `process` mimics the read-modify-write.
