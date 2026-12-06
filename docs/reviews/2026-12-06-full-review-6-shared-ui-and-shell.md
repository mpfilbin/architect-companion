# Full review 6: shared UI, workspace shell, plugin wiring and styles

Branch master, v0.45.0. Read-only review; no source, test or config file was changed.

## Summary

I read `CLAUDE.md` and `docs/security/threat-model.md`, then every file in `src/ui/components/*` (except `FileList.svelte` and `folder-actions.ts`), `src/ui/modals/*`, `state.ts`, `host.ts`, `navigation-guard.ts`, `modules.ts`, `navigation.ts`, `field-help.ts`, `ProjectShell.svelte`, `Welcome.svelte`, `Workspace.svelte`, `WorkspaceView.ts`, `src/main.ts`, `settings-tab.ts`, `settings.ts`, `plugin-contract.ts`, all of `styles.css`, `StoreRegistry.ts` and the `watch()` part of `ProjectStore.ts`, plus `tests/support/obsidian.ts`, `tests/main.test.ts` and the shell, modal and component tests. I checked the stand-in against `node_modules/obsidian/obsidian.d.ts` (1.14.4). I ran `npm run typecheck` (clean) and `npx vitest run` on the component, modal, main, WorkspaceView, ProjectShell, state and navigation-guard tests (16 files, 131 tests, all pass). I also checked every `.ac-*` class in `styles.css` against all `src` markup, and every `FIELD_HELP` key against its uses.

Overall the lifecycle core is solid: the render token in `WorkspaceView`, the `StoreRegistry` ref counts, watcher cleanup, `AutosaveFile` and the navigation guard all hold up under the scenarios I traced. The real defects are at the edges: one navigation bug in the shell that drops a tab, a missing double-submit guard on the slow dialogs, three places that disagree about which workspace tab to use, a couple of editor/state races, and accessibility gaps in Tabs, the nav and the help icon. The CSS is well namespaced (no leakage into Obsidian UI) with one concrete layout bug and a few dead rules.

Counts: Must fix 2, Should fix 8, Nits 9.

---

## Must fix

### 1. Overview "Needs attention" links lose their tab

**Where:** `src/ui/ProjectShell.svelte:75` (caller: `src/ui/overview/Overview.svelte:67`, routes: `src/ui/references.ts:3-15`)

**What:** The shell passes `onnavigate={(module, item = null) => go(module, item)}` to `Overview`. `Overview` declares `onnavigate(module, item?, tab?)` and calls `onnavigate(target.module, null, target.tab)` for every health issue whose route has a tab. The third argument is silently dropped, so `go()` always gets `tab = null`.

**How it shows:** A project has no stakeholders and the Overview lists the issue that points to `/vision/stakeholders` (`{ module: "vision", tab: "stakeholders" }`). The user clicks it and lands on the **Vision and scope** tab (the default when `tab` is null, `VisionModule.svelte:31`). The same happens for `/architecture/gaps` (lands on Styles, `ArchitectureModule.svelte:42`) and `/governance/changes` (lands on the default Reviews tab). `tests/ui/overview.test.ts:80` passes because it mocks `onnavigate`; `ProjectShell.test.ts` never clicks a health issue.

**Fix:** `onnavigate={(module, item = null, tab = null) => go(module, item, tab)}`. Test to add in `tests/ui/ProjectShell.test.ts`: seed a project that triggers the stakeholders issue, render the shell, click the issue, and assert the Stakeholders tab is `aria-selected`; repeat for the gaps issue (Gap analysis tab).

### 2. Slow dialogs can be submitted twice (Export, New project, Initialize)

**Where:** `src/ui/modals/ExportFormatModal.ts:33-40`, `src/ui/report/ExportReportModal.ts:30-37`, `src/ui/modals/NewProjectModal.ts:37-39,50-58`, `src/ui/modals/InitProjectModal.ts:27-29,36-44`. `EditDetailsModal.ts:29-36` has the same shape but is idempotent. `NewFolderModal`, `RenameFolderModal` and `RenameItemModal` each have their own copy-pasted `submitting` flag, which shows the base class is missing the feature.

**What:** These dialogs await an async `onsubmit` before closing, and nothing stops a second activation while the first is running. `FormModal` makes this easier since #40: Enter now presses the button, and `event.repeat` is filtered but two separate presses are not.

**How it shows:**
- Export report as PDF (rasterises sketches, may call Kroki, takes seconds). The user clicks Export, then presses Enter or clicks again. Both calls pass `project.store.exportExists(relative)` as false (`export-report.ts:25`), so two exports run concurrently: two Chromium windows, two writes to `exports/report.pdf` (or a "file exists" Notice from the loser), and for Markdown two `openInNewTab` calls.
- New project: two `ProjectStore.create` calls race the `getAbstractFileByPath(root)` check (`ProjectStore.ts:243`). The loser throws "A folder with that name already exists" or a `vault.create` collision, and the user sees an error Notice while the project actually opens. `onCreated` can also run twice.

**Fix:** Move the guard into `FormModal`, for example `protected once(work: () => Promise<boolean>): Promise<void>` that sets a `submitting` flag, runs the work, calls `close()` on true, and clears the flag in `finally`. Use it in all seven modals and delete the three hand-rolled flags. Tests, in `tests/ui/modals/FormModal.test.ts`: for each of `ExportFormatModal`, `ExportReportModal`, `NewProjectModal`, `InitProjectModal`, call the CTA `click()` twice without awaiting and assert `onsubmit` / `ProjectStore.create` ran once; also press Enter twice through `scope.press` and assert the same.

---

## Should fix

### 3. Commands, ribbon and file-menu pick the workspace tab inconsistently

**Where:** `src/main.ts:60-70` (`openWorkspace`), `:79-89` (`openProject`), `:91-98` (`activeWorkspace`, used by `openRoute`, `exportReport`, `addCharacteristic`)

**What:** `openWorkspace` reuses the first existing workspace leaf. `openProject` reuses only the *active* workspace view, otherwise always opens a new tab. `activeWorkspace` needs the active view to be a `WorkspaceView`, otherwise it says "Open an Architect Companion project first".

**How it shows:**
- The user opens a linked note from the Notes module in another tab (or focuses the file explorer), then runs "New risk" from the palette. The workspace tab is open with a project, but `getActiveViewOfType(WorkspaceView)` is null, so the Notice claims no project is open.
- Right-click a project folder, "Open as Architect project" while a note is focused: a second workspace tab opens each time, so duplicate workspace tabs pile up (each holds a store ref and a vault watcher).

**Fix:** One helper, `findWorkspace(): WorkspaceView | null`, that returns the active workspace view, else the first of `getLeavesOfType(VIEW_TYPE_WORKSPACE)` (and reveals it), used by all four entry points. Have `openProject` reuse that leaf too. Tests in `tests/main.test.ts`: with `getActiveViewOfType` returning null and `getLeavesOfType` returning a workspace leaf, "New risk" navigates that leaf; `openProject` does not call `getLeaf("tab")`.

### 4. `ProjectState.reload()` has no sequence guard, so a slow older load can overwrite a newer one

**Where:** `src/ui/state.ts:24-31`

**What:** Every write calls `reload()` (via `run`), and the vault watcher calls it again ~300 ms later (`WorkspaceView.ts:92`). Two `loadAll()` calls can overlap (`loadAll` is a `Promise.all` of many reads), and whichever resolves last sets `current`, even if it started first.

**How it shows:** Rapid autosave in a diagram plus the watcher's reload overlap; the earlier load finishes last and publishes a snapshot older than the file. `ItemEditor` (`item-editor.ts:70-84`) compares that snapshot with `loaded` and shows a false "changed on disk" conflict banner, until the next reload fixes it. It is a narrow window, but the banner is a trust-damaging symptom.

**Fix:** In `reload()`, take a ticket (`const mine = ++this.reloadTicket`) and after `await loadAll()` drop the result if `mine !== this.reloadTicket`. Test in `tests/ui/state.test.ts`: stub `store.loadAll` with two deferred promises, call `reload()` twice, resolve the second then the first, and assert `current` holds the second snapshot.

### 5. `ItemEditor.save` overwrites edits typed while the save is in flight

**Where:** `src/ui/components/item-editor.ts:121-136`, `setFromDisk` at `:151-155`

**What:** `save` snapshots the draft, awaits `work`, then `setFromDisk(value)` does `draft.set(cloneValue(value))`. Anything the user typed after the snapshot is replaced by the saved value, with no conflict and no notice.

**How it shows:** Click Save on a risk, keep typing the next sentence while the vault write finishes (tens of ms locally, a second or more on a synced or network vault). The new text vanishes when the save completes. `saving` is true but nothing locks the inputs.

**Fix:** In `save`, capture `const sent = cloneValue(get(this.draft))`. After `work`, always set `loaded` to the saved value, but replace `draft` only if `sameValue(get(this.draft), sent)`; otherwise keep the newer draft (it is then dirty, which is correct). Test in `tests/ui/components/item-editor.test.ts`: start `save` with a deferred `work`, change `draft` before resolving, assert `draft` keeps the change and `dirty` is true.

### 6. Tabs and the module nav are not accessible

**Where:** `src/ui/components/Tabs.svelte:6-17` (used in 7 places), `src/ui/ProjectShell.svelte:57-67`

**What:** `Tabs` declares `role="tablist"` / `role="tab"` but has no `aria-controls`, no `role="tabpanel"` anywhere (`grep tabpanel src` is empty), every tab is tabbable (no roving tabindex), and arrow keys do nothing, so it breaks the ARIA tab pattern that screen readers announce. The module nav marks the active module only with the `is-active` class; there is no `aria-current`.

**How it shows:** A screen-reader user hears "tab, 1 of 2" and expects arrows to move between them; they do not. Nothing tells them which module is current.

**Fix:** In `Tabs`: `tabindex={active ? 0 : -1}`, an `onkeydown` for ArrowLeft/Right/Home/End that calls `onselect` and focuses the sibling, and give each tab an `id` plus `aria-controls`; the callers wrap their panel in `role="tabpanel" aria-labelledby`. In the shell add `aria-current={item.id === route.module ? "page" : undefined}`. Tests in `tests/ui/components/Tabs.test.ts` for arrow-key selection and tabindex, and in `ProjectShell.test.ts` for `aria-current`.

### 7. The (?) help icon inflates field names and adds a tab stop per field; clicking it activates the field

**Where:** `src/ui/components/FieldLabel.svelte:15`, `src/ui/components/help.ts:8-18`; labels in `ChoiceField.svelte:16`, `DateField.svelte:18-20`

**What:** The help icon (a focusable `role="img"` with the full help sentence as `aria-label`) sits inside the `<label class="ac-field">`. The label's text content therefore includes the help sentence, so the control's accessible name becomes "Status Where the risk is in its life cycle: identified, assessed, …". Each icon is also an extra `tabindex=0` stop (136 help keys), and Obsidian's tooltip only shows on hover, so a sighted keyboard user sees nothing when it is focused. Because the icon is inside the label, clicking it forwards the click to the control: on `DateField` the focus handler calls `showPicker()`, so clicking the (?) opens the calendar.

**How it shows:** NVDA/VoiceOver reads a paragraph before every field's value; clicking "(?)" on a date field pops the date picker instead of just showing the tooltip.

**Fix:** Render the help text as `aria-describedby` on the control (hidden span) rather than inside the label, move the icon out of the `<label>` (or call `event.preventDefault()` on its click), and decide whether the icon should stay a tab stop. Tests: extend `tests/ui/field-help.test.ts` to assert the control's accessible name equals the label text only, and in a `DateField` test assert a click on the icon does not call `showPicker`.

### 8. The Obsidian stand-in hides leaf and view-lifecycle bugs

**Where:** `tests/support/obsidian.ts:146-170` (`WorkspaceLeaf`, `ItemView`), `tests/support/vault.ts:227-234` (`getLeavesOfType`, `getActiveViewOfType`, `getLeaf`), `tests/support/obsidian.ts:241-247` (`Modal.close`)

**What:** Differences from the real API (checked against `obsidian.d.ts` 1.14.4) that matter here:
- `WorkspaceLeaf.setViewState` only records the state. The real one creates the view, calls `onOpen`, then `setState`. So "openRoute → setViewState → setState → render" and the `onOpen`-then-`setState` double render (Nit 13) are never exercised end to end; tests call `view.setState()` by hand.
- `getActiveViewOfType` returns `workspace.activeView` without checking the type; the real one returns null for other views. `getLeavesOfType` always returns `[]`, and `getLeaf` ignores its argument. This is why Finding 3 is untestable today.
- `Modal.close()` calls `onClose()` every time; this does not model a modal that Escape already closed. `ItemView.contentEl` is a bare `div` without `.view-content`, so `.ac-root` styling is never exercised.

**Fix:** Make the stand-in's `setViewState` call `view.onOpen()` (once) and `view.setState(state.state, {})` on a leaf that was given a view factory, make `getActiveViewOfType(ctor)` check `instanceof`, let tests seed `getLeavesOfType`, and make `Modal.close` idempotent (`if (!this.isOpen) return`). Then add the Finding 3 tests and a test that `onOpen` followed by `setState` does not mount `Welcome` twice.

### 9. Tab title goes stale after "Edit details" renames the project

**Where:** `src/ui/WorkspaceView.ts:55-58` (`getDisplayText`), `src/ui/overview/Overview.svelte:31-35`

**What:** `getDisplayText()` reads the project name, but nothing asks Obsidian to refresh the tab header when the name changes (`grep updateHeader src` is empty). The header is recomputed on `setViewState`, not on store changes.

**How it shows:** Rename "Payments" to "Payments platform" in Edit details. The nav title and Overview update, but the tab and the window's tab list still say "Payments" until the user navigates via a command or switches project.

**Fix:** After a reload where the name changed, call the view's header refresh (`this.leaf.updateHeader?.()` through a typed private-API cast, as `openSettings` already does), guarded for absence. Test with a stub leaf: change the name in `architect.json`, wait for the watcher reload, assert `updateHeader` was called once.

### 10. Navigation guard only covers plugin-initiated navigation

**Where:** `src/ui/WorkspaceView.ts:60-62,72-74` (`confirmLeave` is only called from `main.ts`, `host.setProject` and `ProjectShell.go`); `setState` (`:68-72`) re-renders unconditionally

**What:** Anything that reaches `setState` or `onClose` without going through `confirmLeave` discards an `ItemEditor` draft with no prompt: closing the tab, quitting Obsidian, history back/forward (the view is `navigation: true` by default), or another plugin calling `leaf.setViewState`. `AutosaveFile` editors are safe (`stop()` flushes), but `ItemEditor` forms (risks, requirements, stakeholders, work packages, principles, quality) are Save-button only.

**How it shows:** Type a long risk description, click the tab's close button: the draft is gone, nothing asked. Obsidian offers no veto for `onClose`, so a full fix is not possible, but `setState` can be made safe.

**Fix:** In `setState`, if `this.guard.hasUnsavedChanges()` and the incoming state targets a different project/route, ask first and, on refusal, return without rendering (keeping `viewState`). In `onClose`, when `guard.hasUnsavedChanges()` is true, show a Notice ("Unsaved edits to X were discarded") so the loss is at least visible. Test: register a dirty check, call `setState` with a new route, answer Cancel, assert the component is not remounted.

---

## Nits

### 11. `.ac-spacer` has no rule inside `.ac-project-row`

**Where:** `src/ui/roadmap/WorkPackagesTab.svelte:35` vs `styles.css:20,299,356,537`

**What:** `.ac-spacer { flex: 1 }` is only defined under `.ac-module-header`, `.ac-menubar`, `.ac-file-list-header` and `.ac-elicit-header`. `WorkPackagesTab` puts a spacer in an `.ac-project-row`, where it does nothing.

**How it shows:** On the Work packages tab the Status filter sits right next to the coverage text instead of at the right edge.

**Fix:** Make it global (`.ac-spacer { flex: 1; }`) and drop the four scoped copies. Visual check only.

### 12. Dead and redundant CSS

**Where:** `styles.css:187` (`.ac-checkbox`: no markup anywhere), `:167-168` (`.ac-link`, shadowed by `button.ac-link` at `:62-64`; all 14 uses are `<button class="ac-link">`, so the colour and cursor in the later rule never apply), `:174` (`.ac-adr-link > span:first-child` only matches the "missing" case; when the first child is the `button.ac-link` the badge and unlink button are not pushed right, so the two cases lay out differently)

**Fix:** Delete `.ac-checkbox` and lines 167-168; give `.ac-adr-link > :first-child { flex: 1 }`. Every other `.ac-*` class has a hit: the apparent misses (`ac-badge-orange`, `ac-fit-*`, `ac-heat-*`, `ac-issue-*`, `ac-tone-*`, `ac-tok-*`) are built dynamically.

### 13. Specificity workarounds

**Where:** `styles.css:2` (`.ac-root { padding: 0 !important }`), `:99-100` (`.ac-invalid.ac-invalid`), `:330` and `:339` (`!important` against Mermaid inline styles and CodeMirror; acceptable and commented)

**What:** `.ac-root` fights `.view-content`'s padding with `!important`; `.view-content.ac-root` gives the same win without it. Low risk, but the next theme with `!important` on `.view-content` breaks it.

### 14. `onOpen` renders the welcome screen before `setState` renders the project

**Where:** `src/ui/WorkspaceView.ts:68-76`

**What:** `onOpen()` calls `render()` with the default view state (no project), mounting `Welcome`, which runs `findProjects` over the whole vault (`Welcome.svelte:19-21`). Then `setState` renders the real state and tears it down. Whichever order Obsidian uses, one extra render happens on every tab restore. With a large vault the scan is wasted work and the welcome screen flashes.

**Fix:** In `onOpen`, render only if `setState` has not run (`this.rendered` flag) or defer the first render to `setState`. Covered by the stand-in change in Finding 8.

### 15. `rememberProject` writes `data.json` on every render

**Where:** `src/ui/WorkspaceView.ts:144-150`, `src/main.ts:168-172`

**What:** Each `openRoute` (every "New …" command) re-renders and re-saves the whole settings file with a new `openedAt`. Harmless, but needless disk writes on every command; only write when the project differs from the first recent or the name changed.

### 16. "New …" commands are always listed

**Where:** `src/main.ts:36-49`

**What:** They use `callback` and show a Notice when no project is open. `checkCallback` would hide them from the palette instead. Note that `openRoute` re-renders the whole view, which unmounts and remounts everything for a simple tab change; fine, but worth knowing.

### 17. `MenuBar` ARIA and focus details

**Where:** `src/ui/components/MenuBar.svelte:48-62`

**What:** `role="menubar"` contains the `children` snippet (for example `DiagramEditor`'s `role="status"` "Validating…"), which is not a menuitem. There is no roving tabindex (every item is a tab stop) and no Home/End. Clicking an open menu's button re-opens it instead of closing it (Obsidian hides the menu on mousedown, the click then reopens). Not blocking.

### 18. A few forms skip field help

**Where:** `src/ui/sketches/StencilGroupModal.ts:32-44`, `StencilNameModal.ts:20`, `ImportModeModal.ts:23` (plain `new Setting(...).setName(...)` without `fieldHelp`)

**What:** Every other dialog field has a (?) with a `FIELD_HELP` entry; these three do not, so the "every field has help" convention has gaps. `FIELD_HELP` itself is complete for what it is used for (136 keys, all used; dynamic `decision.*` and `quality.*` keys are type-checked).

### 19. Fixed-width, non-scrolling module nav

**Where:** `styles.css:9`

**What:** `.ac-nav` is 200 px wide and has no `overflow-y: auto`. With 14 modules the list is about 500 px tall, so in a short window or a very narrow split the last entries (Sketches, Notes) are clipped with no way to reach them. Add `overflow-y: auto` to `.ac-nav`.

---

## Reviewed and found sound

- **Render concurrency in `WorkspaceView.render`:** the token check after the store acquire, after `reload`, and after `rememberProject` releases the acquired store and stops the watcher on every stale path; the failure path releases and resets the view state. `tests/ui/WorkspaceView.test.ts:117` covers overlapping renders and listener/store cleanup.
- **`StoreRegistry`:** acquire increments synchronously; a failed `open` removes the entry and is not released (no double decrement); the new store is acquired before the old one is released, so a re-render never re-opens the store.
- **`ProjectStore.watch`:** debounced, filtered to the project prefix, and the returned function clears the timer and `offref`s all four events.
- **`AutosaveFile`:** save serialisation (`saving`/`saveAgain`/`resyncAfterSave`), the pre-write disk check, `stop()` flushing the last edit before unregistering, the conflict banner blocking navigation through the guard, and the delete path were all traced without finding data loss.
- **`NavigationGuard` and `ProjectShell.go`:** unregister on `stop()`, `closed`/`deleting` excluded, a declined Discard leaves the route unchanged, and Escape on the confirm dialog resolves false (`ConfirmModal.onClose`).
- **`FormModal` Enter handling:** excludes text areas, selects, buttons, links, `[role=button]`, key repeat and IME composition; skips disabled CTAs; confirmation dialogs are left alone (they extend `Modal`, not `FormModal`).
- **`markRequired` / `accepts`:** called after the starting value is set in every dialog; `NewFolderModal` re-checks when the parent changes; settings fields use the same helpers; `accepts` only converts a throw to a boolean.
- **Settings:** `mergeSettings` validates every field; Kroki cannot be enabled or re-pointed without the confirmation (C-12) and a declined change restores the field; the licence key is length-capped and uses a password input.
- **Obsidian API use:** manifest is `isDesktopOnly: true`, so `window.*`, Electron and `Menu.showAtPosition` need no mobile checks; every API used exists in 1.14.4 typings (`revealLeaf` 1.7.2, `getAllFolders` 1.6.6, `setTooltip` 1.1.0); `openSettings` is the only private API and is optional-chained; `registerEvent` is used for `file-menu`; `onunload` removes React roots and the tldraw CSS; the offscreen sketch host is removed in `finally`.
- **CSS:** all selectors are `ac-` prefixed or scoped to `.ac-*`/`.tl-container:has(.ac-*)`, so nothing leaks into Obsidian's own UI; colours use Obsidian variables (tints via `rgba(var(--color-*-rgb))`), so light and dark follow the theme; focus-visible styles exist where default outlines are removed (`AdmCycle`, divider, zoom view); hover-only folder actions have a `hover: none` fallback.
- **Components:** `ListField`, `ToggleListField`, `LinksField`, `AdrLinksField`, `ChoiceField` and `AdmCycle` (keyboard Enter/Space, `aria-pressed`, group role when interactive) behave correctly; keyed lists use indexes where entries can repeat.
- **Tests:** `npm run typecheck` clean; 131 tests in the areas above pass.
