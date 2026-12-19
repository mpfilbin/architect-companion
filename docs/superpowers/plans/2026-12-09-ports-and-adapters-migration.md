# Migrating to a ports-and-adapters architecture

Status: accepted on 2026-12-11; in progress. Date: 2026-12-09, written against version 0.51.2.

This plan moves the plugin from its current technical layering (`domain` ← `storage` ← `services` ← `ui`) to a ports-and-adapters (hexagonal) architecture organized by domain module. It is a sequence of small, behavior-preserving pull requests, not a rewrite. Every phase leaves `master` releasable, and no phase changes a stored file format or a user-visible behavior.

## 1. Goals

These are the architecture goals this plan serves. Each phase below says which it advances.

| # | Goal |
| --- | --- |
| G1 | A modular, loosely coupled architecture. |
| G2 | Clear boundaries between modules and a clear separation of concerns. |
| G3 | Inversion of control through dependency injection. |
| G4 | Modules depend on interfaces (or other abstractions), not on concrete implementations. |
| G5 | One composition root where concrete objects are created and injected. |
| G6 | Tests use doubles that conform to the interfaces their unit depends on, instead of importing concrete implementations from elsewhere in the project. |
| G7 | The directory structure expresses the application's domain, not the framework, technologies or libraries it uses. |
| G8 | High-level modules depend on high-level modules, mid-level on mid-level, low-level on low-level, within reason. Levels of abstraction are not mixed. |

### How we will know it is done

1. A static boundary test (section 7) passes with an **empty** baseline of allowed violations.
2. No file outside `src/infrastructure/` and the composition root imports `obsidian`, `react`, `tldraw`, Electron or Node modules.
3. No test outside `tests/infrastructure/` imports from `src/infrastructure/`, and no unit test imports an implementation of a port.
4. `ProjectStore` (1,647 lines) no longer exists.
5. The existing suite passes throughout (6,636 tests at the time of writing), and a project created before the migration loads and saves byte-for-byte as it does today.
6. `scripts/bundle-hosts.json` and the bundle check are unchanged: the migration adds no network host and no dependency.

## 2. Where the code stands

Measured on `master` at 0.51.2 by reading the import graph.

**Already good, and kept**

- `src/domain/` (48 files plus `format/`) is pure: no `obsidian`, `svelte` or DOM imports. It is already named by subject.
- Dependencies run one way (domain, then storage, services, ui) and there are no cycles.
- Three precedents to extend: `KrokiClient` takes an injected request function; `navigationContext` passes a dependency through Svelte context; `StoreRegistry` shares one store per project.

**Gaps this plan closes**

| # | Finding | Goals |
| --- | --- | --- |
| F1 | `src/storage/ProjectStore.ts` is a god class: 1,647 lines, about 100 methods covering ADRs, diagrams, sketches, notes, folders, report inclusion, project metadata and every JSON document. It mixes domain rules (ID numbering, report-inclusion rules, retired fields) with Obsidian `App` calls, and it is the only writer. | G1, G2, G4, G8 |
| F2 | `ArchitectCompanionPluginLike` exposes concretes (`KrokiClient`, `ProjectStore`, `StencilStore`, the settings object). `WorkspaceHost` exposes `app: App`. The UI is coupled to implementations. | G3, G4 |
| F3 | The UI imports `storage/` and `services/` directly 25 times (14 of them services, called as module-level functions). 60 UI files import `obsidian`, 13 of them modals. `ProjectState` creates `new Notice(...)` itself. | G2, G4, G8 |
| F4 | There is no composition root. `main.ts` (221 lines) builds some objects in field initializers and also holds command registration, workspace routing, settings persistence and use-case logic (`addCharacteristic`). | G5, G8 |
| F5 | Tests are integration tests in disguise: 63 files build the fake vault and 48 import the real `ProjectStore`. | G6 |
| F6 | Top-level folders are technical (`storage`, `services`, `ui`, `styles`). Only `ui/*` subfolders follow the domain. `domain/types.ts` (379 lines), `domain/normalize.ts` and `domain/catalog.ts` (1,049 lines) each mix several subjects. | G7 |

Where the platform is touched today (call counts across `src/`): `vault.getFileByPath` 17, `vault.cachedRead` 10, `vault.process` 7, `vault.getFolderByPath` 8, `fileManager.renameFile` 4, `vault.create` 3, `workspace.revealLeaf` 4, `workspace.getLeaf` 4, plus a handful of one-offs. That is a small enough surface to put behind a handful of ports.

## 3. Decisions

All six were confirmed as proposed on 2026-12-11.

| # | Decision | Choice | Why |
| --- | --- | --- | --- |
| D1 | Directory layout | **Feature slices by domain module**: `src/<module>/{model,ports,screens}`, with adapters isolated in `src/infrastructure/`. | Meets G7. The 14 modules already exist as `ModuleId` and as `ui/*` folders. |
| D2 | What tests may import | Tests may import **pure domain code** (types, functions, fixtures built from them). They may not import an **implementation of a port**, nor the composition root. | G6 is about collaborators. Pure functions are values, not collaborators; doubling them would test the double. |
| D3 | DI mechanism | **Manual constructor injection**, plus Svelte context for components. No container library. | Keeps the bundle and the supply chain unchanged (see AGENTS.md, security-sensitive changes). The app is small enough that a hand-written composition root stays readable. |
| D4 | Stored data | **No format change, no migration.** `architect.json`, the JSON documents, ADR files, diagram, sketch and note files stay as they are. | Projects created by older versions must keep loading. |
| D5 | Boundary enforcement | A **static test** in `tests/build/` (like `sinks.test.ts`), not a new linter or dependency. | The repo has no linter; a new dependency is security-sensitive; `sinks.test.ts` already shows the pattern. |
| D6 | Pace | One pull request per slice, patch bump each (refactors with no user-visible change). Each merge publishes a release, as it does today. | Matches AGENTS.md. Small PRs keep review honest. |

## 4. Target architecture

### 4.1 Levels and the dependency rule

Three levels. A module may depend on its own level and on the levels below it, never above. Within a level, modules depend on each other only through a published `index.ts`.

| Level | What lives here | May depend on |
| --- | --- | --- |
| **Shell** (high) | `main.ts`, the composition root, plugin commands, the workspace view, navigation and the module nav, settings screen | Modules, the kernel, ports |
| **Modules** (mid) | One per domain module (decisions, diagrams, risks, report, …). Each has `model/` (pure rules and types), `ports/` (interfaces it needs and, where others need them, interfaces it offers), `screens/` (Svelte UI) | The kernel, ports, the `index.ts` of other modules |
| **Kernel and platform contracts** (low) | `src/kernel/`: pure helpers (paths, slug, collections, JSON text, errors) and the shared platform ports | Nothing above it |
| **Infrastructure** (outside the stack) | `src/infrastructure/`: the only code that imports Obsidian, React, tldraw, Electron or Node | Ports and the kernel; never imported except by the composition root |

Rules, which the boundary test in section 7 checks:

1. `model/` imports only the kernel and other `model/` code. No `obsidian`, `svelte`, DOM, `react`.
2. `ports/` contains types only.
3. `screens/` may import its own module, other modules' `index.ts`, the kernel, and ports. Never `infrastructure/`.
4. Only the composition root imports `infrastructure/`.
5. No cycles between modules. Cross-cutting modules that read many others (`overview`, `report`) do not import those modules: they depend on the read-only `ProjectReader` (decided 2026-12-11), which carries the data they need.

### 4.2 Directory layout (end state)

```
src/
  main.ts                    # Obsidian entry point: constructs the composition root, nothing else
  composition/
    compose.ts               # the composition root: the only place that does `new` on adapters
    commands.ts              # command handlers, taking ports; main.ts registers them
  kernel/                    # shared, pure: paths, slug, collections, json-text, errors, encoding, preserve
    ports/                   # shared platform ports: FileSystem, Notifier, Clock, IdGenerator, ...
  project/                   # the aggregate: snapshot, summary, meta/format, ProjectState
  overview/  adm/  vision/  principles/  architecture/  roadmap/  governance/
  requirements/  quality/  risks/  decisions/  diagrams/  sketches/  notes/  report/
    model/  ports/  screens/ index.ts          # the same shape in every module
  shell/                     # workspace view, project shell, welcome, navigation, settings screen
  infrastructure/
    obsidian/                # vault file system, notices, dialogs/modals, menus, icons, markdown preview
    kroki/                   # Kroki HTTP adapter and trust store
    tldraw/                  # React + tldraw island (today ui/sketches/react)
    electron/                # PDF window, system Save dialog
  styles/                    # unchanged: SCSS partials, compiled to styles.css
tests/                       # mirrors src/; doubles live in tests/support/doubles/
```

Naming rule for G7: top-level folders name domain areas or architectural roles (`kernel`, `composition`, `infrastructure`, `shell`), never a library. The one exception, subfolders of `infrastructure/`, is deliberate: adapters are where technology names belong, and they are fenced off there.

### 4.3 Where today's domain files go

A mechanical move, done in Phase 6. Three files are split by subject.

| Module | From `src/domain/` |
| --- | --- |
| kernel | `collections`, `encoding`, `errors`, `folders`, `json-text`, `markdown`, `preserve`, `slug` |
| project | `summary`, parts of `types` (`ProjectSnapshot`, `ProjectSummary`), `normalizeMeta` |
| overview | `health`, `traceability`, `links` |
| adm | `adm`, `adm-view` |
| vision | `vision`, `stakeholders` |
| principles | `principles` |
| architecture | `architecture`, `gaps`, `transformation`, `scoring`, the styles part of `catalog` |
| roadmap | `roadmap` |
| governance | `reviews`, `change-requests` |
| requirements | `requirements`, `checks` |
| quality | `quality`, the characteristics part of `catalog` |
| risks | `risks`, `risk-rules` |
| decisions | `adr` |
| diagrams | `diagrams`, `diagram-layout`, `diagram-errors`, `kroki-url`, `format/`, the starters part of `catalog` |
| sketches | `sketches`, `sketch-layers`, `sketch-shape-label`, `tldraw-colors`, `stencils`, `excalidraw-shapes`, `excalidraw-library` |
| notes | `notes`, `note-markdown` |
| report | `report`, `report-inclusion` |

`types.ts` and `normalize.ts` are split so each module owns its own types and normalizers. `catalog.ts` is split into the three parts shown.

### 4.4 Ports

Interfaces live with the module that needs them (`<module>/ports/`), or in `kernel/ports/` when several modules share them. The adapter column is the single place a concrete lives.

| Port | Replaces | Adapter |
| --- | --- | --- |
| `FileSystem` | Direct `app.vault` and `app.fileManager` use in `storage/` | `infrastructure/obsidian/VaultFileSystem` |
| `ProjectReader` (load snapshot, watch for changes, problems; the read model `overview` and `report` use) | `ProjectStore.loadAll`, `watch`, `problems` as used by `ProjectState`, and the cross-module reads in `overview` and `report` | `project` module, backed by the repositories |
| One repository per aggregate: `DecisionRepository`, `DiagramRepository`, `SketchRepository`, `NoteRepository`, `PrincipleRepository`, … | `ProjectStore` methods | JSON or file-based implementations in each module |
| `ProjectRegistry` (open, share and release a project's repositories) | `StoreRegistry`, `acquireStore`/`releaseStore` | `project` module |
| `StencilLibrary` | `StencilStore` | `sketches` module over `FileSystem` |
| `Notifier` | `new Notice(...)` in `ProjectState`, modals and components | `infrastructure/obsidian` |
| `Dialogs` (confirm, prompt for a name, pick a folder, choose from a list) | The 13 `ui/modals/*` classes called directly | `infrastructure/obsidian`, built on Obsidian `Modal` |
| `ContextMenus`, `Icons`, `MarkdownPreview` | `Menu`, `setIcon`, `MarkdownRenderer` imported in components | `infrastructure/obsidian` |
| `WorkspaceNavigator` (open a note or file, reveal in explorer) | `ui/obsidian-actions.ts`, `host.app.workspace.*` | `infrastructure/obsidian` |
| `SettingsStore` (read, update, persist) | `plugin.settings`, `plugin.saveSettings`, `rememberProject` and the rest | `infrastructure/obsidian` over `loadData`/`saveData` |
| `DiagramRenderer` (render, validate) | `KrokiClient` and `mermaid.ts` called directly | `infrastructure/kroki` and `infrastructure/obsidian` (Mermaid) |
| `HttpClient` | `requestUrl` inside `KrokiClient` | `infrastructure/obsidian` |
| `Rasterizer`, `Clipboard`, `ExternalSaver`, `PdfRenderer`, `SketchRenderer` | `rasterize.ts`, `navigator.clipboard`, `save-outside.ts`, `pdf.ts`, the tldraw export hooks | `infrastructure/*` |
| `Clock`, `IdGenerator` | `new Date()`, `crypto.randomUUID()`, `today()` | `infrastructure` (trivial) |

`FileSystem` is the most important port, so its shape is worth fixing early. Draft, to be settled against the real call sites in Phase 1:

```ts
interface FileSystem {
  kind(path: string): "file" | "folder" | null;
  readText(path: string): Promise<string>;           // cached read, as vault.cachedRead
  readTextFresh(path: string): Promise<string>;      // uncached, as vault.read
  readBinary(path: string): Promise<ArrayBuffer>;
  createText(path: string, text: string): Promise<void>;
  writeBinary(path: string, data: ArrayBuffer): Promise<void>;
  update(path: string, change: (text: string) => string): Promise<string>;  // atomic, as vault.process
  createFolder(path: string): Promise<void>;
  list(folder: string): FileEntry[];                  // direct children
  listTree(folder: string): FileEntry[];              // recursive
  rename(from: string, to: string): Promise<void>;    // link-updating, as fileManager.renameFile
  trash(path: string): Promise<void>;                 // throws if the file cannot be trashed (today's trashOrThrow)
  watch(listener: (change: FileChange) => void): () => void;
}
```

Two behaviors the port must preserve, because the store relies on them today: `update` is atomic (`vault.process`), and `readText` can be stale after an outside edit, which is why code that needs the truth uses `readTextFresh`. Both get contract tests (section 6).

### 4.5 The composition root

`composition/compose.ts` exports one function, `compose(plugin: Plugin): AppServices`, called from `onload`. It:

1. Builds the infrastructure adapters from `plugin.app` (file system, notifier, dialogs, HTTP client, clipboard, and so on).
2. Builds the module services from those ports (repositories, project registry, diagram renderer, report exporter).
3. Returns an `AppServices` object of **interfaces**. `main.ts` hands slices of it to the workspace view and the commands.

Components do not receive a god object. Each module's root screen reads what it needs from Svelte context through typed accessors (`useDecisions()`, `useNotifier()`), the pattern `navigationContext` already uses. During the migration, `WorkspaceHost` stays as a compatibility shim composed from the ports, with `app` and `plugin` marked `@deprecated` and counted by the boundary test's baseline, so modules migrate one at a time without a flag day.

Per-project state is a `ProjectSession`: the repositories for one open project plus its `ProjectState`. `ProjectRegistry` shares one session per project root across workspace tabs, which preserves today's guarantee that one write queue serializes saves from every tab.

## 5. Constraints that must survive

The migration moves code; these must not move with it.

- **Threat model.** `tests/build/sinks.test.ts` pins which files may use `requestUrl`, `.require` (Electron, Node `fs`), `fetch` and HTML sinks, and `docs/security/threat-model.md` cites source files by path. Every phase that moves one of those files updates both **in the same PR**. After Phase 5 the allowlists name files under `infrastructure/`, which makes the claim stronger: the only places that touch the network, Electron or Node are exactly the adapter folders.
- **Kroki trust (C-12).** Kroki stays on only when `data.json` says so and this device has confirmed the host. That decision moves into the Kroki adapter and the composition root, not the screens.
- **Write safety.** All mutating store methods are serialized through one queue per project, writes re-read inside `vault.process`, and unknown fields are preserved (`preserve.ts`, `RETIRED_FIELDS`, `SCHEMA_VERSION`). The repositories share the queue and the document helpers extracted in Phase 3; they do not each reinvent them.
- **Link-updating renames.** Moves and renames go through `fileManager.renameFile`, so wikilinks update. The `FileSystem.rename` contract says so.
- **Bundle hygiene.** `react`, `react-dom`, `tldraw` and `@tldraw/*` stay confined to one folder (today `ui/sketches/react/`, afterwards `infrastructure/tldraw/`), and `scripts/check-bundle.mjs` runs unchanged.
- **AGENTS.md.** Its "Project layout and conventions" section describes today's layout and rules ("`ProjectStore.ts` is the only writer", "Never call `ProjectStore.open` from UI code"). Each phase updates the lines it makes false, in the same PR. The dated plans and specs under `docs/superpowers/` are history and are not edited.

## 6. Testing strategy

Goal G6 needs more than a rule; it needs cheap doubles and proof they are faithful.

1. **Doubles live in `tests/support/doubles/`** and are declared `implements <Port>`, so the compiler rejects a double that drifts from its interface. Stubs for read-only ports are a few lines; stateful ones (an in-memory `FileSystem`, an in-memory repository) are small classes.
2. **Contract tests** in `tests/contract/` are one suite per port, run against every implementation: the in-memory double and the real adapter. `FileSystem` gets one first (atomic `update`, stale `readText`, link-updating `rename`, `trash` failure, `watch` events). A double that passes the same suite as the adapter is trustworthy.
3. **Adapter tests** are the only tests that use the Obsidian stand-in (`tests/support/obsidian.ts`) and the fake vault. Each adapter gets tests for its own behavior; nothing else does.
4. **Unit tests** of a module use doubles of the ports it depends on and import nothing from `infrastructure/`. The behavior-driven structure from the recent test refactor stays: most files build their world in one `setup()`, so switching a file to doubles is mostly a one-place change.
5. **Composition test**: one test builds the composition root against the fake vault and opens a project end to end, so wiring mistakes fail loudly. It is the only unit-level place both worlds meet.

## 7. The boundary test

`tests/build/architecture.test.ts` reads every file under `src/`, extracts its relative imports and external imports with the same line-based approach as `sinks.test.ts`, and asserts the rules in section 4.1 plus the platform rules (no `obsidian`, `react`, `tldraw`, Electron or Node imports outside `infrastructure/` and the composition root).

It starts in Phase 0 with a **baseline**: an explicit list of today's violations, which is long. The test fails in two directions, so the list can only shrink:

- a new violation not on the list fails the test;
- a listed violation that has since been fixed also fails the test, until its line is removed from the baseline.

By the end of Phase 7 the list is empty and the baseline mechanism is deleted. A matching rule for tests (section 6, rule 4) is added once the doubles exist, with its own baseline.

## 8. Phases

Each phase is one or more pull requests. Every phase ends with `npm run typecheck`, `npm run check:svelte`, `npm test` (and the two extra timezones where dates are touched) and `npm run build` green, no behavior change, and a patch bump. "Exit" says what must be true to call the phase done.

### Phase 0: guardrails *(advances G2, G8; size S; risk low)*

1. Add `tests/build/architecture.test.ts` with the baseline (section 7).
2. Add a short "Architecture" section to AGENTS.md: the three levels, the dependency rule, the target layout, and a pointer to this plan.
3. Write the rules for new code now, before the migration finishes: new code follows the target shape and does not add to the baseline.

Exit: the test passes; adding an `obsidian` import to a domain file fails it.

### Phase 1: platform ports and their adapters *(G3, G4, G6; size M; risk medium)*

1. Create `kernel/ports/` with `FileSystem`, `Notifier`, `Clock`, `IdGenerator`. Settle the `FileSystem` shape by reading every current call site, not by trusting the draft in 4.4.
2. Create `infrastructure/obsidian/` with `VaultFileSystem`, `ObsidianNotifier`, `SystemClock`, `UuidGenerator`.
3. Change `ProjectStore`, `StencilStore`, `StoreRegistry`, `discovery.ts`, `trash.ts`, `paths.ts` and `path-taken.ts` to take a `FileSystem` instead of `App`. `trash.ts` and `path-taken.ts` become `FileSystem` concerns.
4. Add `tests/support/doubles/InMemoryFileSystem.ts` and the `FileSystem` contract suite. Port `tests/storage/*` to the double. Keep the existing fake vault for the adapter's own tests.
5. `ProjectState` takes a `Notifier`.

Exit: nothing under `storage/` imports `obsidian`; `tests/storage/` does not import the fake vault.

### Phase 2: composition root and a thin `main.ts` *(G5, G8; size M; risk medium)*

1. Create `composition/compose.ts` and move construction there: `KrokiClient`, `StencilStore`, `StoreRegistry`, trust checks, settings load.
2. Move the command handlers and `addCharacteristic`, `exportReport`, `chooseProject`, `addFolderMenuItem` into `composition/commands.ts`, each taking ports, not `this`.
3. Extract workspace lookup and routing (`findWorkspace`, `openRoute`, `openProject`) into a `WorkspaceNavigator` the commands depend on.
4. Replace `ArchitectCompanionPluginLike` with narrow interfaces (`SettingsStore`, `ProjectRegistry`, `StencilLibrary`, `DiagramRenderer` as they exist at this point). Keep a deprecated shim `WorkspaceHost` built from them.
5. `main.ts` shrinks to the lifecycle: `compose`, register view, commands, setting tab, `onunload`.

Exit: `main.ts` holds no use-case logic and no `new` of an adapter; `tests/main.test.ts` drives the commands through the composition root with doubles.

### Phase 3: split `ProjectStore` by aggregate *(G1, G2, G4, G8; size L; risk high, so it is several PRs)*

Strangler approach: `ProjectStore` stays as a facade that implements each new repository interface and delegates to it, so callers migrate slice by slice (Phase 4) and the facade is deleted at the end.

Order, by how entangled each slice is:

1. **Shared internals first.** Extract from `ProjectStore` into `project/`: the write queue, `readJson`/`updateDoc`, retired-field handling, format checks (`assertKnownFormat`, `requireFormat`), meta and `touchMeta`. Every repository uses these. No behavior change.
2. **Document aggregates** on a generic `DocumentRepository<T>` over that core. About 40 of the 100 methods are `upsertX`/`deleteX`/`moveX` on a JSON collection, so this removes a lot of code. Slices: principles, vision and stakeholders, requirements, quality (items and trade-offs), risks, roadmap (work packages, transitions), governance (reviews, change requests), architecture (blocks, styles, integration pattern). Their rules (`blankX`, normalization) move into each module's `model/`.
3. **Decisions.** ADR files, ID allocation, supersede and release rules, `rewriteDecision`. Its own repository, because the storage is per-file Markdown.
4. **Folder-backed items:** diagrams and sketches. They share folder operations (list, create, rename, move, delete, folder file counts, report inclusion), so extract a `FolderCatalog` first, then the two repositories on it.
5. **Notes last.** It is the most entangled: notes index, wikilinks, moved-note following, linking and unlinking, link candidates. Isolate the index handling as a unit before moving it.
6. **Report inclusion and exports** (`setReportIncluded`, `reportDiagrams`, `reportSketches`, `reportNotes`, `exportExists`, `writeExport`) go to the `report` module's repository.
7. Define `ProjectReader` (`loadAll`, `watch`, `problems`) in `project/` and have `ProjectState` depend on it.
8. ~~Delete the facade when no caller remains.~~ Moved to the end of Phase 4 (decided 2026-12-12): the callers that keep `ProjectStore` alive are the UI modules, and Phase 4 migrates them one at a time, so the facade has no callers only once the last module has moved.

Exit: each repository has unit tests against `InMemoryFileSystem` and the `FileSystem` contract holds for both implementations. Closed 2026-12-12 with parts 1 to 8; `storage/ProjectStore.ts` stays as the facade until the last module in Phase 4 stops using it.

### Phase 4: the UI depends on interfaces *(G3, G4, G6, G8; size L; risk medium)*

One PR per module, in this order: leaf modules first (`principles`, `requirements`, `risks`, `quality`), then the rest (`vision`, `roadmap`, `governance`, `architecture`, `adm`, `decisions`), then the file-backed and cross-cutting ones (`diagrams`, `sketches`, `notes`, `report`, `overview`).

For each module:

1. Screens read their ports from Svelte context and stop using `host.app` and `host.plugin`.
2. Components stop importing `obsidian` directly: `Dialogs`, `ContextMenus`, `Icons`, `MarkdownPreview` and `WorkspaceNavigator` replace the 13 modals' direct use, `setIcon`, `Menu` and `MarkdownRenderer`. The modal classes themselves move into `infrastructure/obsidian/` behind `Dialogs`.
3. The module's tests switch from the real store and fake vault to doubles in the same PR.
4. Remove the module's entries from the boundary baseline.

The deprecated `WorkspaceHost` shim shrinks as modules migrate and is deleted with the last one. `WorkspaceView.ts` (the Obsidian `ItemView`) moves to `infrastructure/obsidian/` as a thin adapter that mounts the shell.

Exit: no `.svelte` file or `screens/` code imports `obsidian`, `storage` or `services`.

### Phase 5: services behind interfaces *(G4, G8; size M; risk medium)*

1. `DiagramRenderer` (render, validate, export, copy) over `HttpClient`; Kroki and Mermaid adapters. `KrokiClient` keeps its cache, limits and trust rules.
2. `PdfRenderer` and `ExternalSaver` for Electron and Node; `SketchRenderer` for the tldraw exports the report uses; `StencilImporter` and `Rasterizer`.
3. `report-export.ts` (248 lines of orchestration) becomes a `report` use case that depends on these ports. This is the clearest case of mixed levels today: it formats domain content and drives PDF windows in the same file.
4. Move `ui/sketches/react/` to `infrastructure/tldraw/`; update the bundle check and `sinks.test.ts` allowlists.
5. Update `docs/security/threat-model.md` paths in the same PRs.

Exit: `src/services/` is empty and deleted; the sinks test allowlists name only `infrastructure/` files.

### Phase 6: re-home to the domain-first layout *(G7; size M, noisy diff; risk low)*

Do this last, so the layout follows seams that are real. It is mostly `git mv` plus mechanical import rewrites, one module per PR, with no logic change in the same PR (reviewers can diff with rename detection).

1. Create the module folders and move each module's `model/`, `ports/` and `screens/` in. Split `types.ts`, `normalize.ts` and `catalog.ts` by subject (section 4.3).
2. Give each module an `index.ts` that exports only what other modules may use; the boundary test enforces importing through it.
3. Mirror the moves under `tests/`.
4. Update AGENTS.md's project-layout section, the README's development notes and the threat model's paths.

Exit: `src/domain/`, `src/storage/`, `src/services/` and `src/ui/` no longer exist.

### Phase 7: close out *(size S)*

1. Delete the baseline mechanism from the boundary test; its list is empty.
2. Add the test-side rule: nothing in `tests/` outside `tests/infrastructure/` imports `src/infrastructure/`.
3. Rewrite AGENTS.md's layout and conventions to describe the final architecture, and add a short "Adding a module" checklist.
4. Review this document and mark it implemented, or record what changed.

## 9. Pull request discipline

- One slice per PR, and never a move together with a behavior change. When code moves, the diff should be renames and import lines.
- Every PR: Conventional Commit title (`refactor:`), patch bump in its own `chore: update version to X.Y.Z` commit, the three local checks plus `npm run build`, and the threat-model line (`Threat model: no impact`, or `updated (IDs)` when it moves a file the model cites).
- A PR that shrinks the baseline says by how much in its description.
- Each merge publishes a release, as it does for every PR here. That is expected, and users see no change.
- If a slice cannot stay behavior-preserving, stop and split it. The existing suite is the safety net; do not edit a test's expectation to make a refactor pass.

Rough size: about 45 PRs (Phase 0: 1; 1: 2–3; 2: 2; 3: 8–10; 4: 14, or fewer if small modules are batched; 5: 4; 6: 14, or fewer if batched; 7: 1). Phases 0 to 2 prove the pattern and can be reviewed before committing to the rest.

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| A repository drops a behavior `ProjectStore` has (write ordering, fields preserved on save, atomic update). | Phase 3 extracts the shared write core first and has every repository use it. Existing store tests move with the code. Add golden-file tests that save and reload a project and compare bytes. |
| The in-memory `FileSystem` behaves differently from Obsidian's. | The contract suite runs against both. Known divergences (stale cache, link-updating rename) are named in the contract. |
| Svelte reactivity regressions (`SvelteSet` in `ProjectState`, stores). | Reactive state stays in `ProjectState`; the ports are plain async interfaces. Component tests already assert rendered behavior. |
| A half-migrated tree is confusing. | Baseline ratchet (section 7) makes the unfinished work visible; the compatibility shim is explicitly deprecated; AGENTS.md says which style applies to new code from Phase 0. |
| Over-abstraction: ports with one implementation and no second consumer. | A port is justified by an I/O boundary or by a test double, not by symmetry. Pure helpers stay plain functions in the kernel. |
| Giant rename PRs are hard to review. | One module per PR in Phase 6, no logic change, and rename detection on. |
| The threat model and `sinks.test.ts` drift from the code as files move. | Both are updated in the same PR as each move; `sinks.test.ts` fails otherwise. |

## 11. Out of scope

- Any change to stored formats, to the Obsidian API surface the plugin targets, or to `minAppVersion`.
- New features, UI changes or style changes (SCSS partials are untouched).
- Replacing Svelte, tldraw, esbuild or Vitest.
- A dependency-injection library or a lint tool.

## 12. Open questions

1. ~~Confirm or override D1 to D6 in section 3.~~ Confirmed as proposed, 2026-12-11.
2. ~~Should `report` and `overview` depend on every other module, or on a read-only `ProjectReader`?~~ Decided 2026-12-11: on `ProjectReader`. It carries the read model they need, and they import no other module.
3. Is `Dialogs` one port or several (confirm, form, picker)? Start with one and split it if a module needs only part of it.
4. Do we keep `ProjectState` as a class in `project/`, or turn it into a store created by the composition root? It is not blocking: the first is the smaller step.

## 13. Progress

- [x] Phase 0: guardrails (`tests/build/architecture.test.ts`, 123 violations in the baseline)
- [x] Phase 1: platform ports and adapters. Ports: `FileSystem`, `LinkResolver`, `FrontMatterEditor`, `Yaml` (bundled as `Vault`) and `Notifier`, with Obsidian adapters in `src/infrastructure/obsidian/`, an `InMemoryFileSystem` and a `RecordingNotifier` double, and a `FileSystem` contract suite. Nothing in `src/storage/` imports `obsidian`, and `ProjectState` takes a `Notifier`. Changed from the plan: `Clock` and `IdGenerator` are not added yet, because no test needs to control time or ids; add them when one does. The `ProjectStore` tests still run over the fake vault through `makeApp().ports`; they move to doubles in Phase 3, when the store is split, rather than being rewritten twice. Baseline: 123 → 111.
- [x] Phase 2: composition root and thin `main.ts`. `src/composition/` holds `compose` (builds the adapters, Kroki client, stencils, store registry, settings), `PluginSettings` (data.json load and save, recent projects, the Kroki trust notice), `commands` (the commands and the folder menu item, taking a deps object, not `this`) and `WorkspaceNavigator` (an interface plus its Obsidian implementation). `Notifier.notify` gained an optional duration. `plugin-contract.ts` defines `SettingsStore`, `ProjectRegistry`, `StencilLibrary` and `DiagramRenderer`; `ArchitectCompanionPluginLike` is their deprecated union, which the workspace view still takes until Phase 4. The commands, the settings tab and the report export already depend on the narrow ones. `main.ts` is the lifecycle plus one-line delegations for the contract.
- [x] Phase 3: split `ProjectStore` (shared internals done: `ProjectCore` and `project-format.ts` in `src/storage/`, not `project/` yet, because the app zone may not import `storage/`; they move with Phase 6. `ProjectStore` reaches them as `this.core` and still reads `core.problemMap` and `core.unreadable` directly in a few places, which step 5 (notes) removes. Document aggregates, part 1 done: `CollectionRepository` over `ProjectCore`, driven by a `CollectionSpec` per list in `src/storage/collections.ts` (validate, prepare, next id, finish, id retirement, custom remove); nine lists use it (principles, requirements, risks, stakeholders, reviews, change requests, work packages, transitions, quality items) and `ProjectStore` delegates to it, 1,323 → 1,190 lines. Part 2 finished the documents: `DocumentRepository` (vision), `QualityRepository` (characteristics and trade-offs), `ArchitectureRepository` (styles, integration pattern, blocks with the format stamp), and `CollectionRepository.move` for ordering; `ProjectStore` is 1,141 lines. The specs stay in `storage/` until each module has its `model/`. Decisions done (part 4): `DecisionRepository` over `ProjectCore` and the `Yaml` port; `ProjectStore` is 1,063 lines. Diagrams and sketches done (part 5): `FolderCatalog` (folders, renaming and moving items; it reaches the notes through a `NoteFolderHooks` seam that the notes repository takes over), `DiagramRepository` and `SketchRepository`; `ProjectStore` is 887 lines. Notes index done (part 6a): `NotesIndexFile` (read, update, resolve, match, name, follow moved notes, drop report entries; `isNoteFile`); `ProjectStore` is 784 lines and `FolderCatalog`'s hooks now call it for the report entries, so only `noteFilesIn` still comes from the store, and the one direct `core.problemMap` use left is the newer-format flag in `loadAll`. Report done (part 7): `ReportRepository` (diagrams, sketches and notes chosen for the report, `exportExists`, `writeExport`) and `export-paths.ts` (`isAllowedExport`, C-1); `ProjectStore` is 580 lines. The threat model's citations of `ProjectStore` for C-1, C-4, C-11 and C-17 were stale after parts 1 to 6 moved that code; this part points them at the new files and adds a change-log row. Notes done (part 6b): `NoteFiles` and `NoteRepository` (`ProjectStore` is 633 lines); `FolderCatalog` still takes `NoteFolderHooks`, now built from `NoteFiles` and `NotesIndexFile` (it stays as the catalog's way of reaching the notes without depending on them). One store test, the overtaken-listing one, moved to the repository's tests because it spies on `listNotes`, which is now the repository's `list`. `ProjectReader` done (part 8): the port is `src/project/ports/ProjectReader.ts` (`root`, `loadAll`, `problems`, `watch`), `ProjectStore` implements it, and `ProjectState` reads and watches through it (its third constructor argument, defaulting to the store) while it still writes through the store; `overview` and `report` already read the loaded snapshot, so their move onto the port is Phase 4. Closed 2026-12-12. Changed from the plan: removing the facade (step 8) is the last step of Phase 4, not part of Phase 3. `ProjectStore` is 580 lines, a facade over the repositories plus project creation, opening and the scaffold.)
- [x] Phase 4: UI on interfaces, per module (started 2026-12-12). Foundation, with Principles as the first module (0.51.19): the `Dialogs` port (`confirm` only so far; the other modals join it as their modules migrate) with `ObsidianDialogs`, `src/ui/ports.ts` (`useNotifier`, `useDialogs`, `uiPortsContext`) provided by `WorkspaceView`, `ProjectState.notifier` made public so the shared `ItemEditor` notifies through it instead of `Notice` (this serves every module's editor), and a `StubDialogs` double. `ItemEditor` and `PrincipleEditor` no longer import `obsidian`, and the composition root builds the dialogs (`Composition.dialogs`, `ArchitectCompanionPluginLike.dialogs`). Principles tests use the doubles; baseline 111 → 109. Done: principles, requirements (0.51.20; same pattern, baseline 108), risks (0.51.21; baseline 107; its delete and missing-item paths gained tests), quality (0.51.22; baseline 103), vision (0.51.23; baseline 102; the stakeholder editor, same pattern, with a new delete-declined case)), roadmap (0.51.24; baseline 100), governance (0.51.25; baseline 98; the review and change-request editors, same pattern, each with a new delete-declined case), architecture (0.51.26; baseline 97). `Dialogs.editBlock` replaces `BlockModal`, which moved to `infrastructure/obsidian/` (same stay-open-while-saving-fails contract as the transition form); the blocks tab confirms a removal through `dialogs.confirm`; `ArchitectureModule`, `BlocksTab` and `GapTab` no longer take `host`. The modal's own tests moved to `tests/infrastructure/obsidian/BlockModal.test.ts`. The blocks and gap tab tests still drive the real dialog through the screen (via `realUiPorts`, a real `ObsidianDialogs` over the fake app); a new `BlockDialogs.test.ts` covers what the tab asks of its dialogs with `StubDialogs`. ADM needed no migration: `AdmModule` only reads the project state and imports no platform code, so it is done as it stands (no PR, no version bump). Decisions (0.51.27; baseline 96): a new `FileOpener` port (`openInNewTab`, `revealInExplorer`) with `ObsidianFileOpener` (it wraps `ui/obsidian-actions.ts` until the notes and report modules, its other callers, migrate), built by the composition root and read with `useFileOpener()`; `DecisionEditor` takes its confirm, notices and file opening from context, with a `RecordingFileOpener` double. Notes turned out to depend on shared pieces, so it is split. Part 11 (0.51.28; baseline 89) is the shared file-list foundation: a `ContextMenus` port (`show(at, entries)`, `ObsidianContextMenus`, `RecordingContextMenus`, `useContextMenus()`), and four more `Dialogs` methods (`moveItem`, `newFolder`, `renameFolder`, `renameItem`) whose modals moved to `infrastructure/obsidian/`. `FileList`, `NotesList` and the folder actions (`openNewFolder`, `openRenameFolder`, `openRenameItem`, `deleteItem`, `deleteFolder`, `moveToFolder`) take them from context or a `{ dialogs, confirmLeave }` argument instead of `host`/`app`, which touches the diagrams, sketches and notes modules. Their flow tests use `realUiPorts`; new tests cover the menu adapter, the four dialogs, and the folder actions against `StubDialogs`. Part 12 (0.51.29; baseline 86) finishes notes: `Dialogs.newNote` and `Dialogs.linkNote` (their modals moved to `infrastructure/obsidian/`), a `MarkdownPreview` port (`render` resolving a release function, `openLink`, `watchFile`; `ObsidianMarkdownPreview`, `RecordingMarkdownPreview`, `useMarkdownPreview()`), and `FileOpener.openToTheRight`. `NotePreview` no longer takes `host`. `ui/obsidian-actions.ts` stays until the report module, its last caller outside the adapter, migrates. Overview and report (0.51.30; baseline 80) go together, since the Overview starts the export: the export flow (`openExportReport`) is wiring of services, the vault and sketch renderers, so it moved to `composition/` unchanged and the screens reach it through a `ReportExporter` port (`open()`, for the project the workspace shows; `ObsidianReportExporter`, `RecordingReportExporter`, `useReportExporter()`); the `ExportReportModal` and `EditDetailsModal` moved to `infrastructure/obsidian/`, the latter behind `Dialogs.editDetails`. `Overview` no longer takes `host`: it reads dialogs, settings (`rememberProject`) and the exporter from context. The flow's own tests moved to `tests/composition/`. Diagrams is split in three, since it also needs the services behind interfaces (Phase 5) and the largest editor yet. Part 14 (0.51.31; baseline 68) takes the CodeMirror source editor out of the UI: a `SourceEditors` port (`create(parent, { text, type, onchange })` returning a `SourceEditor` with `setText`, `markErrorLine`, `goToLine`, `destroy`; the `ClaimedKey` and `ClaimKeys` types live in the port) with `ObsidianSourceEditors` (CodeMirror plus Obsidian's key claims), read by `SourceEditor.svelte` through `useSourceEditors()`. `source-editor.ts`, `completions.ts` and `syntax.ts` moved to `infrastructure/codemirror/` and `claim-keys.ts` to `infrastructure/obsidian/`, with their tests. `SourceEditor.svelte` no longer takes `app`. A `RecordingSourceEditors` double drives a new screen test. Part 15 (0.51.32; baseline 63) finishes the diagram screens' platform use: `Dialogs.newDiagram` and `Dialogs.exportDiagram` (their modals moved to `infrastructure/obsidian/`; `DiagramExportFormat` and `ExportDestination` are declared in the port, since a port may not import `services/`), a `SettingsPage` port (`open()`, `useSettingsPage()`), and `useDiagramRenderer()` over the existing `DiagramRenderer` contract for the Kroki client. `DiagramPreview` draws Mermaid through `MarkdownPreview.render` (its release function replaces the Obsidian `Component`) and shows its copy menu through `ContextMenus`, and no longer takes `host`; `DiagramEditor` notifies, confirms and reads settings through ports; `DiagramsModule` creates diagrams through the dialog. What diagrams still imports from `services/` (copy, export, check, kroki, mermaid, save-outside) is Phase 5. The preview, editor and module flow tests use `realUiPorts` (now taking the plugin for the renderer and settings); `DiagramDialogs.test.ts` covers what the editor and module ask of their dialogs with `StubDialogs`. Part 16 (0.51.34; baseline 48) puts the sketch canvas behind a port and moves the tldraw island out of the UI: `src/ui/sketches/react/` and `apply-snapshot.ts` became `src/infrastructure/tldraw/` (the step this plan listed as Phase 4 item 4; the bundle check and `sinks.test.ts` needed no change, since both match by package), the `SketchCanvases` port (`src/kernel/ports/SketchCanvas.ts`) declares the island's types (`SketchIsland`, `SketchCanvasProps`, `MountStencilPanel`, `SketchMenuActions`) and `mount(el, props)`, and `TldrawSketchCanvases` wraps `mountSketch` and follows Obsidian's theme, so `SketchHost` no longer takes `app` or imports `obsidian`. `UiPorts.sketchCanvases` / `useSketchCanvases()`; `RecordingSketchCanvases` is the test double. The hidden report export (`render-sketch-svg.ts`) still calls `mountSketch` from the composition root. Part 17 (0.51.35; baseline 41) finishes the platform use in the sketch screens: `Dialogs.newSketch`, `exportSketch`, `chooseStencilImportMode`, `nameStencil` and `pickStencilGroup` replace the four modals (moved to `infrastructure/obsidian/`, with a new `ExportSketchModal` over the shared `ExportFormatModal`; the import-mode types are declared in the port). `SketchEditor` and `StencilPanel` notify, confirm and read the licence key through ports, and `SketchEditorModel` takes a `notify` option instead of using `Notice`. `StencilPanel` is mounted by `SketchEditor` outside the component tree, so the editor hands it its own contexts (`getAllContexts()`). Sketches still imports `services/save-outside`, `services/stencil-import` and `StencilStore` (Phase 5), and the editor still takes `host` for the navigation guard and the stencil store. `SketchDialogs.test.ts` covers what the screens ask of `StubDialogs`; the modals' adapter cases are in `ObsidianSketchDialogs.test.ts`. Part 18 (0.51.36; baseline 32) empties `src/ui/modals/`: the shared modals (`ConfirmModal`, `FormModal`, `ExportFormatModal`, `FolderSuggestModal`, `ProjectSuggestModal`, `InitProjectModal`, `NewProjectModal`) and the form helpers (`folder-field`, the Setting-based `fieldHelp` as `field-help.ts`, `addDestinationSetting` as `destination-setting.ts`) moved to `infrastructure/obsidian/`. `Dialogs.newProject` and `Dialogs.initProject` let `Welcome` start a project without importing a modal (the folder choice for "Initialize a folder" is part of the second). `confirmDiscard` became `ui/confirm-discard.ts` over `Dialogs.confirm` (the workspace view uses `plugin.dialogs`), the settings tab confirms the Kroki host through `plugin.dialogs`, and `saveOutsideVault` became `ui/save-outside-vault.ts`, notifying through a `Notifier` instead of `Notice`. `ui/components/help.ts` keeps `addHelpIcon` and `describeField` (they need Obsidian's icons and tooltips, so they wait for the icons port with `Icon` and `MenuBar`). Part 19 (0.51.37; baseline 28) is that port: `Icons` (`setIcon`, `setTooltip`; `obsidianIcons`, `UiPorts.icons`, `useIcons()`, a `RecordingIcons` double), used by `Icon.svelte`, `FieldLabel` and `addHelpIcon(icons, …)` (the modals pass `obsidianIcons`); a screen with no icons provided just draws none. `ContextMenus.show` now takes separators, `disabled` and `checked` entries, an optional icon and an `onhide` callback, so `MenuBar` shows its menus through it instead of `Menu`. `AutosaveFile` takes a `notify` option instead of using `Notice` (both editor models pass the notifier). Shared tests render screens with a `RecordingIcons` by default. Part 20 (0.51.38; baseline 22) puts the project's files behind a port: `ProjectData` (`src/project/ports/ProjectData.ts`) extends `ProjectReader` with every read and write the screens make (documents, diagrams, sketches, notes, folders, report inclusion and exports), and declares `FolderModule` and `ReportNote`, which the storage layer now imports from it. `ProjectStore` implements it. `ProjectState.store`, the item editor, the folder actions, `AutosaveFile`, the report export service and the plugin contract (`acquireStore`/`releaseStore`) name the port; `NOT_A_PROJECT` moved to `domain/project-errors.ts` so the workspace view can recognise it without importing storage. `ProjectStore` itself, with its static `open`/`create`/`initialize`, is now reached only by the composition root (`StoreRegistry`, `main.ts`); the facade comes apart in Phase 5. Part 21 (0.51.40; baseline 17) moves the Obsidian-facing pieces out of `ui/`: `WorkspaceView` (the `ItemView` that mounts the UI) and `obsidian-actions` became `infrastructure/obsidian/WorkspaceView.ts` and `obsidian-actions.ts`, and `WorkspaceHost` lost its `app` (the only user, `Welcome`, now asks `plugin.projectExists(path)`, backed by `isProject` in `storage/discovery.ts`). `host.guard`, `confirmLeave`, `setProject` and `persist` remain, and so do `host.plugin` (Welcome's recent-project calls, the sketch editor's stencil store) and the `plugin-contract` imports of `services/kroki` and `StencilStore`; part 22 replaces the guard and navigation with ports and removes the shim. This is the first part checked by the end-to-end tests (`npm run test:e2e`); `workspace.spec.ts` covers the tab title, the remembered route, switching project away from unsaved edits, and the Welcome screen's missing-folder row. Part 22 (0.51.41; baseline 17) removes the `WorkspaceHost` shim: `ui/host.ts` became `ui/routes.ts` (just the module ids and `Route`), the tab's guard, `confirmLeave`, `setProject` and `persist` are a `WorkspaceControls` context (`ui/workspace.ts`, `useWorkspace`), and the project registry and stencil library are `useProjects` and `useStencils` ports. No screen takes a `host` prop any more. `guarded-editors.spec.ts` checks every guarded editor asks before leaving. Part 23 (0.51.42; baseline 11) finishes the Phase 4 boundary work outside `services/*`: the settings tab moved to `infrastructure/obsidian/SettingsTab.ts`; `plugin-contract` now names two ports instead of concrete classes, `kernel/ports/Kroki` (which `KrokiClient` implements) and `kernel/ports/Stencils` (which `StencilStore` implements, and which now owns `NewStencil`); and `StencilPanel`, `validate-format` and the diagram services take those ports. A `settings.spec.ts` end-to-end spec opens the tab in Obsidian. What remains in the baseline is Phase 5: the diagram, report and save-outside services and their `obsidian` imports. **Phase 5 part 24 (0.51.43; baseline 3)** puts the diagram operations and the save dialog behind ports. `kernel/ports/DiagramTools` (check, export, copy) is implemented by `infrastructure/obsidian/ObsidianDiagramTools`, which now holds `diagram-check`, `diagram-export`, `diagram-copy` and `mermaid`; `kernel/ports/ExternalSaver` names the Save-dialog function, and `external-saver.ts` (the Electron and Node `fs` code, C-19) moved to infrastructure with its sinks-test allowlist entry. Screens read both through `useDiagramTools` and `useSaveOutside`. `mermaidMarkdown` and `diagramExportPath` are pure, so they moved to `domain/`. Three baseline entries remain: `StencilPanel -> stencil-import`, and `kroki` and `report-export` importing `obsidian`. **Part 25 (0.51.45; baseline 2)** moves the Kroki client and its host-trust store to `infrastructure/obsidian/kroki.ts` and `kroki-trust.ts` (the only `requestUrl` user, so the sinks allowlist and the threat model's C-12 paths follow); the `Kroki` port from part 23 is unchanged. **Part 26 (0.51.46; baseline 2)** puts PDF printing behind `kernel/ports/PdfRenderer` (`fits`, `render`): `services/pdf.ts` moved to `infrastructure/obsidian/pdf.ts` (`resolvePdfRenderer`, null where Electron has no `BrowserWindow`), the report export asks the port whether each budget stage fits, so the URL limit stays with the renderer, and `PDF_TOO_LARGE` is in `domain/report.ts`; `RecordingPdfRenderer` is the double. **Part 27 (0.51.47; baseline 1)** makes the report export a use case over ports: `report-export.ts` and `note-report.ts` moved from `services/` to `src/report/`, with `ReportProject`, `LinkedFiles`, `MermaidRenderer` and `SketchRenderer` in `report/ports/` (adapters: `infrastructure/obsidian/linked-files.ts`, `obsidianMermaid`, `infrastructure/tldraw/sketch-renderer.ts`), and its tests run on doubles. Left: `StencilPanel -> stencil-import`. **Part 28 (0.51.48; baseline 0)** removes that last entry: `stencil-import.ts` moved from `services/` to `src/sketches/`, and choosing files and parsing an SVG sit behind `sketches/ports/StencilFiles` (`infrastructure/obsidian/stencil-files.ts`, read with `useStencilFiles()`; `StubStencilFiles` is the double). The unused `importLibraryFile` went with it. **Part 29 (0.51.49; baseline 0)** moves `rasterize.ts` to `infrastructure/obsidian/`. The `Rasterizer` port this plan listed is not needed: its only callers are the diagram copy and export and the stencil files adapters, so no module depends on it. `Dialogs.editTransition` replaces `TransitionModal`, which moved to `infrastructure/obsidian/` (the form stays open while `onsubmit` resolves false); `StubDialogs.transitionForms` lets a test press the form's button by calling `onsubmit`. The modal's own flow tests moved to `tests/infrastructure/obsidian/TransitionModal.test.ts`. `Dialogs.pickCharacteristic` replaces `AddCharacteristicModal`, which moved with `CharacteristicSuggest` into `infrastructure/obsidian/` (the modal now calls `onadd` before it closes, and takes an `ondismiss`, so the dialog can resolve null); the add-command and the module both await it. `UiPorts.settings` (`useSettings()`) replaces `host.plugin.settings` for the collapsed trade-offs. The modal's own UI tests moved to `tests/infrastructure/obsidian/AddCharacteristicModal.test.ts`; the module tests use `StubDialogs`.
- [x] Phase 5: services behind interfaces. Parts 24 to 30; the notes on parts 24 to 29 are under Phase 4 above. Part 30 (0.51.50) moves `tldraw-css.ts` to `infrastructure/tldraw/`, so `src/services/` is gone and the boundary test no longer treats it as an adapter folder.
- [ ] Phase 6: domain-first layout. The parts still to merge are listed in `docs/superpowers/progress/parts.json` (`pending`). Part 31 (0.51.51) moves principles to `src/principles/{model,screens}` with an `index.ts`, and moves the shared value readers to `kernel/`. The boundary test now keeps a published module private: screens and the shell import its index; pure code and adapters may also read its `model/` and `ports/`, as rule 1 allows model code to. Part 32 (0.51.52) moves the eight shared helpers from `domain/` to `kernel/`.
- [ ] Phase 7: close out
