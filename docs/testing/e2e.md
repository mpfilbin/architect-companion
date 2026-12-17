# End-to-end tests

These tests run the **built plugin in a real Obsidian** and drive its UI the way a person does: they click, type, open menus and answer dialogs, then check what the screen shows and what landed in the vault. They exist to replace the manual checks in this folder, starting with the ones that every migration step has to repeat.

They run on a developer's machine only. CI does not run them (it has no Obsidian), so a green PR says nothing about them; run them before you push a change that touches the UI.

```bash
npm run test:e2e                     # builds the plugin, then runs every spec
E2E_SKIP_BUILD=1 npx playwright test # reuse the last build (main.js, styles.css)
npx playwright test e2e/diagrams.spec.ts -g "menu"   # one file, or tests by name
OBSIDIAN_PATH=/path/to/Obsidian npm run test:e2e     # when Obsidian is not in the default place
```

A run takes about ten seconds once Obsidian has started. A window opens and closes while it runs; leave the mouse and keyboard alone, since the windows share the machine's focus.

## What a run does

`e2e/support/obsidian-app.ts` starts a **second Obsidian that shares nothing with yours**:

- its own `--user-data-dir`, so its own vault list, settings and single-instance lock (your Obsidian, and your dev vault, are never touched);
- a throwaway vault in the system temp folder holding the built plugin, with the plugin listed in `community-plugins.json`;
- `--remote-debugging-port`, which Playwright attaches to over CDP (`chromium.connectOverCDP`; no browser is downloaded);
- `updateDisabled`, so the run stays on the installed Obsidian version instead of downloading a newer one;
- `nativeMenus: false`, because native menus are drawn by the operating system and cannot be read from the page.

It then accepts Obsidian's "Do you trust the author of this vault?" prompt, waits for the plugin to load, and closes the Settings window that trusting opens. (Obsidian treats that window as the active one, and dialogs open in it, out of reach of the main window.)

One Obsidian serves a whole run. Before each test, `e2e/support/fixtures.ts` puts it back as it found it: dialogs closed, workspace tabs detached, the vault emptied, the recent projects cleared. A failing test attaches a screenshot. When the run ends the app is stopped and the temp folder deleted.

## Writing a test

```ts
import { createProject, dialog, expect, goTo, test, workspace } from "./support";

test("a new diagram is saved in the project", async ({ page }) => {
  await createProject(page, "Ledger");
  await goTo(page, "Diagrams");
  await workspace(page).getByRole("button", { name: "New diagram", exact: true }).click();
  await dialog(page).getByPlaceholder("Checkout flow").fill("Context");
  await dialog(page).getByRole("button", { name: "Create" }).click();
  expect((await vaultFiles(page, "ledger/diagrams/")).length).toBe(1);
});
```

- `page` is the Obsidian window. `workspace(page)` is the plugin's tab and `dialog(page)` the open dialog. Prefer roles, labels and the `aria-label`s the UI already has (`getByRole("button", { name: "Switch project" })`), and CSS classes (`.ac-menu-diagram`) only where there is nothing else.
- Helpers live in `e2e/support/ui.ts` (`createProject`, `goTo`, `createFolder`, `vaultFiles`, …). Add one when two specs need the same steps.
- Reach into Obsidian with `page.evaluate`, where `app` is Obsidian's global. **Never return an Obsidian object** (a `TFile`, `TFolder`, a view) from `evaluate`: it is too big and too circular to send back, and it crashes the renderer ("Target crashed"). Return plain data.
- Write what the user can see and the files that result, not the plugin's internals. A spec that would still pass after a refactor is the point.

## What is covered, and what is not

| Spec | Replaces (manual) |
| --- | --- |
| `projects.spec.ts` | Creating a project; making a folder a project; the name being required |
| `unsaved-changes.spec.ts` | The "Discard unsaved changes?" prompt: asking, cancelling, discarding |
| `diagrams.spec.ts` | Creating a diagram; the Diagram menu (opening, closing, the Down arrow, the button toggling); deleting with its confirmation |
| `workspace.spec.ts` | The tab's title and remembered place; switching project away from unsaved edits; the Welcome screen listing projects and marking a missing folder |
| `sketches.spec.ts` | Creating a sketch and the drawing canvas mounting |

Not covered yet, and still manual (`docs/testing/*-manual-checks.md`): exports (the Save dialog is the operating system's), the Kroki settings and its confirmation, stencils, report export, the Mermaid zoom and pan, and drag and drop.

## Known limits

- **Not in CI.** Running Obsidian needs a desktop session. The harness only needs the executable, so a CI job would be an Obsidian install under `xvfb`; that is not set up.
- **macOS first.** The executable is looked for in the macOS, Linux and Windows default places, but only macOS has been run.
- **Obsidian's version** is whatever is installed. A new Obsidian can move a button or a class the specs rely on.
- **Escape does not close a menu.** A synthetic Escape closes dialogs but not a menu opened from the Diagram menu bar, so the specs close menus by clicking elsewhere. Whether a real keyboard behaves the same is unchecked.
- **The window takes focus** while it runs, and the machine cannot be used for typing in the meantime.
