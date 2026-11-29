# Architect Companion — Threat Model

| | |
|---|---|
| **Version reviewed** | `architect-companion` 0.6.0 (Phase 5) |
| **Status** | Project notes (C-17) reviewed in code; their manual checks (`docs/testing/notes-manual-checks.md`) are pending. Phase 5 reviewed in code; its network checks (6, 7, 14, 15 in `docs/testing/phase-5-manual-checks.md`, which back C-15) passed in Obsidian on 2026-11-29, and its other manual checks are pending. Phase 4's manual checks (`docs/testing/phase-4-manual-checks.md`) are also pending. Phases 2 and 3 reviewed earlier. Sections 2–7 and 11 are current; §8 Recommendations and §10 Claims register are still TODO, and §9 has no PoCs yet. |

---

## 1. How to use this document

### 1.1 Purpose

Records what could go wrong, what was demonstrated, what already protects the user, and what to fix first. Read it **before** changing anything in the table below.

### 1.2 When you must update it

Re-read the document, and update it if the change matches a row, in the same PR.

| Change type | Why it triggers a re-read |
|---|---|
| New or changed DOM/HTML sink (`innerHTML`, `{@html}`, `insertAdjacentHTML`, `srcdoc`, `MarkdownRenderer` output copied elsewhere) | The plugin runs un-sandboxed in the Obsidian renderer. Triggered in project notes: the notes preview renders with `MarkdownRenderer.render` (C-17) |
| New outbound network request, `fetch`, `requestUrl`, WebSocket, image/link prefetch | Triggered in Phase 4: Kroki (C-12); `requestUrl` only in `src/services/kroki.ts`. Phase 5: tldraw bundled with no network use intended (C-15). Project notes: the preview loads remote content a note references, through `MarkdownRenderer` (C-17 reasoned risk) |
| New file-system capability: any `vault.create/modify/process/rename/delete`, `adapter.*`, `fs`, native file dialog, drag-and-drop import | Paths and contents come from notes or the user. Triggered in Phase 4: diagram files and exports (C-1). Project notes: note files and `notes/_index.md` (C-17) |
| New text transform, regex or parser over note content, selection or settings | Super-linear time on hostile notes. Triggered in project notes: `src/domain/note-markdown.ts` (C-17) |
| New persisted data (`saveData`, new keys in `data.json`, files in the vault) | Settings read from disk must be validated |
| New launch/open capability: `executeCommandById`, `window.open`, `shell.openExternal`, URL/protocol handlers | Commands and URLs can come from untrusted text |
| New interpolation of strings into YAML, Markdown syntax, `style=` or HTML | Injection into the note or an exported file. Triggered in Phase 4: the report note and PDF HTML (C-14) |
| Any change to `.github/workflows/*`, `esbuild.config.mjs`, release scripts, `dependabot.yml`, branch rules | Build/release boundary |
| New dependency, or an upgrade that adds install scripts, native code, or something that ends up in `main.js` | Supply chain. Triggered in Phase 5: react, react-dom, tldraw, @tldraw/assets |
| Calling another plugin's API (`app.plugins.getPlugin(...)`) | Code we do not control runs with our inputs. Triggered in Excalidraw sketches: `src/services/excalidraw.ts` (C-16). Project notes: the PDF report calls the same adapter (C-17) |
| Relaxing or removing any control in section 6 | Controls are listed because something relies on them |
| Adding mobile support (`isDesktopOnly` → false) or any Node/Electron API use | Different privilege and storage model. Triggered in Phase 4: Electron for PDF export only (C-13) |

Add one line to every PR description: `Threat model: no impact` or `Threat model: updated (IDs)`. After a change that matches the table, re-run the PoC registry (section 9) against the new commit and append a row to section 11.

## 2. System overview

### 2.1 What it is

A desktop-only Obsidian plugin. It finds "projects" (vault folders containing `architect.json`), shows a Svelte workspace view per project, and reads and writes the project's JSON and Markdown files through the vault API. The plugin's own code reaches the network only through the user-configured Kroki server, and only when enabled (C-12); the notes preview may load remote content a note references (C-17). Electron is used only for PDF export (C-13). Sketches (Phase 5) embed React and tldraw in the workspace view and make no network requests (C-15). Project notes are Markdown notes in the project's `notes/` folder plus existing vault notes linked into the project (read-only); the workspace previews them with Obsidian's `MarkdownRenderer`, and the PDF report converts the ones marked for the report (C-17).

### 2.2 Assets

- The user's vault content, especially notes inside and next to project folders, and notes anywhere in the vault that are linked into a project (read, never written).
- `data.json` (recent project paths and names).
- `workspace.json` view state (`projectPath`, `module`, `adr`).

### 2.3 Adversaries

- A hostile note or project folder shared with the user (synced vault, cloned git repo, downloaded project) containing crafted ADR Markdown or JSON, or a crafted note that is linked into a project or included in its report.
- A tampered `data.json` or `workspace.json`.
- A crafted `.tldr` sketch file shared with the user (see "Sketches DOM" under E-1).
- **Supply chain:** the bundled dependencies below.

#### Dependencies (supply chain)

Phase 5 adds `react`, `react-dom`, `tldraw` and `@tldraw/assets` (all bundled into `main.js`). An npm query found no install scripts in any of them or in their dependencies; the only packages with install scripts are the pre-existing toolchain (`esbuild`, and `fsevents` as an optional native dependency). Licences: React and react-dom are MIT. tldraw uses the tldraw licence; no licence key is configured and the watermark is kept (ships for personal use; revisit before any public release, spec §12.1). tldraw code is bundled unmodified.

The diagram source editor uses Obsidian's own CodeMirror 6: `@codemirror/*` and `@lezer/*` are external in `esbuild.config.mjs`, so the copies Obsidian loads are used and none of that code is bundled. `@codemirror/language` and `@codemirror/commands` are dev dependencies only (types and tests), pinned exactly. The highlighting rules (`src/ui/diagrams/syntax.ts`) only classify text, and `source-editor.ts` turns them into CodeMirror mark decorations (class names only); there is no DOM injection and no network access.

### 2.4 Trust boundaries and data flow

Project files → `ProjectStore` (`cachedRead`) → `domain/` parsers (`parseAdr`, `normalize*`) → Svelte components (text bindings only). User input → Svelte form → `ProjectStore.saveAdr` / `updateMeta` → `serializeAdr` / `JSON.stringify` → `vault.process` / `vault.create`. View state and settings → `parseViewState` / `mergeSettings` → `ProjectStore.open`.

Project notes (C-17): note files and `notes/_index.md` → `ProjectStore` (`listNotes`, `readNote`, `reportNotes`; index parsed by `parseNotesIndex` in `src/domain/notes.ts`) → the Notes module (`src/ui/notes/NotesModule.svelte`, `NotesList.svelte`, text bindings) and the preview (`src/ui/notes/NotePreview.svelte`, `MarkdownRenderer.render`). User input → `NewNoteModal.ts` / `LinkNoteModal.ts` (opened by the Notes module) and preview actions → `ProjectStore.createNote`, `linkNote`, `unlinkNote`, `setInReport`, `deleteNote` → `vault.create` for new notes; the index is created with fixed content and its lists are then changed only through `fileManager.processFrontMatter`; deletes go through `fileManager.trashFile`. Report notes → `noteToBlocks` (`src/domain/note-markdown.ts`) → `renderNoteBlocks` (`src/services/note-report.ts`; Mermaid, Kroki when enabled, the hidden tldraw PNG export in `src/ui/sketches/react/render-sketch-svg.ts`, the Excalidraw adapter, vault image reads) → `buildReport("html")` (`src/domain/report.ts`, escaped) → the PDF window (C-13), trimmed by `budgetStages` in `src/services/report-export.ts`.

## 3. STRIDE matrix

| Component | S | T | R | I | D | E |
|---|---|---|---|---|---|---|
| ADR parsing (`domain/adr.ts`) | – | T-1 | – | – | D-1 | – |
| Project writes (`storage/ProjectStore.ts`) | – | T-2, T-3 | – | – | – | – |
| Settings / view state | – | T-4 | – | – | – | – |
| UI rendering (Svelte) | – | – | – | – | – | E-1 |
| Sketches (tldraw React island, `src/ui/sketches/react/`) | – | – | – | I-1 | – | E-1 |
| Project notes (`src/ui/notes/`, `src/domain/note-markdown.ts`, `src/services/note-report.ts`) | – | T-2 | – | – | D-1 | E-1 |

## 4. Findings

None confirmed. Items below are reasoned risks with controls in place:

- **T-1 Frontmatter injection** via ADR title, tags, ids or date typed in the form. Controlled by C-2.
- **T-2 Writing outside the project folder** via a crafted ADR file name or project path. Controlled by C-1.
- **T-3 Silent data loss** when the form saves over content added in the note editor, or over a JSON file that failed to parse. Controlled by C-3 and C-4.
- **T-4 Tampered `data.json` / `workspace.json`** steering the plugin to unexpected paths. Controlled by C-1 and C-5.
- **D-1 Super-linear scans** over a crafted ADR, or a crafted note converted for the report. Controlled by C-6 (ADRs) and C-17 (notes: linear heading parsing, and inline patterns bounded by a 10,000-character cap per text).
- **D-2 Crash on duplicate ids** from a merged or hand-edited data file. Controlled by C-9.
- **E-1 Markup injection** from note content into the workspace view. Controlled by C-7. Sketches are the exception: tldraw (React) renders user-provided shapes and SVG inside our container, so a crafted `.tldr` file is hostile input. This is a reasoned risk under E-1; the user's own files are the expected source, and the plugin never loads sketch content through `innerHTML` or `{@html}`. A crafted file also cannot make tldraw load anything from the network: embeds are disabled and every snapshot is sanitised before it is loaded (C-15), so embed shapes, remote images and videos, and bookmark images and favicons render without any request. Project notes are the second exception: the notes preview renders note Markdown, including linked notes from anywhere in the vault, with Obsidian's `MarkdownRenderer.render`, the same path as reading view; the plugin never assigns note content to `innerHTML` or `{@html}` (C-17).
- **I-1 Information disclosure via an unexpected outbound request from tldraw** (Phase 5), for example the page URL sent by its watermark tracking call, or a request made by content in a crafted `.tldr` file: an embed shape (an iframe, or a GitHub gist `<script>` in an iframe `srcDoc`), a remote image or video `src`, or a bookmark's image and favicon. Controlled by C-15.

## 5. Full register

As section 4; no further items in Phase 1.

## 6. Existing controls inventory

- **C-1 Path confinement** (`storage/paths.ts`) (extended in Phase 4: `ProjectStore.writeExport` accepts only the four export locations, `diagrams/exports/<name>`, `report-assets/<name>`, `Architecture report.md` and `Architecture report.pdf`, and throws "Export path is not allowed" otherwise): project roots are normalized and refused if empty, the vault root, or containing `.`/`..` segments; every file path is built from the root plus a fixed relative path and must start with `root/`; ADR file names must end in `.md` and contain no `/`, `\` or leading `.`.
- **C-2 YAML output** (`serializeAdr`): user strings are written as JSON-quoted scalars; `status` is constrained to the enum; `date` is written bare only when it matches `YYYY-MM-DD`, otherwise quoted; extra keys go through Obsidian's `stringifyYaml`.
- **C-3 Content preservation** (`parseAdr` / `serializeAdr`): unknown sections, preamble and frontmatter keys are kept on save; the editor warns when a file changed on disk while the form is dirty. An explicit save replaces frontmatter that could not be parsed; an external edit made within the ~300 ms reload window before a save can be overwritten.
- **C-4 No overwrite of unparseable JSON** (`ProjectStore.writeJson`).
- **C-5 Validation of persisted data**: `mergeSettings` (recent projects) and `parseViewState` (view state) drop malformed values.
- **C-6 Linear-time scanning**: frontmatter delimiting and section splitting use `indexOf`-based line scans, no backtracking regexes; a test parses a 1 MB hostile note in under 200 ms. The ported requirement checks (`domain/checks.ts`) use alternation regexes with no nested quantifiers.
- **C-7 Text-only rendering**: the UI uses Svelte text bindings; no `{@html}`, `innerHTML` or `MarkdownRenderer` output, except the notes preview, which renders note content only through `MarkdownRenderer.render` (C-17).
- **C-8 Deletes go to trash**: `fileManager.trashFile` honors the user's trash setting.
- **C-9 Duplicate-id tolerance**: rendering tolerates duplicate ids in project data (keyed lists use indexes for references; recents deduped).
- **C-10 Supersede safety**: supersede never rewrites a decision whose frontmatter could not be parsed.
- **C-11 Item-level read-modify-write**. Module JSON saves (`ProjectStore.updateDoc`) re-read the file inside `vault.process`, change only the edited item, refuse content that doesn't parse or whose entries the normalizer would drop (wrong shape, entries without an id), renumber a new item whose id is already taken, and run one at a time per project (`serialize`, shared through `StoreRegistry`). `architecture/system.json` is now written through `updateDoc` with the same dropped-entry refusal (`blocks`).
- **C-12 Kroki** (`src/services/kroki.ts`): off by default. Enabling it, and changing the host while it is enabled, both need a confirmation naming the host. Diagram source is the only payload. The SVG response is shown only as an `<img>` data URL, never inserted into the DOM. Responses are capped at 5 MB with a 20 s timeout. "Test connection" sends a fixed Mermaid sample, not user diagram source. `requestUrl` is confined to `src/services/kroki.ts`. Tests prove no request goes out while Kroki is off, including "Test connection".
- **C-13 PDF** (`src/services/pdf.ts`): a hidden `BrowserWindow` with `sandbox: true`, `javascript: false`, `contextIsolation: true` and `nodeIntegration: false`, loading a `data:` URL only. The primary protections are `javascript: false`, the sandbox, the report's Content-Security-Policy (`default-src 'none'; img-src data:; style-src 'unsafe-inline'`, so no scripts and no remote loads) and escaping of all user text (C-14). The `will-navigate` and window-open handlers are additional; they may be ineffective when the window is driven through the remote bridge, so nothing relies on them. The data URL is capped at 2,000,000 characters (Chromium refuses URLs over 2,097,152): an oversized report is trimmed in cumulative stages (`budgetStages` in `src/services/report-export.ts`): first the report notes' pictures (vault images, tldraw sketches and Excalidraw drawings) and the Sketches section's pictures become placeholders, then the report notes' diagrams (diagram blocks and embedded diagram files) fall back to their source, then the Diagrams module's diagrams fall back to their source, and if it is still too large the export is refused with "This report is too large to export as PDF. Export the Markdown note instead." Printing times out after 60 s. The window is destroyed in `finally`. Electron is reached only via `window.require` in `src/services/pdf.ts`; when it is unavailable, PDF export is hidden.
- **C-14 Report escaping** (`src/domain/report.ts`, `src/domain/markdown.ts`): HTML is built only by `buildReport("html")`, which escapes all user text (`escapeHtml`), embeds images only as data URLs, and carries a Content-Security-Policy meta tag (`default-src 'none'; img-src data:; style-src 'unsafe-inline'`). Markdown table cells escape `|`, and code is fenced with `fence()`. Reasoned risk: links, embeds and inline HTML in user text are interpreted in the user's own note, and Obsidian sanitizes note HTML.
- **C-15 Sketches make no network requests** (`src/ui/sketches/react/`, `esbuild.config.mjs`, `scripts/check-bundle.mjs`):
  - All tldraw fonts, icons, translations and embed icons are bundled as data URLs by an esbuild plugin (`tldraw-assets-data-urls`), and `assetUrls` is fully overridden (`src/ui/sketches/react/assets.ts`).
  - Pasting a URL creates a text shape (the `url` external content handler in `SketchCanvas.tsx`); there is no bookmark unfurl, which would fetch the page. Editing a bookmark's URL gets a bare bookmark asset (the `url` external asset handler is replaced), not tldraw's fetched preview.
  - Embeds are disabled: `EmbedShapeUtil` is configured with no embed definitions, so an embed shape renders as a link-only bookmark card and never as an iframe (tldraw `EmbedShapeUtil.component`), and the "Insert embed…" action (cmd+i / ctrl+i, main menu) is removed through `overrides.actions`.
  - The asset store is inline: uploads become data URLs (tldraw's `inlineBase64AssetStore.upload`), and `resolve` returns only `data:` URLs, so a remote image or video `src` is never loaded (`src/ui/sketches/apply-snapshot.ts`, `resolveInlineAsset`).
  - Every snapshot is sanitised before `loadSnapshot`, on mount and on reload (`sanitizeSketchSnapshot` in `src/domain/sketches.ts`, applied by `applySnapshot` in `src/ui/sketches/apply-snapshot.ts`): a non-`data:` image or video asset `src` becomes `null`, a non-`data:` bookmark `image` or `favicon` becomes `""`, and an embed shape's `url` becomes `""`. Pasted tldraw content is sanitised the same way. This is needed besides the asset store because tldraw reads some fields directly (bookmark `image` and `favicon` as `<img src>`). The neutralised values are written back on the next edit, so remote links and images in an imported `.tldr` are permanently removed from it. Leaving an unreadable sketch with unconfirmed edits (closing the tab or unloading the plugin, which skip the navigation guard) drops those edits with a Notice; the unreadable file is never overwritten without confirmation. Tests: `tests/domain/sketches.test.ts`, `tests/ui/sketches/apply-snapshot.test.ts`.
  - Pasted images stay inline in the snapshot as data URLs.
  - `tldraw` and `@tldraw/assets` are pinned to one exact version (`tests/build/tldraw-lockstep.test.ts`), and Dependabot updates `tldraw` and `@tldraw/*` in one group, so the bundled asset map always covers every asset tldraw would otherwise take from its CDN.
  - Enforced by the bundle guard (`scripts/check-bundle.mjs`, run by `npm run build`; test `tests/build/check-bundle.test.ts`) and the asset-map test (`tests/ui/sketches/assets.test.ts`: no `http(s)` URL in the map).
  - **Allowance (user decision):** the guard allows exactly 1 occurrence of `cdn.tldraw.com` in `main.js`. It is tldraw's `CDN_BASE_URL` (`@tldraw/editor`, `lib/utils/assets.mjs`); the asset defaults built from it are fully overridden. Its only live use is `LicenseManager.maybeTrack` (`@tldraw/editor`), which fetches a watermark-tracking image (`watermark-track.svg`, sending the page URL) only when `window.location.protocol` is `"https:"` or `"vscode-webview:"`, the hostname is not `localhost`, and `NODE_ENV` is `production`. Obsidian runs on `app://` (desktop) and `capacitor://localhost` (mobile), so it is not expected to fire. tldraw code is unmodified. More than one occurrence fails the build.
  - This is a reasoned risk, not a demonstrated one. **Verified manually on 2026-11-29 (v0.6.4)**: the DevTools Network check, the `location.protocol` check (not `https:`), the crafted-file check and the no-embed check in `docs/testing/phase-5-manual-checks.md` all passed. Re-run them after any tldraw upgrade.
- **C-16 Excalidraw plugin access is confined to one adapter** (`src/services/excalidraw.ts`):
  - Only `getAPI`, `destroy`, `create`, `createSVG`, `createPNG` and `openFileInNewOrAdjacentLeaf` are called, and each is checked with `typeof` first; when one is missing the matching feature is hidden or falls back. Each create or export method is also checked on the instance actually used.
  - `create`, `createSVG` and `createPNG` run on a fresh `getAPI()` instance destroyed in `finally`, or on the base instance when `getAPI` is missing. The base instance is never destroyed (`fresh !== base` guard). Open calls `openFileInNewOrAdjacentLeaf` on the base instance and, when it returns no leaf (its normal result without a target view), falls back to Obsidian's `workspace.getLeaf("tab").openFile`.
  - Excalidraw writes the drawing into `sketches/` itself (`create`); exports are written through `ProjectStore.writeExport`'s `sketches/exports/<name>` allow-list (any single-segment name; the UI uses `.svg`, `.png` and `.transparent.png`).
  - Exported SVG is serialised with `XMLSerializer` and written to a file, or, for a drawing in the report's Sketches section or embedded in a report note, put into the PDF report as a `data:` URL image (C-13, C-17); it is never inserted into the DOM.
  - Tests use a fake plugin object and never load the real Excalidraw plugin: `tests/services/excalidraw.test.ts`.
  - Reasoned risk: exporting a drawing (SVG with embedded fonts, and PNG) may make Excalidraw fetch remote images or font files. That is Excalidraw's behaviour, triggered by the user's own export, not a request made by this plugin; it is covered by manual check 7 in `docs/testing/excalidraw-sketches-manual-checks.md`. The same applies when the PDF report exports a drawing for its Sketches section or embedded in a report note (C-17).
- **C-17 Project notes** (`src/domain/notes.ts`, `src/domain/note-markdown.ts`, `src/storage/ProjectStore.ts`, `src/ui/notes/`, `src/services/note-report.ts`, `src/services/report-export.ts`, `src/ui/sketches/react/render-sketch-svg.ts`):
  - Previews render note content (project notes and linked notes) only through `MarkdownRenderer.render` (`src/ui/notes/NotePreview.svelte`), into a detached element that replaces the preview body; a render-generation counter discards a render that a newer one or unmounting has overtaken. There is no `innerHTML` or `{@html}` anywhere in `src/ui/notes/` (relates to E-1). Internal-link clicks go to `workspace.openLinkText`. Tests: `tests/ui/notes/NotePreview.test.ts`.
  - Report conversion of note Markdown goes through the escaped block model (`noteToBlocks` in `src/domain/note-markdown.ts`, written out by `buildReport("html")` in `src/domain/report.ts`; extends C-14): raw HTML and `<script>` stay text and are escaped by `escapeHtml`. Heading parsing is tested for linear time on long space and `#` runs, including a stray line terminator (C-6). Several inline patterns (embeds, `[text](url)`, single `*`/`_` emphasis) can rescan the rest of the text from each start position, so the converter bounds them by length instead: inline rewriting and standalone-embed detection are skipped for any text over `INLINE_MAX_CHARS` (10,000 characters), which is then shown as written, and a paragraph or quote over the cap is rewritten line by line. Tests convert a 1 MB single line of each hostile pattern (`"_a "`, `"![a]("`, `"[a]("`, `"[[a"` and others), as a paragraph, heading, list item, quote and table cell, in under 500 ms each with the text unchanged, and a 1 MB paragraph of short hostile lines in under 500 ms. Tests: `tests/domain/note-markdown.test.ts`, `tests/domain/report.test.ts` "notes section".
  - Vault images are read only from the vault (a target resolved by `metadataCache.getFirstLinkpathDest`, read with `vault.readBinary`), capped at 512 KB each (`IMAGE_MAX_BYTES`; a larger image becomes a placeholder), and embedded as `data:` URLs under the PDF window's CSP (`src/services/note-report.ts`, C-13). An embed whose target has a URL scheme (`https:` and the like), an embedded note and an unresolved target all become placeholders; `renderNoteBlocks` makes no network request of its own. Diagram blocks and embedded diagram files go to Kroki only when it is enabled (C-12); so does a `.excalidraw` file's content when the Excalidraw plugin cannot export it. Tests: `tests/services/note-report.test.ts`.
  - The hidden tldraw export (`src/ui/sketches/react/render-sketch-svg.ts`) uses the same bundled, network-free tldraw (C-15), mounted off-screen through `mountSketch`, so the snapshot is sanitised as on any load. It has two exports sharing one mount, queue and teardown: `renderSketchPng` (a light, opaque PNG from `toImage`, at twice the drawing's size) for the PDF and `renderSketchSvg` (`getSvgString`) for the Markdown note. The PDF is rasterized because tldraw's text is HTML in a fitted `<foreignObject>`, which Chromium's print layout can reflow and clip; this changes no trust boundary (a PNG `data:` image under the same CSP, C-13). It is mounted without a colour scheme, so it never writes tldraw's user preferences (one global, persisted setting shared by every open editor), and both exports are made light through their `darkMode: false` option; an open Sketches editor keeps its theme (manual check 13). Exports run one at a time, across both kinds, one 10 s timeout bounds the whole export, and the editor and its container are always unmounted and removed, also on errors and timeouts. An empty or unparseable sketch (null snapshot) returns null without mounting anything. Tests: `tests/ui/sketches/render-sketch-svg.test.ts`, `tests/ui/sketches/mount-sketch.test.ts`.
  - The report's Sketches section (every `.tldr`, `.excalidraw.md` and `.excalidraw` file `ProjectStore.listSketches()` returns) uses the same two renderers: the hidden tldraw export, passed in by `src/ui/report/export-report.ts` (PNG for the PDF, SVG for the Markdown note), and the Excalidraw adapter for the PDF. In the PDF each result becomes a `data:` URL picture (`image/png` for tldraw, `image/svg+xml` for Excalidraw) under C-13/C-14; in the Markdown note a tldraw sketch's SVG is written through `ProjectStore.writeExport` to `report-assets/<fileName>.svg` (the existing allow-list, C-1) and embedded, and an Excalidraw drawing is embedded by its vault path (Obsidian and the Excalidraw plugin render it in the note). A failure or missing renderer becomes a placeholder. Tests: `tests/services/report-export.test.ts` "sketches section", `tests/domain/report.test.ts` "sketches section".
  - Report export is a new caller of the Excalidraw adapter's `exportSvg` (`excalidrawApi(app)?.canExport`, C-16), for note embeds and the Sketches section; no new plugin API.
  - The plugin writes only inside the project folder (C-1): new notes go to `notes/<name>.md`, where `noteFileName` strips `\ / : * ? " < > | # ^ [ ]` and refuses a leading dot, and deletes go to the trash (C-8) and accept only project notes. New notes never take the index's name (`_index` becomes `_index 2.md`). Linked notes are read-only: linking refuses paths inside the project and only adds a wikilink to the index. The index `notes/_index.md` is created with fixed content and its `linked` and `report` lists are then written only through `fileManager.processFrontMatter`; an index that cannot be parsed is reported as a problem and never written. Tests: `tests/storage/ProjectStore.notes.test.ts`.
  - The PDF stays within its size limit by dropping note and Sketches-section pictures first, then note diagrams, then module diagrams (`budgetStages`, C-13). Tests: `tests/services/report-export.test.ts` "budgetStages".
  - Reasoned risk (accepted; the spec requires the preview to render like reading view): the preview is a network path. A note that references a remote image (`![](https://…)`), contains an iframe or has another remote embed makes the preview load it. This happens automatically whenever the preview renders: on selecting a note, after New note, and on every change to the note, for project and linked notes alike. By the standard C-15 applies to sketches, this counts as the plugin's network use, even though `MarkdownRenderer` does the loading. A crafted linked note can therefore make the workspace contact a remote host, as it would in reading view. The PDF report does not share this path: remote targets become placeholders (above). Covered by manual check 12 in `docs/testing/notes-manual-checks.md`. Separately, the C-16 reasoned risk (Excalidraw may fetch remote images or fonts on export) is now also reachable from the PDF report export.
- **Sketches DOM and global CSS.** tldraw's stylesheet is imported as text (esbuild `.css` text loader) and injected as `<style id="ac-tldraw-css">` only while a sketch is mounted (`src/services/tldraw-css.ts`, reference-counted); it is removed when the last sketch unmounts and on plugin unload (`unmountAllSketches()` in `onunload`).
- **Build changes (`esbuild.config.mjs`).** `treeShaking: true`, `process.env.NODE_ENV` defined as `production` or `development`, the `.css` text loader, the `tldraw-assets-data-urls` plugin, and minification in production builds (`main.js` about 5.9 MB, above the spec's 4 MB target; accepted per spec §12.2). `NODE_ENV` being `production` is what makes `maybeTrack` eligible, which is why its protocol condition matters.
- **C-1 extension (Phase 5):** `ProjectStore.writeExport` also accepts `sketches/exports/<name>`.
- Desktop-only; the plugin's own code makes no network requests at runtime unless Kroki is enabled (C-12); see C-15 for the one tldraw CDN string allowed in the bundle, C-17 for remote content that the notes preview loads from a note, and C-16 for what Excalidraw may fetch on export; Electron only for PDF export (C-13). (`revealInExplorer` calls the core File explorer plugin's instance, an internal but local API.)

## 7. Security invariants

| Invariant | Enforced by |
|---|---|
| No path outside the project root is read or written | `tests/storage/paths.test.ts`, `ProjectStore.test.ts` "rejects unsafe file names" |
| Form text cannot add frontmatter keys or change status | `tests/domain/adr.test.ts` "quotes user text so it cannot inject YAML" |
| Saving never drops note-editor content | `tests/domain/adr.test.ts` "keeps unknown sections, preamble and frontmatter keys" |
| Unparseable files are never overwritten | `ProjectStore.test.ts` "never overwrites an architect.json it could not parse" |
| ADR parsing is linear | `tests/domain/adr.test.ts` "parses a 1 MB hostile note in linear time" |
| Persisted settings and view state are validated | `tests/settings.test.ts`, `tests/ui/WorkspaceView.test.ts` "parseViewState" |
| Duplicate ids in project data or recents do not crash rendering | `DecisionEditor.test.ts` "tolerates duplicate ids in project data", `settings.test.ts` "mergeSettings dedupe" |
| Supersede never rewrites an unparseable decision | `ProjectStore.test.ts` "does not rewrite a superseded decision whose frontmatter could not be parsed" |
| Double-clicking Save creates one decision | `DecisionEditor.test.ts` "saves only once when Save is clicked twice" |
| An item edited on disk by someone else survives a save of a different item | `tests/storage/ProjectStore.items.test.ts` "keeps an item someone else edited on disk in the meantime" |
| Sketches ship no remote asset URL and at most one `cdn.tldraw.com` string | `tests/ui/sketches/assets.test.ts`, `tests/build/check-bundle.test.ts`, `scripts/check-bundle.mjs` in `npm run build` |
| A sketch file cannot make tldraw load a remote URL (embeds, images, videos, bookmark images) | `tests/domain/sketches.test.ts` "sketch snapshot sanitiser", `tests/ui/sketches/apply-snapshot.test.ts` |
| Two overlapping saves cannot pick the same ADR number | `tests/storage/ProjectStore.items.test.ts` "gives two concurrent new decisions different numbers" |
| Note content reaches the PDF only as escaped text | `tests/domain/note-markdown.test.ts` "keeps raw HTML and script as text, and skips horizontal rules", `tests/domain/report.test.ts` "writes converted, escaped note blocks in the HTML report" |
| Note heading parsing is linear | `tests/domain/note-markdown.test.ts` "reads headings with long space or hash runs in linear time", "reads headings with long space runs and a stray line terminator in linear time" |
| The PDF never embeds a remote, oversized or non-vault picture from a note | `tests/services/note-report.test.ts` "embeds vault images as data URLs, with a cap", "does not include embedded notes, remote images, or unknown targets" |
| Only project notes are deleted, linked notes come only from outside the project, and an unparseable index is never written | `tests/storage/ProjectStore.notes.test.ts` "deletes only project notes, and drops them from the report", "links an outside note into the index, resolves it, and refuses project or missing files", "treats an unparseable index as empty, reports a problem, and refuses to write it" |
| The hidden sketch export (SVG and PNG) always tears down, runs one at a time and is bounded by its timeout | `tests/ui/sketches/render-sketch-svg.test.ts` |

## 8. Recommendations

_TODO._

## 9. PoC registry

None yet.

## 10. Claims register

_TODO._

## 11. Review log (append-only)

| Date | Commit | Reviewer | Summary |
|---|---|---|---|
| 2026-11-28 | (initial) | — | Skeleton created with the empty plugin scaffold. |
| 2026-11-28 | (Phase 1 PR) | — | Phase 1: vault writes, YAML frontmatter generation, note-content scans, recent-projects settings. Controls C-1…C-8 added; no confirmed findings. |
| 2026-11-28 | (Phase 1 PR, final review) | — | Fixed duplicate-key crash, supersede rewrite of unparseable ADR, misleading open-failure notice, double-save; C-3 limits documented. |
| 2026-11-28 | (Phase 2 PR) | — | Phase 2: item-level JSON writes (C-11), serialized saves, shared stores; no new network, DOM or regex surfaces. |
| 2026-11-28 | (Phase 2 PR, final review) | — | Fixed new-item id collision overwriting another item, saves dropping entries the normalizer skips (C-11 extended), touchMeta failure failing a completed save, double-click creating two trade-off decisions. |
| 2026-11-29 | (Phase 3 PR) | — | Phase 3: Architecture module and the discard-unsaved-changes prompt. No new capabilities: no network, no new file locations. Style ids are validated against the catalog before they are written. The discard prompt only gates navigation and writes nothing. |
| 2026-11-29 | (Phase 4 PR) | — | Phase 4: Diagrams and the report. New capabilities: opt-in Kroki network use (C-12), Electron for PDF export (C-13), diagram and report file writes (C-1 extended with an export allow-list), and report Markdown/HTML generation (C-14). Reviewed in code; final-review fixes added the report CSP, the PDF size guard and print timeout, and collision-free export names. Manual checks pending (`docs/testing/phase-4-manual-checks.md`). |
| 2026-11-29 | (Phase 5 PR) | — | Phase 5: Sketches. New capabilities: bundled React and tldraw (supply chain; no install scripts found), sketch file writes and `sketches/exports/` (C-1 extended), tldraw DOM rendering of user-provided `.tldr` content (E-1, reasoned risk), global CSS injected only while mounted, and build changes (minification, bundle guard). C-15 added: no network, with a user-approved allowance of one `cdn.tldraw.com` string (tldraw's `CDN_BASE_URL`; `maybeTrack` not expected to fire under `app://`). Reviewed in code. Manual checks pending (`docs/testing/phase-5-manual-checks.md`), including the DevTools network and `location.protocol` checks. |
| 2026-11-29 | (Phase 5 PR, final review) | — | I-1 extended: a crafted `.tldr` could reach the network through embed iframes (including a gist `<script>`), remote image or video `src`, and bookmark image and favicon. C-15 extended: no embed definitions and no "Insert embed…" action, an inline-only asset store, a snapshot sanitiser on every load and paste, no fetched bookmark previews, and `tldraw` pinned in lockstep with `@tldraw/assets`. Also fixed: the bundle guard skipped its check in a symlinked checkout. Manual checks pending (`docs/testing/phase-5-manual-checks.md`, now including a crafted-file check). |
| 2026-11-29 | (manual checks) | — | Phase 5 network checks passed in Obsidian (v0.6.4): no requests while drawing or pasting, none to `cdn.tldraw.com`, `location.protocol` is not `https:`, a crafted `.tldr` loads nothing, and there is no embed dialog. C-15's reasoned risk is now verified for this tldraw version. |
| 2026-11-29 | (diagram source highlighting) | — | The diagram source `<textarea>` became a CodeMirror 6 editor using Obsidian's runtime copy (`@lezer/*` added to esbuild externals; CodeMirror packages added as dev dependencies only). Token colours come from Obsidian's `--code-*` variables. No new network, file-write or DOM-injection capability. |
| 2026-11-29 | (Excalidraw sketches, v0.14.0) | — | Excalidraw sketches: new access to a third-party plugin's API (C-16, confined to `src/services/excalidraw.ts`, each call checked, create and export on a fresh instance), exports through the existing `sketches/exports/` allow-list, SVG never inserted into the DOM. Reviewed in code. Manual checks pending (`docs/testing/excalidraw-sketches-manual-checks.md`), including remote images on export. |
| 2026-11-29 | (project notes) | — | Project notes: Markdown notes in `notes/` and read-only linked vault notes, tracked in `notes/_index.md` (lists written only through `processFrontMatter`). New DOM path: the notes preview renders note content with `MarkdownRenderer.render` (C-7 exception, E-1). New text transform: note Markdown to escaped report blocks (C-14 extended, linear heading parsing). The PDF report now reads vault images (512 KB cap, `data:` URLs only), mounts tldraw off-screen for sketch embeds and its new Sketches section, rasterizing them to PNG so print layout can't reflow their text (C-15, 10 s timeout, always unmounted) and calls the Excalidraw adapter's `exportSvg` (C-16); the Markdown report also renders tldraw sketches off-screen and writes their SVGs to `report-assets/`. C-13's size fallback is now staged. C-17 added, including an accepted reasoned risk: the preview loads remote content a note references (network claims in §1.2, §2.1, §6 and the README qualified accordingly). Reviewed in code. Manual checks pending (`docs/testing/notes-manual-checks.md`). |
