# Agent Instructions

Architect Companion is an Obsidian plugin (TypeScript + Svelte 5, bundled with esbuild, tested with Vitest). It is desktop-only. Its own code makes no network requests except to the Kroki server, and only when the user has enabled it and confirmed that server on this device; tldraw makes one license request, and the Notes preview loads remote content that a note itself references, as Obsidian's reading view does (see README, Network use, and the threat model).

## Branches, commits and pull requests

- The default branch is `master` (not `main`). Open pull requests against `master`.
- Do all work on a feature branch, never directly on `master`.
- Use [Conventional Commits](https://www.conventionalcommits.org/) prefixes in commit messages and PR titles, matching the existing history: `feat:`, `fix:`, `chore:`, `docs:`, `ci:`, `refactor:`, `test:`. Use `chore(deps)` / `chore(deps-dev)` for dependency changes.
- End every PR description with one line on the threat model: `Threat model: no impact` or `Threat model: updated (IDs)`. See [Security](#security-sensitive-changes).
- Every PR includes the version bump described below, unless it only touches installation scripts or CI pipeline definitions.

## Versioning

This plugin follows [Semantic Versioning](https://semver.org/). Every pull request that changes the plugin must bump the version, with two exceptions:

- Changes that only touch installation scripts (`scripts/install.*`, `scripts/uninstall.*`).
- Changes that only touch CI pipeline definitions (`.github/workflows/`).

Documentation-only changes, source changes, test changes, style changes, and dependency changes all require a bump.

### Choosing the bump level

| Level | When to use | Examples |
| --- | --- | --- |
| **major** | Major releases, especially backwards-incompatible changes. | Removing or renaming a setting without migration, changing the shape of stored settings in `data.json`, raising `minAppVersion` in a way that drops support for older Obsidian versions. |
| **minor** | New features or functionality changes. | A new command, view or setting, a change to how an existing command behaves. |
| **patch** | Dependency upgrades, and bug fixes that do not change behavior. | Bumping `svelte`, fixing a crash or rendering glitch, refactors with no user-visible change, documentation-only changes. |

If a PR mixes kinds of change, use the highest level that applies. When unsure between two levels, pick the higher one. Say which level you chose, and why, in the PR description.

### Files that carry the version

The version lives in four files, and they must always agree:

- `package.json`
- `package-lock.json` (both the top-level `version` and `packages[""].version`)
- `manifest.json` (this is what Obsidian reads, and what the release workflow publishes)
- `versions.json` (maps plugin version to minimum Obsidian version; `version-bump.mjs` only adds an entry when `minAppVersion` is not already listed)

Do not edit these by hand. Use the steps below so they stay in sync.

### Procedure

1. Decide the level (`major`, `minor` or `patch`) using the table above.
2. Run the three steps from the repository root:

   ```bash
   npm version <major|minor|patch> --no-git-tag-version
   node version-bump.mjs
   npm install
   ```

   `npm version` updates `package.json`, `version-bump.mjs` copies the new version into `manifest.json` and `versions.json`, and `npm install` syncs `package-lock.json`.

   `npm run release -- <major|minor|patch>` (`scripts/release.sh`) runs the same steps and then creates a commit itself. Prefer the manual steps above when the commit message must follow other conventions (for example, attribution lines), or when the version bump should be part of an existing commit.
3. Check `git diff`: only version lines should change in `package.json`, `package-lock.json` and `manifest.json`, plus at most one new line in `versions.json`. If `npm install` changed dependency versions, revert those changes.

   CI and the release workflow use the Node version pinned in `.nvmrc` (24, which ships npm 11). If your local npm differs and the lockfile diff shows changes that are not version lines, run the install with npm 11 instead (`npx -y npm@11 install`), or restore `package-lock.json` from `master` and edit only its two version lines.
4. Commit the bump on the PR branch, either in the feature commit or as a separate `chore: update version to X.Y.Z` commit.
5. Do not create git tags or GitHub releases by hand.

### Dependabot pull requests

Dependabot opens weekly npm and GitHub Actions upgrade PRs (`.github/dependabot.yml`). Do not merge them unbumped and follow up with a separate "update version" PR or commit afterwards. The version bump belongs on the Dependabot PR's own branch, so the upgrade and its release go out together.

- **npm dependency upgrades** (`package.json` / `package-lock.json`, including dev dependencies) are a **patch** bump, per the rules above. Add the bump to the Dependabot branch before the PR is merged.
- **GitHub Actions upgrades** only change `.github/workflows/`, which is exempt from versioning. Do not bump them.
- If an upgrade changes the plugin's behavior (for example, a new major version of `svelte` alters how components render), treat it as the level that behavior change deserves (usually **minor**) rather than patch, and say why in the PR.

To add the bump to a Dependabot PR:

1. Check out the Dependabot branch (`dependabot/npm_and_yarn/...`) and make sure it is up to date with `master` by **merging** `master` into it. Never rebase, amend or force-push it.
2. Run the [procedure](#procedure) above with `patch`. `npm install` must not change any dependency versions beyond what Dependabot already changed; if it does, revert that part of the diff.
3. Commit with `chore: update version to X.Y.Z` and push to the same branch. Pushing to a Dependabot branch makes Dependabot stop updating it itself; if it later needs a refresh, merge `master` in manually, or comment `@dependabot recreate` and redo the bump on the new branch.
4. Recent PRs have been squash-merged (linear history, titles ending in `(#NN)`), so the extra commit collapses into the single `chore(deps...)` commit on `master`. Make sure the squashed commit title still describes the dependency change, not the bump.

Several Dependabot PRs open at the same time will conflict on the version lines in `package.json`, `package-lock.json` and `manifest.json` as each one merges. When that happens, merge `master` into the branch, resolve the conflict by taking `master`'s version, and re-run the procedure so the bump is applied on top of the newest version. Never hand-pick a version number to resolve it.

### Releases

The `Release` workflow (`.github/workflows/release.yml`) runs when `manifest.json` changes on `master`. It builds the plugin and creates a GitHub release named after the `manifest.json` version (attaching `main.js`, `manifest.json` and `styles.css`, which the build compiles from `src/styles/`), skipping the step if that release already exists. Merging a PR with a version bump therefore publishes a release, so make sure the bump is correct before merge, and bump once per PR rather than once per commit.

## Handling Dependabot pull requests

Agents asked to process Dependabot PRs have the autonomy to **merge them without asking for further approval** once every condition below is met. Human supervision is only needed when a change is backwards incompatible or needs a human-driven decision; see [When to stop and ask](#when-to-stop-and-ask).

### Conditions for merging on your own

Merge a Dependabot PR (squash, as for every PR here) only when **all** of these are true:

1. The upgrade is backwards compatible and needs no decision from a person (see below).
2. The version bump is on the PR's own branch (see [Dependabot pull requests](#dependabot-pull-requests) under Versioning). GitHub Actions upgrades that only touch `.github/workflows/` are exempt.
3. The checks in [Checks before pushing](#checks-before-pushing) pass locally from a clean install (`rm -rf node_modules && npm ci`).
4. **Every** CI check is green on the PR's current head commit: `Typecheck`, `Test` and `Build`, plus both CodeQL analyses (`Analyze (javascript-typescript)` and `Analyze (actions)`). Never merge on pending or red checks, and never skip, disable or loosen a test or type check to get green.
5. The PR is mergeable (no conflicts) and has no unresolved review comments.

### Working through several PRs

- Take them **one at a time**, lowest risk first (patch and minor dev dependencies, then runtime dependencies, then anything larger). Every merge changes `master` and its version, so the next PR needs `master` merged into it and a fresh bump (the next patch version) on top. Do not open several in parallel.
- For each PR: check out its Dependabot branch, merge `origin/master` into it (never rebase, amend or force-push), run `npm ci`, apply the patch bump, run the local checks, commit `chore: update version to X.Y.Z`, push to the same branch, wait for CI, then merge.
- Squash-merge with a title that describes the dependency change, ending in the PR number, for example `chore(deps-dev): bump vitest from 5.1.0 to 5.1.1 (#50)`. Do not use the version bump as the title.
- Each merge changes `manifest.json` on `master`, so the Release workflow publishes a release per merged PR. That is expected.
- Afterwards, report what was merged (and anything that was not, with the reason).

### Things that go wrong, and what to do

- **Dependabot rewrote its branch.** When `master` moves, Dependabot rebases and force-pushes its branch, so your push is rejected as non-fast-forward. Do not force-push, and do not merge the old history. Fetch the branch, reset your local copy of it to the new remote branch (your unpushed commits are the only thing you discard), and re-apply the version bump and any extra changes on top.
- **Packages that must move together.** Some packages are pinned to each other: `vitest` and `@vitest/coverage-v8` must have identical versions, and `svelte`, `@sveltejs/vite-plugin-svelte`, `vite` and `esbuild-svelte` constrain each other through peer dependencies. When `npm ci` fails with an `ERESOLVE` peer dependency conflict, bump the partner in the same PR rather than leaving CI red. A version-locked pair moving together is not a reason to stop.
- **npm crashes or rewrites the lockfile unexpectedly.** Use the Node version from `.nvmrc` (npm 11), or run the install with `npx -y npm@11 install`, starting from `master`'s `package.json` and `package-lock.json` if Dependabot's lockfile is inconsistent, then confirm with a clean `npm ci`. Do not delete the lockfile and regenerate it from scratch, which drifts unrelated packages.
- **Lockfile noise.** Dependabot's lockfile can differ from `master`'s in ways that are not version changes. That is fine. Do compare which packages changed versions: only the upgraded package, its version-locked partners and their own transitive dependencies should move.
- **Red CI that is not the upgrade's fault.** Show it is red on `master` too, or fix the root cause. Re-run a job at most once. Do not merge around it.

### When to stop and ask

Leave the PR open and ask the repository owner when any of these apply:

- **Backwards incompatible.** A major version upgrade that has breaking changes, an upgrade that needs source or configuration changes to keep the plugin working or behaving the same, an upgrade that changes what users see or what is stored, or one that would raise `minAppVersion` or drop support for an Obsidian version the plugin still supports (for example, a new `obsidian` typings release that needs APIs newer than `minAppVersion`).
- **A human decision is needed.** More than one reasonable way to resolve a conflict, a dependency that is deprecated, abandoned or has changed owner, a license change, or a choice between upgrading and pinning or replacing a package.
- **Security-sensitive.** Anything covered by [Security-sensitive changes](#security-sensitive-changes), including a new dependency with install scripts or native code, a dependency bundled into `main.js` that parses or generates note content or touches the DOM, and any change to `.github/workflows/`, `esbuild.config.mjs`, `.github/dependabot.yml` or `scripts/` beyond the upgrade itself.
- **You cannot get it green** without changing behavior, tests or configuration in a way you are not sure is right.

Say what you found and what the options are. Do not merge in the meantime.

## Checks before pushing

CI (`.github/workflows/ci.yml`) runs three jobs on every PR, and all must pass: `Typecheck`, `Test` and `Build`. GitHub's CodeQL code scanning also runs two analyses on each PR (`Analyze (javascript-typescript)` and `Analyze (actions)`); they are not defined in `.github/workflows/`, so they can't be run locally, but they must be green too. Run the three jobs locally first (`npm ci` or `npm install` if `node_modules/` is missing):

```bash
npm run typecheck
npm test
npm run build
```

`npm run typecheck` also type-checks `e2e/`. The end-to-end tests (`npm run test:e2e`) are not part of CI; run them locally before pushing a change that touches the UI (see `docs/testing/e2e.md`).

There is no linter. `npm run build` type-checks and then bundles with esbuild, and `npm run test:coverage` produces a coverage report if you want one. Do not commit build output (`main.js`, `styles.css`) or `coverage/`.

CI only runs the tests in the runner's default timezone. When a change touches dates, times, or anything derived from `new Date()`, also run the tests in a couple of other zones:

```bash
TZ=America/Los_Angeles npm test
TZ=Pacific/Auckland npm test
```

## Architecture

The code is moving to a ports-and-adapters architecture, one small pull request at a time. The plan, its decisions and its progress are in `docs/superpowers/plans/2026-12-09-ports-and-adapters-migration.md`. Until it is done, the layout below describes today's code; new code follows these rules.

- **Levels.** The shell (`main.ts`, the composition root, the workspace) depends on the domain modules; modules depend on the kernel and on ports; adapters in `src/infrastructure/` implement ports, and only the composition root (`main.ts`, `src/composition/`) creates them.
- **Platform code stays in adapters.** Only `src/infrastructure/` and the composition root import `obsidian`, `electron`, `react`, `tldraw`, `@codemirror/*` or Node. Pure code (`domain/`, `kernel/`, any `model/`) imports nothing outside pure code, and `ports/` folders hold types only.
- **Depend on interfaces.** Code outside the composition root does not import a concrete adapter; `storage/` counts as an adapter until it is gone. Take a port as a constructor parameter, or read it from Svelte context in components.
- **`overview` and `report` read through `ProjectReader`**, not by importing other modules.
- **Enforced by `tests/build/architecture.test.ts`.** Its baseline (`architecture-baseline.json`) lists the violations that existed when the rules came in, and it may only shrink: never add a line to it. When a change removes a violation, delete its line in the same PR (the test fails until you do).
- In tests, use doubles that implement the port the unit depends on; do not import adapters or the composition root. Pure domain code and types may be imported.

## Project layout and conventions

- `src/main.ts` is the plugin entry point: the lifecycle (register the view, ribbon icon, commands, folder menu and settings tab). `src/composition/` is the composition root: `compose.ts` builds the adapters, `PluginSettings.ts` loads and saves data.json, `commands.ts` holds the commands and the folder menu item, and `WorkspaceNavigator.ts` routes within the workspace tab. `src/settings.ts` holds settings (recent projects, validated on load) and `src/plugin-contract.ts` holds the interfaces the UI sees instead of the plugin class (`SettingsStore`, `ProjectRegistry`, `StencilLibrary`, `DiagramRenderer`; take the narrowest one).
- **Domain modules** (Phase 6, one at a time; `src/principles/` is the first and the pattern): `<module>/model/` holds its types, rules and normalizers (pure), `<module>/screens/` its Svelte UI, `<module>/ports/` the interfaces it needs, and `<module>/index.ts` what other modules may use. A folder with an `index.ts` is private otherwise: screens and the shell import its index, pure code and adapters may also read its `model/` and `ports/` (the boundary test enforces this). Shared pure helpers are in `src/kernel/` (`collections.ts`, `encoding.ts`, `errors.ts`, `folders.ts`, `json-text.ts`, `markdown.ts`, `preserve.ts`, `slug.ts`, `normalize-path.ts`, `read-values.ts`, `item-link.ts`); it imports nothing above it. Tests mirror the module under `tests/<module>/`.
- `src/domain/` is pure TypeScript ported from the original Architect Companion app: types, normalizers, the ADR format (`adr.ts`), the TOGAF ADM phases (`adm.ts`), links between items (`links.ts`), stakeholders and the vision (`stakeholders.ts`, `vision.ts`), baseline, target and gaps (`gaps.ts`), work packages and transitions (`roadmap.ts`), the ADM view's rows (`adm-view.ts`), the layers of a sketch (`sketch-layers.ts`), and the catalog, checks, risks, traceability and health logic. **It must not import from `obsidian`, `svelte` or the DOM**; YAML parsing is passed in as a function. Keep ported behavior identical: projects created by the app must load unchanged.
- `src/storage/` reads and writes a project folder through the vault only (never `fs` or `vault.adapter`). `paths.ts` builds every path and keeps it inside the project root; `ProjectStore.ts` is the only writer, over `ProjectCore.ts` (the write queue, the guarded JSON reads and writes, architect.json and its format checks; `project-format.ts` holds their pure helpers; `CollectionRepository.ts` saves and deletes the items of a JSON list from a `CollectionSpec` in `collections.ts`, which holds each list's rules: principles, requirements, risks, stakeholders, reviews, change requests, work packages, transitions and quality items; `DocumentRepository.ts` is a whole document such as the vision, `QualityRepository.ts` the characteristics and trade-offs, `ArchitectureRepository.ts` the styles and blocks, `DecisionRepository.ts` the decision files: numbering, supersede links, delete; `FolderCatalog.ts` the user's folders under diagrams, sketches and notes and renaming or moving items in them, with `DiagramRepository.ts` and `SketchRepository.ts` on top; `NotesIndexFile.ts` the notes index: reading and updating its frontmatter, resolving its wikilinks, following moved notes; `NoteFiles.ts` and `NoteRepository.ts` the notes themselves: list, read, create, rename, move, delete, link, unlink, report choice, link candidates; `ReportRepository.ts` what goes into the report: the diagrams, sketches and notes chosen for it, and the export files it writes, with the allow-list of export locations in `export-paths.ts`); `discovery.ts` finds projects (folders containing `architect.json`). Nothing in `src/storage/` imports `obsidian`: it reaches the vault through the ports in `src/kernel/ports/` (`FileSystem`, `LinkResolver`, `FrontMatterEditor`, `Yaml`, bundled as `Vault`), whose Obsidian adapters are in `src/infrastructure/obsidian/` (`obsidianVault(app)` builds them; `main.ts` does, once). Pure path normalization is `src/kernel/normalize-path.ts`, not Obsidian's. UI code creates projects through the plugin (`createProject`, `initializeProject`), not `ProjectStore`.
- **Platform rules:** `requestUrl` only in `src/infrastructure/obsidian/kroki.ts`; Electron only in `src/infrastructure/obsidian/pdf.ts` and `src/infrastructure/obsidian/external-saver.ts`; Node's `fs` only in `src/infrastructure/obsidian/external-saver.ts` (it writes the one path the system Save dialog returns, C-19); Kroki output is shown only as `<img>` data URLs.
- `src/report/` builds the exported report: `report-export.ts` (the note, the PDF and the portable file) and `note-report.ts` (a note's embeds) work only through ports, its own in `report/ports/` (`ReportProject`, `LinkedFiles`, `MermaidRenderer`, `SketchRenderer`) and `Kroki` and `PdfRenderer` from the kernel. `composition/export-report.ts` builds the adapters and passes them in.
- `src/sketches/` reads picked stencil files: `stencil-import.ts` (size checks and the library and SVG conversions) works through `sketches/ports/StencilFiles` (pick files, measure an SVG), whose adapter is `infrastructure/obsidian/stencil-files.ts`; `StencilPanel` reads it with `useStencilFiles()`.
- `src/ui/` holds the Svelte 5 UI. `WorkspaceView.ts` (in `src/infrastructure/obsidian/`, since it is the Obsidian `ItemView`) is the single view per project; `ProjectShell.svelte` hosts the module nav; each module lives in its own folder (`overview/`, `adm/`, `vision/`, `decisions/`, `requirements/`, `quality/`, `risks/`, `architecture/`, `roadmap/`, `governance/`, `diagrams/`, `report/`, `sketches/`). Shared state is `ProjectState` (`state.ts`), which reads the project through a `ProjectReader` (`src/project/ports/ProjectReader.ts`: `loadAll`, `problems`, `watch`; `ProjectStore` implements it, and tests can pass a `StubProjectReader`; the screens write through `ProjectData` in `src/project/ports/ProjectData.ts`, which extends it with the documents, diagrams, sketches, notes and folders, so `ProjectState.store` and the editors name the port, not `ProjectStore`), reloads on vault events and reports a failed action through the plugin's `Notifier` port (`src/kernel/ports/Notifier.ts`; tests pass a `RecordingNotifier` double). Dialogs are Obsidian `Modal`s in `src/infrastructure/obsidian/` (`FormModal` is their base class; `field-help.ts`, `folder-field.ts` and `destination-setting.ts` build their rows). A migrated screen gets the platform through Svelte context (`src/ui/ports.ts`: `useNotifier()`, `useDialogs()`, `useSettings()`, `useFileOpener()`, `useContextMenus()`, `useMarkdownPreview()`, `useReportExporter()`, `useSourceEditors()`, `useDiagramRenderer()`, `useSettingsPage()`, `useIcons()`; `WorkspaceView` provides them, tests pass `uiPortsContext({ notifier, dialogs })` with `RecordingNotifier` and `StubDialogs`) and imports nothing from `obsidian`; Principles is the first.
  - **Sketches:** `src/ui/sketches/` holds the Svelte side (`SketchesModule`, `SketchHost`, `SketchEditor`, `StencilPanel`, `sketch-editor.ts` and the `SketchEditorModel`; the four sketch dialogs are `Dialogs` methods: `newSketch`, `exportSketch`, `chooseStencilImportMode`, `nameStencil` and `pickStencilGroup`, with their modals in `src/infrastructure/obsidian/`). `src/infrastructure/tldraw/` is the only place React and tldraw live (`SketchCanvas.tsx`, `mountSketch.tsx`, `Stencils.tsx`, `Layers.tsx`, `layer-controller.ts`, `assets.ts`, and `apply-snapshot.ts`, which sanitises and loads snapshots without importing tldraw). `react`, `react-dom`, `tldraw` and `@tldraw/*` may be imported only under `src/infrastructure/tldraw/`. Svelte reaches the canvas only through the `SketchCanvases` port (`src/kernel/ports/SketchCanvas.ts`, read with `useSketchCanvases()`), whose adapter `TldrawSketchCanvases` wraps `mountSketch` and follows Obsidian's theme; the port also declares the island's types (`SketchIsland`, `SketchCanvasProps`, `MountStencilPanel`, `SketchMenuActions`). The stencil button and panel container live inside tldraw (`Stencils.tsx`); the panel itself stays Svelte (`StencilPanel.svelte`), which `SketchEditor` mounts into that container. Layers (`Layers.tsx` for the button and panel, `layer-controller.ts` for the editor side) keep their data in `page.meta.layers` and `shape.meta.layerId`; the rules are pure, in `domain/sketch-layers.ts`. Files must not differ only in case (`Layers.tsx` and `layers.ts` collide on macOS). `scripts/check-bundle.mjs` runs after every production build.
  - **Links between items:** new item types store `links: { kind, id }[]`, resolved by `domain/links.ts` and edited with `components/LinksField.svelte`. Older fields (`adrIds`, `linkedCharacteristics`) stay as they are.
  - **Shared editor:** `components/item-editor.ts` (`ItemEditor<T>`) is the shared editor controller. New editors must use it, not reimplement the conflict logic.
  - **Unsaved changes:** editors register with the view's `NavigationGuard` (`src/ui/navigation-guard.ts`), and every navigation path asks `host.confirmLeave()` before replacing the content. New editors built on `ItemEditor` get this by passing `guard: host.guard`, and the back button must call `editor.leave()`, not `close()`.
  - **Writes:** module JSON is written only through `ProjectStore.updateDoc`-based methods. These re-read the file inside `vault.process` and change one item, and all mutating store methods are serialized. A save keeps fields this version does not know (`kernel/preserve.ts`): when you remove a stored field, add it to `RETIRED_FIELDS` in `ProjectStore.ts`, and when you change data in a way older versions would misread, raise `SCHEMA_VERSION` (projects in a newer format are read-only). Stamp a project with the new number only when it uses the new data, through `ProjectStore.requireFormat` before the write, so projects that never use it stay editable in older versions (the `business` block domain is stamped 2 this way; new projects are created at `BASE_SCHEMA_VERSION`).
  - **Shared stores:** they come from the plugin's `StoreRegistry` (`acquireStore`/`releaseStore`). Never call `ProjectStore.open` from UI code. In tests, `makeApp().ports` gives the Obsidian adapters over the fake vault, for `ProjectStore.open(env.ports, root)`; that goes once Phase 3 of the migration splits the store.
- Tests live under `tests/`, mirroring `src/`. `obsidian` ships types only, so Vitest aliases it to the stand-in in `tests/support/obsidian.ts`; `tests/support/vault.ts` provides an in-memory vault (`makeApp`, `seedProject`). Use `tests/support/svelte.ts` (`render`, `click`) to mount components, and put `// @vitest-environment jsdom` at the top of tests that touch the DOM. Tests must use fake vault data. Code that takes a port is tested with a double from `tests/support/doubles/` (such as `InMemoryFileSystem`), not with the fake vault; each double passes the same contract suite as its adapter (`tests/contract/`). Only adapter tests (`tests/infrastructure/`) and tests of code not yet on ports use the fake vault. Structure and write them as described in [Writing tests](#writing-tests).
- Style with Obsidian's CSS variables, with every class prefixed `ac-`. Styles are SCSS in `src/styles/`, compiled to `styles.css` by `scripts/build-styles.mjs` (run by `npm run build` and `npm run dev`). `styles.css` is a build output and is not committed: never edit it.
  - `styles.scss` is the entry and only lists the partials, in load order: `base/` (root and helper classes), `layout/` (workspace and module frame), `components/` (parts several modules share) and `modules/` (one module's, or one part of a module's, rules). Put a new rule in the partial for what it styles, or add a partial and list it in `styles.scss`. Order matters between rules of equal specificity, so keep a partial in the layer it belongs to.
  - Every `.scss` file starts with a `/* ... */` comment: a title line, then `Scope: ...` saying what the file styles. `tests/build/styles.test.ts` fails without it, and when a partial is not listed in `styles.scss`.
  - When two rules repeat the same declarations, share them from `src/styles/abstracts/` (`tokens` for values, `mixins` for patterns, `tldraw` for the Stencils and Layers panels) and load them with `@use "../abstracts" as *;`. Prefer a mixin or a variable to `@extend`. Abstracts emit no CSS on their own.

## Writing tests

Tests are written in a behavior-driven style with Vitest's `describe` / `it`. Tests written from now on follow these rules, and an existing test file is brought into line when you change it. Existing files are being converted gradually, so a file that does not follow them yet is not a model to copy.

1. **One scope per file.** Every test file covers one defined unit: a module, a class, a component or a function group. Name the file after it and mirror `src/` (see Project layout). Do not mix units in one file.
2. **Behavior-driven.** Describe what the unit does, not how it is built. Use `describe` and `it` only (not `test`).
3. **A behavior is a `describe` block**, named for what happens, such as `describe("Dividing two numbers", ...)`. The unit under test is the top-level `describe` (or the file name), and each behavior is a `describe` inside or beside it.
4. **A conditional path is its own `describe`, nested under the behavior it changes**, and its name starts with `when`, such as `describe("when the denominator is zero", ...)`. Nest a further condition inside it only when it narrows the first.
5. **One expectation per `it`.** Each `it` states one aspect of the behavior and makes a single assertion, such as `it("returns NaN, not a number", ...)`. Write the name as the outcome (`returns ...`, `rejects with ...`, `keeps ...`, `shows ...`), so that `describe` + `it` reads as a sentence.
6. **One reason to fail.** If an `it` could fail for two unrelated reasons, split it. Do not loop over cases inside an `it`: use `it.each` (one case per run) instead. `expect.soft`, several `expect` calls, and assertions after an `await expect(...)` are signs the test should be split. A matcher that checks one object (`toEqual`, `toMatchObject`) is still one assertion.
7. **Scope hooks to the block that needs them.** Put `beforeAll`, `beforeEach`, `afterEach` and `afterAll` inside the `describe` whose tests rely on them, not at the top of the file, so a reader sees a test's setup next to the test. Arrange the situation for a `when` block in that block's `beforeEach`, and perform the action under test once there or in the `it`, so every `it` in the block asserts on the same outcome.
8. **No shared state.** Avoid module-level `let` variables and fixtures that tests mutate. Build what a test needs in the hook of its own `describe`, or in a small factory function that returns a fresh value (`makeApp()`, a `blank...()` builder). Prefer that to resetting: do not rely on `vi.clearAllMocks()`, `vi.resetAllMocks()` or `vi.restoreAllMocks()` to undo one test's effect on the next. Create the mock where it is used, and undo anything global (fake timers, `vi.stubGlobal`, spies on shared objects) in an `afterEach` in the same block that set it up.

```ts
import { describe, expect, it } from "vitest";
import { divide } from "../../src/domain/math";

describe("Dividing two numbers", () => {
  describe("when the denominator is not zero", () => {
    it("returns the quotient", () => {
      expect(divide(6, 3)).toBe(2);
    });
  });

  describe("when the denominator is zero", () => {
    it("returns NaN, not a number", () => {
      expect(divide(0, 0)).toBeNaN();
    });
  });
});
```

When the setup is costly (a store over an in-memory vault) and the action must run once for several assertions, run it in the block's `beforeEach` or `beforeAll`, keep the result in a `const`/`let` declared inside that `describe`, and give each `it` one assertion on it.

### End-to-end tests

`e2e/` holds Playwright specs that drive the built plugin in a real, isolated Obsidian (`npm run test:e2e`, local only; `docs/testing/e2e.md` explains how it works and how to write one). When a change makes a manual check in `docs/testing/` redundant, replace the check with a spec, and keep what a spec cannot reach (the operating system's dialogs, drag and drop) in the manual list. Specs follow the same style as the unit tests, and assert what the user sees and the files that result, not internals.

## Documentation to keep in sync

Update the docs in the same PR as the code change:

- `docs/security/threat-model.md`: update it when the change matches the table in section 1.2 ("When you must update it"): new DOM/HTML sinks, network requests, file-system capabilities, text transforms or regexes over note content, persisted data, launch/open capabilities, string interpolation into YAML, Markdown or HTML, workflow or build changes, new bundled dependencies, and so on.
- `README.md`: update the feature list, the command list and the settings table when user-facing behavior, commands or settings change, and the development notes when scripts or tooling change.
- `SECURITY.md`: update it if the supported-versions policy, the reporting channel, or the scope changes.
- `docs/superpowers/specs/` and `docs/superpowers/plans/` are a dated historical record of past designs. Do not edit them to match current code.

## Security-sensitive changes

- Never open a public issue, PR, comment or commit message that describes a suspected vulnerability. Follow `SECURITY.md`: report it privately through GitHub's "Report a vulnerability" form.
- Read `docs/security/threat-model.md` before changing anything that touches file writes, HTML or YAML generation, regular expressions or other scans over note content, settings, dependencies, or the release pipeline. The plugin runs with the same privileges as Obsidian itself.
- Treat these as needing explicit human review, and call them out in the PR description:
  - any new outbound network request or host (the plugin makes none today), `requestUrl`, `fetch`, or prefetching of images or links;
  - new file-system capability: `vault.create/modify/process/rename/delete`, `adapter.*`, `fs`, native file dialogs, and any feature whose paths or file contents come from notes or free text;
  - rendering or writing markup: `innerHTML`, `{@html}`, `insertAdjacentHTML`, or copying rendered DOM into an exported file;
  - new interpolation of user or note text into YAML (frontmatter, Bases), Markdown syntax, `style=` attributes or HTML;
  - new or changed text transforms, regular expressions or parsers over note content, which risk super-linear running time on hostile notes;
  - new data written through `saveData`, new keys in `data.json`, or new files in the vault, and anything that trusts settings read from disk without validating them;
  - launching commands or external programs: `executeCommandById`, `window.open`, `shell.openExternal`, URL or protocol handlers;
  - adding mobile support (`isDesktopOnly` to false) or using Node or Electron APIs;
  - changes to `.github/workflows/`, `.github/dependabot.yml`, `esbuild.config.mjs` or `scripts/`, and new dependencies or upgrades that add install scripts or native code.
- Never commit secrets, tokens or real account data, and use fake vault content in tests.
- Do not relax a control listed in section 6 of the threat model without recording it in sections 6 and 7 of that document. After a change that matches the section 1.2 table, the PoC registry (section 9) is re-run against the new commit and a row is appended to the review log (section 11).
