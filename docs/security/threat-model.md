# Architect Companion — Threat Model

| | |
|---|---|
| **Version reviewed** | `architect-companion` 0.4.0 (Phase 3) |
| **Status** | Phase 3 reviewed (no confirmed findings); Phase 2 reviewed earlier (final-review fixes applied). Sections 2–7 and 11 are current; §8 Recommendations and §10 Claims register are still TODO, and §9 has no PoCs yet. |

---

## 1. How to use this document

### 1.1 Purpose

Records what could go wrong, what was demonstrated, what already protects the user, and what to fix first. Read it **before** changing anything in the table below.

### 1.2 When you must update it

Re-read the document, and update it if the change matches a row, in the same PR.

| Change type | Why it triggers a re-read |
|---|---|
| New or changed DOM/HTML sink (`innerHTML`, `{@html}`, `insertAdjacentHTML`, `srcdoc`, `MarkdownRenderer` output copied elsewhere) | The plugin runs un-sandboxed in the Obsidian renderer |
| New outbound network request, `fetch`, `requestUrl`, WebSocket, image/link prefetch | Today the plugin has none |
| New file-system capability: any `vault.create/modify/process/rename/delete`, `adapter.*`, `fs`, native file dialog, drag-and-drop import | Paths and contents come from notes or the user |
| New text transform, regex or parser over note content, selection or settings | Super-linear time on hostile notes |
| New persisted data (`saveData`, new keys in `data.json`, files in the vault) | Settings read from disk must be validated |
| New launch/open capability: `executeCommandById`, `window.open`, `shell.openExternal`, URL/protocol handlers | Commands and URLs can come from untrusted text |
| New interpolation of strings into YAML, Markdown syntax, `style=` or HTML | Injection into the note or an exported file |
| Any change to `.github/workflows/*`, `esbuild.config.mjs`, release scripts, `dependabot.yml`, branch rules | Build/release boundary |
| New dependency, or an upgrade that adds install scripts, native code, or something that ends up in `main.js` | Supply chain |
| Relaxing or removing any control in section 6 | Controls are listed because something relies on them |
| Adding mobile support (`isDesktopOnly` → false) or any Node/Electron API use | Different privilege and storage model |

Add one line to every PR description: `Threat model: no impact` or `Threat model: updated (IDs)`. After a change that matches the table, re-run the PoC registry (section 9) against the new commit and append a row to section 11.

## 2. System overview

### 2.1 What it is

A desktop-only Obsidian plugin. It finds "projects" (vault folders containing `architect.json`), shows a Svelte workspace view per project, and reads and writes the project's JSON and Markdown files through the vault API. No network access, no Node or Electron APIs.

### 2.2 Assets

- The user's vault content, especially notes inside and next to project folders.
- `data.json` (recent project paths and names).
- `workspace.json` view state (`projectPath`, `module`, `adr`).

### 2.3 Adversaries

- A hostile note or project folder shared with the user (synced vault, cloned git repo, downloaded project) containing crafted ADR Markdown or JSON.
- A tampered `data.json` or `workspace.json`.

### 2.4 Trust boundaries and data flow

Project files → `ProjectStore` (`cachedRead`) → `domain/` parsers (`parseAdr`, `normalize*`) → Svelte components (text bindings only). User input → Svelte form → `ProjectStore.saveAdr` / `updateMeta` → `serializeAdr` / `JSON.stringify` → `vault.process` / `vault.create`. View state and settings → `parseViewState` / `mergeSettings` → `ProjectStore.open`.

## 3. STRIDE matrix

| Component | S | T | R | I | D | E |
|---|---|---|---|---|---|---|
| ADR parsing (`domain/adr.ts`) | – | T-1 | – | – | D-1 | – |
| Project writes (`storage/ProjectStore.ts`) | – | T-2, T-3 | – | – | – | – |
| Settings / view state | – | T-4 | – | – | – | – |
| UI rendering (Svelte) | – | – | – | – | – | E-1 |

## 4. Findings

None confirmed. Items below are reasoned risks with controls in place:

- **T-1 Frontmatter injection** via ADR title, tags, ids or date typed in the form. Controlled by C-2.
- **T-2 Writing outside the project folder** via a crafted ADR file name or project path. Controlled by C-1.
- **T-3 Silent data loss** when the form saves over content added in the note editor, or over a JSON file that failed to parse. Controlled by C-3 and C-4.
- **T-4 Tampered `data.json` / `workspace.json`** steering the plugin to unexpected paths. Controlled by C-1 and C-5.
- **D-1 Super-linear scans** over a crafted ADR. Controlled by C-6.
- **D-2 Crash on duplicate ids** from a merged or hand-edited data file. Controlled by C-9.
- **E-1 Markup injection** from note content into the workspace view. Controlled by C-7.

## 5. Full register

As section 4; no further items in Phase 1.

## 6. Existing controls inventory

- **C-1 Path confinement** (`storage/paths.ts`): project roots are normalized and refused if empty, the vault root, or containing `.`/`..` segments; every file path is built from the root plus a fixed relative path and must start with `root/`; ADR file names must end in `.md` and contain no `/`, `\` or leading `.`.
- **C-2 YAML output** (`serializeAdr`): user strings are written as JSON-quoted scalars; `status` is constrained to the enum; `date` is written bare only when it matches `YYYY-MM-DD`, otherwise quoted; extra keys go through Obsidian's `stringifyYaml`.
- **C-3 Content preservation** (`parseAdr` / `serializeAdr`): unknown sections, preamble and frontmatter keys are kept on save; the editor warns when a file changed on disk while the form is dirty. An explicit save replaces frontmatter that could not be parsed; an external edit made within the ~300 ms reload window before a save can be overwritten.
- **C-4 No overwrite of unparseable JSON** (`ProjectStore.writeJson`).
- **C-5 Validation of persisted data**: `mergeSettings` (recent projects) and `parseViewState` (view state) drop malformed values.
- **C-6 Linear-time scanning**: frontmatter delimiting and section splitting use `indexOf`-based line scans, no backtracking regexes; a test parses a 1 MB hostile note in under 200 ms. The ported requirement checks (`domain/checks.ts`) use alternation regexes with no nested quantifiers.
- **C-7 Text-only rendering**: the UI uses Svelte text bindings; no `{@html}`, `innerHTML` or `MarkdownRenderer` output.
- **C-8 Deletes go to trash**: `fileManager.trashFile` honors the user's trash setting.
- **C-9 Duplicate-id tolerance**: rendering tolerates duplicate ids in project data (keyed lists use indexes for references; recents deduped).
- **C-10 Supersede safety**: supersede never rewrites a decision whose frontmatter could not be parsed.
- **C-11 Item-level read-modify-write**. Module JSON saves (`ProjectStore.updateDoc`) re-read the file inside `vault.process`, change only the edited item, refuse content that doesn't parse or whose entries the normalizer would drop (wrong shape, entries without an id), renumber a new item whose id is already taken, and run one at a time per project (`serialize`, shared through `StoreRegistry`). `architecture/system.json` is now written through `updateDoc` with the same dropped-entry refusal (`blocks`).
- Desktop-only; no network requests; no Node/Electron APIs. (`revealInExplorer` calls the core File explorer plugin's instance, an internal but local API.)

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
| Two overlapping saves cannot pick the same ADR number | `tests/storage/ProjectStore.items.test.ts` "gives two concurrent new decisions different numbers" |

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
