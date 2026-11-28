# Architect Companion port — Phase 1 design

Date: 2026-11-28
Status: Approved in brainstorming; awaiting written-spec review.

## 1. Context

Architect Companion exists today as a standalone Electron/Glaze desktop app (React 19, `@glaze/core` components, TanStack Router and Query, Node backend; ~10k lines; source at `~/Desktop/architect-companion`). It is a workspace for software architects with nine modules: Overview, Architecture, Decisions (ADRs), Quality Attributes, Requirements, Risks, Diagrams (Kroki), Sketches (tldraw) and a Markdown/PDF report.

This project ports it to an Obsidian plugin using the ribbon-bar stack: TypeScript, Svelte 5, esbuild and Vitest. The port is split into five phases, each with its own spec, plan and PR. This document gives the whole-port decisions, then designs **Phase 1** in detail. Phases 2–5 are outlined only and get their own specs.

## 2. Whole-port decisions

| Topic | Decision |
|---|---|
| Project home | A project is any **vault folder containing `architect.json`**. The on-disk format is identical to the app's, so existing project folders copied into a vault open unchanged. Several projects per vault. |
| UI hosting | **One workspace `ItemView` per project** in the main editor area, with the app's module nav inside the view (approach A). No per-module leaves. |
| UI framework | Svelte 5 (runes). No Tailwind, no component library; styled with Obsidian CSS variables. Icons via Obsidian `setIcon` (lucide). |
| Data access | Obsidian `Vault` / `FileManager` APIs only. No `fs`, no `vault.adapter`. |
| ADRs | Edited both through a structured form in the Decisions module **and** as ordinary notes ("Open as note"). Both read and write the same file format. |
| Diagrams (Phase 4) | Mermaid renders locally with Obsidian's renderer. Other types (PlantUML, D2, C4, …) render through Kroki **only after the user enables it and sets a URL** in settings. Off by default. |
| Report (Phase 4) | Generated as a Markdown note in the project folder, plus a direct "Save as PDF" using Electron `printToPDF`. |
| Sketches (Phase 5) | tldraw embedded as a **React island** mounted from Svelte; existing `.tldr` files keep working. React and tldraw are only for this module. |
| Platform | Desktop-only (`isDesktopOnly: true`), as now. |

### 2.1 Phases

1. **Foundation + Overview + Decisions** (this spec): domain layer, vault-backed `ProjectStore`, project discovery and creation, workspace view and shell, Overview, Decisions.
2. **Requirements, Quality Attributes, Risks**: the three JSON-backed table modules, their ADR links, requirement quality checks, risk matrix, trade-off matrix.
3. **Architecture**: style catalog, building blocks, compare styles, "Record as ADR".
4. **Diagrams + Report**: Mermaid local render, opt-in Kroki (settings, network threat-model entry), report Markdown note, PDF export.
5. **Sketches**: tldraw React island, `.tldr` autosave, SVG/PNG export.

Each phase is a minor version bump (Phase 1: 0.1.0 → 0.2.0).

## 3. Phase 1 scope

In scope:

- The domain layer for **all** modules' types and normalizers, so later phases and the Overview health checks work on real data from the start.
- Project discovery, creation ("New project") and initialization ("Initialize this folder").
- Workspace view with the module nav, a welcome screen, Overview and Decisions.
- Recent projects in `data.json`.
- Threat model update for the new capabilities.

Out of scope (later phases): editing requirements, quality, risks and architecture; diagrams; sketches; report export; Kroki settings. Nav entries for those modules are shown but disabled with "Coming in a later version".

The scaffold's placeholder `CompanionView` / `CompanionApp.svelte` and their tests are replaced by the workspace view.

## 4. Architecture

```
src/
  main.ts                      Plugin: registers view, commands, ribbon icon, file-menu items, settings tab
  settings.ts                  ArchitectCompanionSettings { recentProjects: RecentProject[] } + mergeSettings (validates)
  plugin-contract.ts           Interface the UI sees instead of the plugin class
  domain/                      Pure TypeScript. No imports from "obsidian" or the DOM.
    types.ts                   Ported from renderer/lib/types.ts plus ProjectMeta, SCHEMA_VERSION
    normalize.ts               normalizeMeta, normalizeArchitecture, normalizeQuality, normalizeRequirements, normalizeRisks
    adr.ts                     parseAdr, serializeAdr, nextAdrId, adrFileName, applySupersede
    slug.ts                    slugify (ported from fs-utils.ts)
    catalog.ts                 Ported from renderer/lib/catalog.ts (Overview needs styleById)
    health.ts, traceability.ts, risks.ts, checks.ts   Ported unchanged except imports
  storage/
    paths.ts                   Project-relative path building and validation
    discovery.ts               findProjects(vault): folders containing architect.json
    ProjectStore.ts            One instance per open project
  ui/
    WorkspaceView.ts           ItemView; view state { projectPath: string | null }
    Workspace.svelte           Shell: nav + current module, or Welcome when no project
    Welcome.svelte
    NewProjectModal.ts, InitProjectModal.ts, EditDetailsModal.ts, ConfirmModal.ts, FolderSuggestModal.ts
    overview/Overview.svelte
    decisions/DecisionList.svelte, decisions/DecisionEditor.svelte
    components/                Small shared pieces (Icon.svelte using setIcon, Field.svelte, Badge.svelte, EmptyState.svelte)
    stores/project.svelte.ts   Rune-based reactive state wrapping a ProjectStore
```

Dependency direction: `ui → storage → domain`. `domain` has no dependencies on Obsidian, so it is tested without stubs.

### 4.1 Domain layer

- `types.ts` is the app's `renderer/lib/types.ts` plus `ProjectMeta { schemaVersion, name, description, created, updated }` and `SCHEMA_VERSION`, taken from `main/services/types.ts`.
- `normalize.ts` ports the `normalize*` functions and their enum lists from `main/services/project-store.ts` unchanged in behavior: unknown values fall back to defaults, and malformed entries are dropped.
- `health.ts`, `traceability.ts`, `risks.ts`, `checks.ts` and `catalog.ts` are copied with import paths fixed. Their behavior must not change; the ported tests pin it.

#### ADR format (`adr.ts`)

File: `<project>/decisions/NNNN-<slug>.md`.

**Parsing (`parseAdr(fileName, raw)`):**

- The frontmatter block must start at byte 0 with `---` and end at the next line that is exactly `---`. It is found by a line scan, not a backtracking regex.
- The frontmatter is parsed with Obsidian's `parseYaml`, passed in as a function so `domain/` stays Obsidian-free.
- `tags` is accepted as a YAML list (flow or block style) or as a comma-separated string. Non-string entries are dropped.
- `id`, `title`, `status`, `date`, `supersedes` and `supersededBy` are read as strings. Numbers are stringified, and an `id` given as a number is zero-padded to 4 digits.
- Defaults, as in the app: an unknown `status` becomes `proposed`; a missing `id` comes from the first 4 characters of the file name; a missing `title` comes from the file name; a missing `date` is today.
- Invalid YAML is treated as empty frontmatter. `parseAdr` returns `{ adr, problem?: string }`. The ADR is still listed, and `ProjectStore` adds the problem to its `problems()` list (section 4.2).
- The body is split into sections on lines matching `^## ` (line scan). The six known headings are Context, Decision, Consequences, Alternatives, Compliance and Notes, matched case-sensitively as in the app.
- Text before the first `## ` heading, and every section with an unknown heading, is kept in order in `extraSections` / `preamble`.
- Frontmatter keys other than the seven known ones are kept in `extraFrontmatter`.

`Adr` gains three fields that are not shown in the form: `preamble: string`, `extraSections: { heading: string; body: string }[]` and `extraFrontmatter: Record<string, unknown>`.

**Serializing (`serializeAdr(adr, stringifyYaml)`):**

- The known frontmatter keys are written in the app's order and format: `id`, `title`, `supersedes` and `supersededBy` as JSON-quoted strings; `status` and `date` bare; `tags` as a flow list of JSON-quoted strings. This keeps git diffs of files created by the app empty.
- `extraFrontmatter` is appended using `stringifyYaml`.
- After the frontmatter come the preamble (if non-empty), the six known sections in fixed order (each `## Heading\n\n<trimmed body>\n`), then `extraSections` in their original order.
- Round-trip invariant: for any file the app wrote, `serializeAdr(parseAdr(f)) === f`.

**Other functions:**

- `nextAdrId(adrs)`: one more than the highest numeric id, zero-padded to 4 digits.
- `adrFileName(id, title)`: `${id}-${slugify(title)}.md`.
- `applySupersede(saved, all)`: returns the ADR to rewrite as `superseded` with `supersededBy = saved.id`, or `null`. The rule is the app's: the target has `id === saved.supersedes`, is a different file, and is not already superseded.

### 4.2 Storage layer

**`paths.ts`.** The fixed layout is:

- `architect.json`
- `architecture/system.json`
- `quality/characteristics.json`
- `requirements/requirements.json`
- `risks/risks.json`
- `decisions/`, `diagrams/`, `sketches/`

`decisionPath(root, fileName)` accepts any name ending in `.md` that contains no `/` or `\` and does not start with `.` (so ADR notes renamed by the user still work); anything else throws "Decision file name is not valid". All paths come from `normalizePath(root + "/" + fixed + "/" + name)`, and the result must start with `root + "/"`.

**`discovery.ts`.** `findProjects(vault)` returns every folder containing a file named `architect.json`, using `vault.getFiles()` filtered by name, sorted by path. Each entry is `{ path, name }`, with `name` read from `architect.json` (the folder name is used if it can't be read).

**`ProjectStore`.** Constructed with `(app, rootPath)`. Its API mirrors the app's backend operations that Phase 1 needs:

- `summarize(): Promise<ProjectSummary>`
- `loadAll(): Promise<ProjectData>` (meta, architecture, quality, requirements, risks, adrs, diagram and sketch counts) for Overview and health
- `updateMeta(name, description)`
- `listAdrs()`, `readAdr(fileName)`, `saveAdr(input)`, `deleteAdr(fileName)`
- `static create(app, parentPath, name, description)` and `static initialize(app, folderPath, name, description)`, writing the same scaffold as the app's `writeScaffold`, including `.gitignore` containing `.DS_Store` when absent
- `adrFile(fileName): TFile | null` for "Open as note" and "Reveal"

Implementation rules:

- Reads use `vault.cachedRead`, and writes go through `vault.process` (existing files) or `vault.create`. Folders are created with `vault.createFolder`, ignoring "already exists".
- Deletes go through `app.fileManager.trashFile`, which honors the user's trash setting.
- Every write that changes project content also updates `architect.json` `updated`, matching the app's `touchMeta`.
- JSON is written with 2-space indentation and a trailing newline, matching `writeJsonAtomic`.
- **Do not overwrite unparseable files.** If a JSON module file exists but fails `JSON.parse`, reads return normalized defaults plus a problem entry (`{ file, message }`, exposed through `problems()`). Any save to that file throws `"<file> could not be read; fix or remove it before saving"`.
- Error messages reuse the app's wording, for example "Decision title is required", "This folder is not an Architect Companion project" and "That decision no longer exists".

**Change notification.**

- `ProjectStore.watch(onChange)` registers vault `create`, `modify`, `delete` and `rename` handlers. They call `onChange` when the affected path (or a rename's old path) is under `root + "/"`, debounced by 300 ms.
- `watch` returns a disposer. The view registers it through `this.registerEvent`, so it is removed when the view closes.
- The store's own writes also trigger these events. That is intended: the single reload path keeps the state consistent.

### 4.3 UI layer

**WorkspaceView.**

- View type `architect-companion-workspace`; display text is the project name, or "Architect Companion" when no project is set; icon `drafting-compass`.
- View state `{ projectPath: string | null, module: "overview" | "decisions", adr?: string }`, persisted through `getState`/`setState` so a reopened workspace returns to the same project and module.
- `onOpen` mounts `Workspace.svelte`, and `onClose` unmounts it and disposes the store watcher.
- If `projectPath` no longer holds an `architect.json`, the view shows Welcome with a notice "Project folder not found".

**Entry points.**

- A ribbon icon and an "Open workspace" command. They reveal the most recently active workspace leaf, or open a new tab showing Welcome.
- A "Open project…" command: a fuzzy modal listing `findProjects`.
- File-explorer folder menu: "Open as Architect project" when the folder has `architect.json`, otherwise "Make Architect project…", which opens `InitProjectModal`.
- Opening a project replaces the active workspace's project, or opens a new tab if none is active. It also records the project in recents.

**Welcome.**

- Buttons: "New project…" and "Initialize a folder…" (the second opens a `FolderSuggestModal`, then `InitProjectModal`).
- "Recent projects" comes from settings. A missing folder shows "Folder not found" with a remove button.
- "Projects in this vault" comes from `findProjects`.
- `NewProjectModal` has name, description, and a parent folder picked with `FolderSuggestModal` (defaults to the vault root). It creates `<parent>/<slug>/` and fails with the app's message if that folder already exists.

**Shell.**

- The nav has Overview, Architecture, Risks, Decisions, Quality, Requirements, Diagrams and Sketches, in the app's order and with its icons. Only Overview and Decisions are enabled in Phase 1; the others are visibly disabled with the tooltip "Coming in a later version".
- The nav header shows the project name and a "Switch project" button that returns to Welcome.

**Overview.**

- Header: name, description and an "Edit details" button (`EditDetailsModal`, which writes `architect.json` and updates recents).
- "Needs attention": the `projectHealth(data)` issues. Issues whose target module is not built yet are shown without a link.
- "Workspace" tiles: the same tiles and details as `overview-view.tsx` (primary style name, decision count, driving characteristics, requirement, risk, diagram and sketch counts). Only the Decisions tile navigates in Phase 1.
- "Recent decisions": the 5 most recent by id.
- Any `problems()` entries are shown as warnings.
- No report export (Phase 4).

**Decisions.**

- *List:* a status filter (all, proposed, accepted, deprecated, superseded), a search over title, id and tags (case-insensitive substring), and rows showing id, title, a status badge and date. "New decision" opens the editor with a blank draft (status `proposed`, date today).
- *Editor:* title, status, date, a supersedes dropdown (the other ADRs, or "None"), tags (comma-separated input), and six textareas, labeled as in the app.
- *Editor actions:* Save, "Open as note" (`workspace.getLeaf("tab").openFile`), "Reveal in file explorer", and Delete with confirmation. A new draft is written on first Save, which assigns the id and file name.
- *Referenced by:* the ADRs whose `supersedes` equals this id, plus requirement, quality and risk items whose `adrIds` include it. That data is read-only in Phase 1, from `traceability.ts`.
- *External change while dirty:* if the open ADR file changes on disk while the form has unsaved edits, a banner offers "Reload (discard my edits)" or "Keep editing". Saving after "Keep editing" overwrites. When the form is clean, it reloads silently. If the file is deleted, the editor shows "That decision no longer exists" and returns to the list.

**State (`stores/project.svelte.ts`).** `createProjectState(store)` exposes `$state` fields `summary`, `data`, `adrs`, `loading`, `error` and `problems`, a `reload()` that the watcher calls, and action wrappers. Each action wrapper calls the store, then `reload()`, and on error shows a `Notice` with the message.

**Styling.** All classes are prefixed `ac-` in `styles.css` and use Obsidian variables (`--background-secondary`, `--text-muted`, `--interactive-accent`, `--size-4-*`, …). Status badges use `--color-yellow`, `--color-green`, `--color-orange` and `--color-red`, mirroring `adrStatusColor`.

### 4.4 Settings

`ArchitectCompanionSettings { recentProjects: { path: string; name: string; openedAt: string }[] }`. It holds at most 10 entries, most recent first. `mergeSettings` validates data loaded from `data.json`: non-array or malformed entries are dropped and strings type-checked (threat-model item: settings read from disk are not trusted). The settings tab shows "Clear recent projects".

## 5. Error handling summary

| Situation | Behavior |
|---|---|
| `architect.json` missing or without a name | Store construction or open fails: "This folder is not an Architect Companion project"; Welcome shows a notice. |
| Module JSON unparseable | Defaults shown, warning in Overview; saves to that file refused (none in Phase 1 besides `architect.json`). |
| ADR YAML invalid | ADR listed with defaults and a warning; saving from the form rewrites a valid frontmatter (the user explicitly saved). |
| ADR deleted while open | Editor returns to the list with a notice. |
| Name/title empty | Same validation messages as the app. |
| Create into an existing folder name | "A folder with that name already exists in the chosen location". |

## 6. Security and threat model

Phase 1 adds the following, and `docs/security/threat-model.md` is updated in the same PR (sections 2, 3, 6 and 7 filled in for these capabilities, plus a section 11 log row):

- File writes in the vault (`vault.create`, `vault.process`, `vault.createFolder`, `fileManager.trashFile`), confined to the project root by `paths.ts`.
- User text interpolated into YAML frontmatter: always through JSON-quoting or `stringifyYaml`, never raw.
- Scans over note content (frontmatter delimiting, section splitting), done as line scans with no backtracking regex. A test feeds a 1 MB hostile note and asserts it finishes in linear time (under 200 ms).
- New persisted data (`recentProjects`), validated on load.
- No network, no `innerHTML` or `{@html}`, no Electron or Node APIs in Phase 1.

## 7. Testing

- **Domain:**
  - ADR round-trips on fixtures copied from app-generated files (byte-identical).
  - Obsidian-style block-list tags; extra frontmatter keys and unknown sections preserved; preamble preserved.
  - Invalid YAML; numeric id padding.
  - `nextAdrId` with gaps and non-numeric ids; `applySupersede` cases.
  - Normalizers on garbage input; `health`, `traceability`, `risks` and `checks` tests pinning the app's behavior.
- **Storage:**
  - `ProjectStore` against an in-memory fake vault (`tests/support/vault.ts`, which implements `getAbstractFileByPath`, `getFiles`, `cachedRead`, `read`, `create`, `process`, `createFolder` and events, plus a `fileManager.trashFile` stub).
  - Covers create and initialize (scaffold contents), refusing to overwrite unparseable JSON, the path-confinement rejections (`../`, absolute paths, separators in names), and the watch debounce and root filter.
- **UI** (jsdom, Svelte):
  - Decision list filter and search; editor validation and save calls the store.
  - Dirty-conflict banner; Overview tiles and health list rendering.
  - The `WorkspaceView` state round-trip.
- **Fixtures:** all fake data; a fixture project mirroring the app's layout lives under `tests/fixtures/sample-project/`.

CI gates are unchanged: `npm run typecheck`, `npm test` and `npm run build`.

## 8. Docs

- `README.md`: features (workspace, projects, Overview, Decisions), commands, folder layout, and settings.
- `AGENTS.md`: replace the scaffold layout section with the `domain` / `storage` / `ui` layout and the "domain imports nothing from obsidian" rule.
- Threat model as in section 6.

## 9. Changes made during planning

- **No `.gitignore` is written.** Obsidian's vault API does not index dotfiles, and `vault.adapter` is not used, so the plugin cannot reliably create or check `.gitignore`.
- **`initialize` writes each scaffold JSON file only when it is absent**, instead of overwriting as the app did.
- **UI state uses `svelte/store` writables in `src/ui/state.ts`** rather than a `.svelte.ts` runes module, because esbuild-svelte compiles `.svelte.ts` without TypeScript stripping. Components use runes.
- **The Overview Diagrams tile reads "Mermaid, PlantUML, and other diagrams"** (the app said "…Kroki diagrams") because Kroki is opt-in in this plugin.
