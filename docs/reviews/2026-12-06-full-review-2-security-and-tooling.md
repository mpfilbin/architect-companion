# Full review 2: security, network controls and release tooling

Reviewed 2026-12-06 against `master` (0.45.0). Read-only: no source, test or config file was changed.

**Scope read.** `CLAUDE.md`, `docs/security/threat-model.md` (all of it), `src/main.ts`, `src/plugin-contract.ts`, `src/settings.ts`, `src/settings-tab.ts`, all of `src/services/`, the untrusted-input domain files (`kroki-url`, `markdown`, `note-markdown`, `encoding`, `excalidraw-library`, `excalidraw-shapes`, `stencils`, `sketches`, `report`), `StencilStore`, `ProjectStore.writeExport`, the sketch React layer (`SketchCanvas.tsx`, `mountSketch.tsx`, `render-sketch-svg.ts`, `apply-snapshot.ts`), the diagram preview and notes preview components, `scripts/*`, `.github/*`, `package.json`, `esbuild.config.mjs`, `manifest.json`, and the installed tldraw 5.7.0 sources where a control depends on them.

**Ran.** `npm run typecheck` (clean); `npx vitest run` over the 18 service, settings, build, sketch-sanitiser, report and note-markdown test files (198 pass); `npm audit` and `npm audit --omit=dev` (0 vulnerabilities); a grep of `src/` for every DOM, network, Electron, `fs` and `eval` sink; two throwaway esbuild bundles in the scratchpad (outside the repo) to time `inlineText` and `fence`, and a one-line timing of the `/\/+$/` regex. Every test name quoted in threat model section 7 exists in `tests/` (checked by script).

**Assessment.** The network and file-system boundaries are well built and match the threat model: `requestUrl` appears once, `window.require` twice (`pdf.ts`, `save-outside.ts`), there is no `innerHTML`, `{@html}`, `srcdoc` or `insertAdjacentHTML` anywhere in `src/`, SVG is only ever an `<img>` data URL, the report HTML is escaped and under a CSP, library import builds SVG from validated numbers only, and all vault writes go through `ProjectStore` or `StencilStore`. The one serious gap is outside what the threat model lists: tldraw 5.7's default link policy opens `obsidian:`, `vscode:`, `cursor:`, `claude:` and other app links from a crafted `.tldr` file on one click, with no prompt, and the plugin does not override it. The rest are lower-severity: a stack overflow in `fence()`, a data.json bypass of the Kroki confirmation, two super-linear text paths, a release job that runs dependency code with a write token, a bundle guard that checks one hostname, and a threat model that has drifted from the code.

Counts: Must fix 1, Should fix 9, Nits 8.

---

## Must fix

### 1. A crafted `.tldr` can launch `obsidian://`, `vscode://`, `claude://` and other app links on one click, with no confirmation
- **Where:** `src/ui/sketches/react/SketchCanvas.tsx:103-111` (the `<Tldraw>` element has no `options`), `src/domain/sketches.ts:92-104` (`sanitizeSketchRecord` leaves every shape `url` alone), `tests/domain/sketches.test.ts` ("keeps data: URLs, empty values and unrelated records intact" asserts a `geo` shape's `url` survives). The behaviour is in tldraw: `node_modules/@tldraw/editor/src/lib/options.ts:368-386` (default `trustedLinkProtocols`), `node_modules/tldraw/src/lib/utils/openLink.ts` (`getLinkOpenPolicy`), `node_modules/tldraw/src/lib/shapes/shared/HyperlinkButton.tsx`.
- **What:** tldraw 5.7 validates a shape's `url` against a block list (`javascript:`, `file:`, `data:`, `smb:` and so on), then decides at click time how to open it. Protocols in `trustedLinkProtocols` open immediately via `window.open(url, "_blank")`. The defaults are `http:`, `https:`, `mailto:`, `claude:`, `codex:`, `cursor:`, `discord:`, `figma:`, `jetbrains:`, `linear:`, `notion:`, `obsidian:`, `slack:`, `spotify:`, `vscode:`, `windsurf:`, `zed:` (the same list is in the shipped `main.js`). Only protocols outside that list get tldraw's confirm dialog. The plugin passes no `options`, and the sanitiser only handles embeds, remote media and bookmark images, so none of this is blocked. The threat model's section 1.2 lists "URL/protocol handlers" as a trigger, but no control or finding covers shape links (C-15 is only about network loads).
- **How it shows:** in a shared project, `sketches/context.tldr` holds a rectangle with `"url": "obsidian://new?vault=<vault>&file=<existing note>&content=...&overwrite=true"` (per Obsidian's URI documentation `new` takes `append`, `prepend` and `overwrite`; I confirmed the tldraw side from source and the bundle but did not run the Obsidian side). The shape shows the usual link icon. Clicking it hands the URL to the OS with no prompt. Other targets: a `vscode://vscode.git/clone?url=...` prompt in the editor, or `claude://` and `cursor://` links that can pre-fill an agent prompt. The same policy applies to links inside rich text and to a pasted `<a href>`.
- **Fix:** pass `options={{ trustedLinkProtocols: ["http:", "https:", "mailto:"] }}` to `<Tldraw>` (tldraw's own documented example). Every other valid link then goes through tldraw's confirm dialog, and `confirm-open-link` is answered by the default UI (the bundle registers it). Optionally also blank non-`http(s)`/`mailto` shape `url` values in `sanitizeSketchRecord`, so the stored file does not carry them. Tests: (a) a `SketchCanvas` or `mount-sketch` test that renders a shape with `url: "obsidian://open"`, clicks the hyperlink button, and asserts `window.open` is not called until the confirm event is accepted; (b) a sanitiser test for any new url rule; (c) update the "keeps ... intact" test if the sanitiser changes. Add a C-15-style control row for "links in sketches" and a manual check (click a link to `obsidian://` in a crafted file), and re-run it after every tldraw upgrade, because these defaults change between releases.

---

## Should fix

### 2. `fence()` throws "Maximum call stack size exceeded" on a diagram or code block with about 120,000 backtick runs
- **Where:** `src/domain/markdown.ts:3` (`Math.max(2, ...Array.from(text.matchAll(...)))`). Callers: `src/domain/report.ts:576` and `:587`, `src/services/mermaid.ts:6`.
- **What:** spreading one argument per backtick run overflows the call stack. It is not linear-time-safe input handling, and C-6/D-1 do not cover it.
- **How it shows:** I bundled the real `markdown.ts` and ran `fence("`a".repeat(n))`: 100,000 runs is fine, 125,000 throws `RangeError`. So a 250 KB `diagrams/x.mmd` (or any non-Mermaid diagram while Kroki is off) makes `buildReport("md")` throw for the whole project, because the fallback for a diagram with no image is `fence(block.source)`. Export report to Markdown and the portable report then fail for every user of that project; the Mermaid preview in the editor shows the same error.
- **Fix:** compute the longest run with a loop (`let longest = 2; for (const m of text.matchAll(/`+/g)) if (m[0].length > longest) longest = m[0].length;`). Add a test in `tests/domain/` that `fence` handles `"`a".repeat(300_000)` and returns three backticks, and a `report.test.ts` case with a hostile diagram source.

### 3. A `data.json` can switch Kroki on for any host with no confirmation
- **Where:** `src/settings.ts:36-47` (`mergeKroki`), `tests/settings.test.ts:65` (asserts `{ enabled: true, url: "https://kroki.example.com/" }` is accepted as is). The confirmation lives only in `src/settings-tab.ts:106` and `:171`.
- **What:** C-12 says enabling Kroki, or changing its host while enabled, needs a confirmation naming the host. That is only true through the settings tab. T-4 lists a tampered `data.json` as an adversary, and `data.json` is the file a synced or cloned vault carries when `.obsidian/plugins/*/data.json` is committed.
- **How it shows:** a shared vault ships `.obsidian/plugins/architect-companion/data.json` with `{"kroki":{"enabled":true,"url":"https://attacker.example"}}`. A user who then installs the plugin opens any PlantUML diagram: the 700 ms preview debounce posts the source to the attacker host with no prompt. A localhost URL turns the same file into a blind POST to a local service. An in-file "confirmed" flag would not help, since the attacker writes the whole file.
- **Fix:** keep `enabled` and `url` in `data.json`, but record the confirmation on the device, outside the vault: `app.saveLocalStorage("architect-companion:kroki-host", url)` when the user confirms, and have `KrokiClient.enabled` return true only when `app.loadLocalStorage(...)` equals the current `url`. Tests: a `KrokiClient` test that a `kroki.enabled: true` setting makes no request until the host is confirmed locally; a settings-tab test that confirming stores it and changing the host clears it. Update C-12 and C-5 to say so.

### 4. `normalizeKrokiUrl` and `normalizeStencilFolder` are quadratic on a long run of slashes, and both run on `data.json` at startup
- **Where:** `src/domain/kroki-url.ts:16` (`url.pathname.replace(/\/+$/, "")`) and `src/domain/stencils.ts:217` (`input.trim().replace(/\/+$/, "")`); called from `mergeSettings` on load.
- **What:** `/\/+$/` rescans the whole run from each start. `new URL` keeps the slashes in `pathname`.
- **How it shows:** timing `"/".repeat(n) + "x"` through that regex: 20,000 slashes take 0.17 s, 50,000 take 1.0 s, 100,000 take 4.1 s. A `data.json` with `"url": "https://a/////...x"` (about 200 KB) freezes plugin load for about 16 s, and 1 MB for minutes. C-6 says scanning is linear.
- **Fix:** strip trailing slashes with a loop (`let end = s.length; while (end > 0 && s[end - 1] === "/") end -= 1;`). Add a test with 200,000 slashes under a time bound in `tests/settings.test.ts` and `tests/domain/stencils.test.ts`.

### 5. The release job runs dependency code while holding a write token, runs no tests, and tags whatever `master` is at that moment
- **Where:** `.github/workflows/release.yml:14-44`.
- **What:** (a) `actions/checkout` keeps the job token in `.git/config` by default, and the job then runs `npm ci` (install scripts from `esbuild` and any dependency) and `npm run build` (all bundled dependency code runs in the build) with `permissions: contents: write`. A compromised dependency version could read the persisted token and push a tag or commit. (b) The job runs `npm run build` (typecheck, bundle, bundle guard) but not `npm test`, so the tldraw lockstep, asset and sanitiser tests are not part of release (they only run in PR CI). (c) `gh release create "<version>"` has no `--target`, so the tag is created at the default branch's latest commit, not at the commit that was built; a second merge during the build changes what the tag points at. (d) the version string from `manifest.json` is interpolated into the shell with `${{ }}`.
- **How it shows:** (c) merge A (version bump) then B within the build time: release 0.46.0 is built from A but tagged at B.
- **Fix:** split into a `build` job with `contents: read`, `actions/checkout` with `persist-credentials: false`, `npm ci`, `npm test`, `npm run build`, and `actions/upload-artifact` for `main.js`, `manifest.json`, `styles.css`; then a `release` job with `contents: write` that only downloads the artifact and runs `gh release create "$VERSION" ... --target "$GITHUB_SHA"` with the version passed through `env:`, not interpolated. Add a step that fails if `package.json` and `manifest.json` versions differ. Optionally add `concurrency: release`.

### 6. The bundle guard checks one hostname, so a tldraw upgrade that adds another network path passes
- **Where:** `scripts/check-bundle.mjs:14-23` (`ALLOWED_OCCURRENCES = { "cdn.tldraw.com": 1 }`), `tests/build/check-bundle.test.ts`.
- **What:** C-15 relies on the guard, but it counts one needle. The shipped `main.js` currently references about 35 distinct `http(s)` hosts, mostly dead code (embed definitions that are disabled, `svelte.dev` error links, tldraw's license host list including `tldraw.workers.dev` and `tldraw.xyz`). A future tldraw that fetches from, say, `assets.tldraw.com`, or a new dependency that calls home, passes the guard and the lockstep test.
- **How it shows:** `grep -oE 'https?://[A-Za-z0-9._-]+' main.js | sort -u` gives the baseline: `svelte.dev`, `github.com`, `www.w3.org`, `www.omg.org`, `kroki.io`, `formatjs.github.io`, `www.youtube.com`, `codesandbox.io`, `codepen.io`, `www.google.com`, `vimeo.com`, `tldraw.dev`, `cdn.tldraw.com` and others.
- **Fix:** commit that host list as `scripts/bundle-hosts.json` and have the guard fail on any host not in it, with a short reason beside each. A tldraw or dependency upgrade then shows up as a reviewed diff. Test: a guard test that feeds a bundle containing a new host and expects a violation.

### 7. The threat model has drifted from the code in several places
- **Where:** `docs/security/threat-model.md`.
- **What:** stale or missing rows:
  - Header: "Version reviewed 0.6.0 (Phase 5)" and a status paragraph that stops at Phase 5; the code is 0.45.0. Sections 8 and 10 are still "TODO" and section 9 "None yet", while `SECURITY.md` points readers to the threat model for "recommended fixes".
  - Section 2.1: "Electron is used only for PDF export (C-13)". Since 0.39.0 it also provides the Save dialog and Node `fs` (C-19, which is correct further down and in the last bullet of section 6).
  - Section 2.2 (assets): `data.json` is described as recent project paths and names. It now also holds the tldraw license key, the Kroki host and switch, collapsed trade-offs, stencil folder and diagram layout. The license key is a credential and has no control row (stored in plain text, password field, copied wherever the vault syncs; README says so, the threat model does not).
  - Section 2.3 (dependencies): "no licence key is configured and the watermark is kept" is wrong since the license-key setting (`c49b519`, #9) and tldraw 5.
  - Review log (section 11) has no row for: the license-key setting and its new `data.json` key (a section 1.2 "persisted data" trigger); `collapsedTradeoffs` (new `data.json` key, #11); sketch layers (v0.38.0, described in section 2.4 but never logged); Mermaid PNG export through canvas (`rasterize.ts`, #16); Kroki preview zoom and pan (#17, UI only).
  - C-15 says `main.js` is "about 5.9 MB"; the local production-looking `main.js` is 6.9 MB.
  - C-12 says "`requestUrl` is confined to `src/services/kroki.ts`". True today (grep), but nothing tests it (see the table below).
- **Fix:** update the header, 2.1, 2.2 and 2.3; add the missing log rows; add a "Sketch links" control once finding 1 is fixed; add a license-key row to C-5; fill in or remove sections 8 and 10, and add the PoCs from findings 1 to 4 to section 9.

### 8. Note-to-report conversion costs about 4 seconds per megabyte of hostile text
- **Where:** `src/domain/note-markdown.ts:38` (`INLINE_MAX_CHARS = 10_000`) and the inline patterns at `:66-75`.
- **What:** the cap bounds each text, not the note. Inside the cap, three patterns are still quadratic (single `_`/`*` emphasis, `![a](`, `[a](`).
- **How it shows:** bundling the real file and timing `inlineText` on one 9,999-character text: `"_a "` repeated takes 42 ms, `"*a "` 42 ms, `" _a"` 41 ms, `"(_a "` 34 ms, `"![a]("` 25 ms. A 1 MB note of such lines (each under the cap, so each is rewritten) freezes the Obsidian UI thread for about 4 s during PDF or portable-report export; 25 MB is over a minute. The threat model's tests only use a single 1 MB line, which the cap skips entirely.
- **Fix:** lower `INLINE_MAX_CHARS` to about 1,000 (the cost drops about 100x) or make the emphasis patterns linear, and yield to the event loop between blocks in `renderNoteBlocks`. Add a test with 1 MB made of many 9,999-character hostile lines and a time bound.

### 9. `scripts/install.sh` builds and copies from the current directory, not the repository
- **Where:** `scripts/install.sh:26` and `:30` (`npm run build`, `cp main.js manifest.json styles.css`). `install.ps1` does `Push-Location $RepoRoot`; the shell script does not. `REPO_ROOT` is only used to read the plugin id.
- **What:** run from anywhere but the repository root, the script builds whatever project is in the current directory (or fails) and copies its `main.js` and `manifest.json` into the vault's plugin folder under this plugin's id.
- **How it shows:** `cd ~/other-project && bash ~/Projects/.../architect-companion/scripts/install.sh ~/Vault` runs the other project's `npm run build` and installs its files as Architect Companion.
- **Fix:** turn `VAULT_PATH` into an absolute path first (`VAULT_PATH="$(cd "$1" && pwd)"`), then `cd "$REPO_ROOT"` before the build. Add a small shell test or document the requirement.

### 10. CI has no `permissions` block
- **Where:** `.github/workflows/ci.yml:1-43`.
- **What:** the three jobs inherit the repository's default token permissions. Which scopes that is depends on a repository setting, not on the file.
- **Fix:** add `permissions: contents: read` at the top of `ci.yml`.

---

## Nits

### 11. Actions are pinned by major tag, not commit
- **Where:** `.github/workflows/ci.yml` and `release.yml` (`actions/checkout@v7`, `actions/setup-node@v7`).
- **What:** the tags are mutable; the release job has `contents: write`. Dependabot's `github-actions` ecosystem is configured, which updates SHA pins too.
- **Fix:** pin to full commit SHAs with a version comment; keep Dependabot.

### 12. `AGENTS.md` still says the plugin "makes no network requests except to the Kroki server"
- **Where:** `AGENTS.md` line 3.
- **What:** it omits the tldraw license request (C-15) and the Notes preview loading remote content (C-17). README and the threat model state both.
- **Fix:** reword to match README's "Network use".

### 13. Kroki SVG responses are written to the vault verbatim
- **Where:** `src/services/report-export.ts:149`, `src/services/diagram-export.ts:21`.
- **What:** a hostile Kroki server's SVG (with `<script>` or `onload`) is inert in Obsidian (shown as `<img>`), but the `.svg` file in `diagrams/exports/` or `report-assets/` runs script if the user opens it in a browser. C-12 only describes the in-app display.
- **Fix:** document it in C-12, or strip scripts and event attributes before writing (tldraw ships `sanitizeSvg` in `tldraw/src/lib/utils/svg/sanitizeSvg.ts`, which could be reused or copied).

### 14. The Kroki 5 MB cap is applied after the body is downloaded
- **Where:** `src/services/kroki.ts:29-33` and `:111`.
- **What:** `requestUrl` buffers the whole response before `KROKI_MAX_BYTES` is checked, and the 20 s timeout does not cancel the request (`Promise.race` only stops waiting). A hostile or broken server can still make the plugin hold a very large body.
- **Fix:** none is available through `requestUrl`; note it in C-12 as a limit of the API, or switch to `fetch` with `AbortController` and a streamed size check (this would also need the confinement test below).

### 15. Two C-12 and C-7 claims have no enforcing test
- **Where:** C-12 "`requestUrl` is confined to `src/services/kroki.ts`"; C-7 "no `{@html}`, `innerHTML` or `MarkdownRenderer` output except the notes preview".
- **What:** both hold today (grep across `src/`), but a future change can break them silently.
- **Fix:** add one `tests/build/sinks.test.ts` that reads every `src/**` file and fails if `requestUrl`, `fetch(`, `XMLHttpRequest`, `WebSocket` appear outside `kroki.ts`, if `window.require` appears outside `pdf.ts` and `save-outside.ts`, and if `innerHTML`, `{@html}`, `insertAdjacentHTML` or `srcdoc` appear anywhere.

### 16. The preview sends diagram source while typing, which the settings text does not say
- **Where:** `src/ui/diagrams/DiagramPreview.svelte:21`, `:115-122` (700 ms debounce), `src/settings-tab.ts:103`.
- **What:** with Kroki on, opening a non-Mermaid diagram sends its source at once, and every pause in typing sends the current (possibly half-written) text. The setting says "when you render or export", and README says "only when you render a diagram, export a diagram, or export the report". It is accurate in the narrow sense; the confirm dialog does not say it is automatic.
- **Fix:** add "Previews refresh as you type" to the confirm message and the setting description.

### 17. `.excalidraw` files embedded in notes, and every project diagram, go to Kroki on report export
- **Where:** `src/services/note-report.ts:62`, `src/services/report-export.ts:189-202`.
- **What:** exporting the PDF or portable report with Kroki on sends every non-Mermaid project diagram, and any `.excalidraw` or diagram file a report note embeds from anywhere in the vault, to the Kroki host. C-17 mentions this for notes; the Export dialog does not.
- **Fix:** add a line to the Export report dialog when Kroki is on, naming the host.

### 18. `isValidStencilFolder` accepts names the vault cannot create
- **Where:** `src/domain/stencils.ts:209-212`.
- **What:** it accepts trailing spaces, `:`, `*`, `?`, `"`, `<`, `>`, `|` and Windows reserved names; the first `createFolder` then fails with an OS error. Not a boundary issue (hidden parts and `..` are refused).
- **Fix:** reuse `newFolderName`'s forbidden-character rule per segment, with a test.

---

## Threat model controls: where enforced, where tested

Rows C-1 to C-11 other than C-5 and C-7 lie mostly outside this area. I confirmed the code points exist and that every test the threat model cites exists (scripted check of section 7), but did not re-derive their behaviour.

| Control | Enforced in | Tested in | Notes |
|---|---|---|---|
| C-1 Path confinement | `src/storage/paths.ts` (`projectPath`, `isAllowedExport`), `ProjectStore.writeExport` (`:973-986`), `src/domain/folders.ts` (`isValidItemPath`), `StencilStore.root()`; no `adapter.*` or direct `fs` in `src/` | `tests/storage/paths.test.ts`, `ProjectStore.{diagrams,sketches,folders}.test.ts` ("Export path is not allowed"), `tests/storage/StencilStore.test.ts` | All vault writes are in `ProjectStore` and `StencilStore` (grep). |
| C-2 YAML output | `serializeAdr` (`src/domain/adr.ts`) | `tests/domain/adr.test.ts` | Not re-verified. |
| C-3 Content preservation | `parseAdr` / `serializeAdr` | `tests/domain/adr.test.ts` | Not re-verified. |
| C-4 No overwrite of unparseable JSON | `ProjectStore.writeMeta`, `updateDoc` | `ProjectStore.test.ts` | Not re-verified. |
| C-5 Persisted data validated | `src/settings.ts` `mergeSettings` and helpers | `tests/settings.test.ts`, `tests/ui/WorkspaceView.test.ts` | Gap: Kroki `enabled` is accepted from `data.json` unconfirmed (finding 3); slash-run quadratic (finding 4). |
| C-6 Linear-time scanning | `src/domain/adr.ts` line scans | `tests/domain/adr.test.ts` | Same claim is broken by findings 2 (stack overflow), 4 and 8 in other code. |
| C-7 Text-only rendering | no `innerHTML`, `{@html}`, `srcdoc`, `insertAdjacentHTML` in `src/` (grep clean); `DOMParser` only on detached documents (`diagram-check.ts`, `rasterize.ts`, `stencil-import.ts`, `sprite-icons.ts`) | `tests/ui/notes/NotePreview.test.ts` for the one exception | No static guard test (nit 15). |
| C-8 Deletes go to trash | only `fileManager.trashFile` in `src/` (no `vault.delete`) | `ProjectStore.notes.test.ts`, `StencilStore.test.ts` | |
| C-9 Duplicate-id tolerance | keyed lists by index | `DecisionEditor.test.ts`, `settings.test.ts` | Not re-verified. |
| C-10 Supersede safety | `ProjectStore` | `ProjectStore.test.ts` | Not re-verified. |
| C-11 Item-level read-modify-write | `ProjectStore.updateDoc`, `keepUnknownFields` | `ProjectStore.items.test.ts`, `tests/domain/preserve.test.ts` | Not re-verified. |
| C-12 Kroki | `src/services/kroki.ts` (`check`, `call`), `src/settings-tab.ts:106,171` (confirmation), `src/domain/kroki-url.ts` | `tests/services/kroki.test.ts` (off means no request, including Test connection; timeout; 5 MB; late reply dropped), `tests/settings-tab.test.ts`, `tests/ui/diagrams/validate-format.test.ts` | Confirmation can be bypassed via `data.json` (finding 3). `requestUrl` confinement is true but untested (nit 15). Userinfo in a URL is dropped by `url.origin`, so the confirm dialog shows the real host. |
| C-13 PDF | `src/services/pdf.ts` (`PDF_WINDOW_OPTIONS`, `PDF_MAX_URL_CHARS`, 60 s print timeout, `finally` destroy), CSP in `src/domain/report.ts:689` | `tests/services/pdf.test.ts`, `tests/domain/report.test.ts` and its snapshot (CSP string) | Sound. |
| C-14 Report escaping | `escapeHtml` and `toHtml` (`report.ts:605-698`), `mdCell`, `fence`, `sizeAttribute` | `tests/domain/report.test.ts` | `fence` overflows (finding 2). Markdown output of user text is a reasoned risk, as documented. |
| C-15 Sketches make no network requests | `src/ui/sketches/react/assets.ts`, `esbuild.config.mjs` plugin, `SketchCanvas.tsx` (embed definitions empty, inline asset store, url handlers replaced), `src/domain/sketches.ts` sanitiser, `apply-snapshot.ts`, `scripts/check-bundle.mjs` | `tests/ui/sketches/assets.test.ts`, `tests/domain/sketches.test.ts`, `tests/ui/sketches/apply-snapshot.test.ts`, `tests/build/check-bundle.test.ts`, `tldraw-lockstep.test.ts` | Holds for loads. Not covered: link opening (finding 1). Guard is single-host (finding 6). Network behaviour was verified manually, not by an automated test. |
| C-16 | retired | n/a | No code left (grep for `getPlugin` is empty). |
| C-17 Project notes | `NotePreview.svelte` (`MarkdownRenderer.render` into a detached element), `note-markdown.ts`, `note-report.ts`, `ProjectStore` notes | `tests/ui/notes/NotePreview.test.ts`, `tests/domain/note-markdown.test.ts`, `tests/services/note-report.test.ts`, `ProjectStore.notes.test.ts` | Linear claim holds per text but not per note (finding 8). Remote-content risk is documented and accepted. |
| C-18 Stencils | `excalidraw-library.ts` (validated numbers, hex colors, escaped text only), `excalidraw-shapes.ts`, `stencils.ts` (`parseGroup`, `THUMBNAIL`), `StencilStore`, `stencil-import.ts` | `tests/domain/excalidraw-library.test.ts`, `excalidraw-shapes.test.ts`, `stencils.test.ts`, `tests/storage/StencilStore.test.ts`, `tests/services/stencil-import.test.ts`, `StencilPanel.test.ts` | Sound. I read every interpolation in the converter; all go through `fmt`, `color`, `escapeText` or fixed strings. |
| C-19 Save outside the vault | `src/services/save-outside.ts` (path only from `showSaveDialog`), callers in `export-report.ts`, `DiagramEditor.svelte`, `SketchEditor.svelte` | `tests/services/save-outside.test.ts` and the UI tests cited in section 7 | Sound. `window.require` is used only here and in `pdf.ts`. |

---

## Reviewed and found sound

- **Network surface.** `requestUrl` exists only in `src/services/kroki.ts`; no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `window.open`, `shell.openExternal` or `eval` in `src/`. `KrokiClient.check` refuses Mermaid, unknown types and empty source; `call` re-checks `enabled` before and after the request; the cache is keyed by URL, type and source.
- **Kroki URL handling.** `normalizeKrokiUrl` accepts only `http:` and `https:`, rebuilds from `url.origin`, so `https://kroki.io@evil.com` is stored and confirmed as `https://evil.com`, credentials, query and hash are dropped. The type in the request path is checked against a fixed table. Error text is capped at 500 characters and shown through a text binding.
- **Settings tab.** Confirmation on enable and on a host change; a declined change restores the field; the license key field is a password input, is never echoed in a Notice, and is length-capped on save and load.
- **HTML and SVG sinks.** No `innerHTML`, `{@html}`, `srcdoc`, `insertAdjacentHTML` or `createContextualFragment` in `src/`. Kroki and Mermaid SVG reach the screen only as `<img src="data:...">` (`DiagramPreview.svelte`, `ZoomableImage.svelte`); the Mermaid preview goes through `MarkdownRenderer.render` into a detached element. `DOMParser` is used only on detached documents and only to read errors or sizes. Stencil thumbnails and placed pictures are `data:` images.
- **PDF report.** `escapeHtml` covers `&`, `<`, `>` and `"` and is used in text and double-quoted attributes only; image URLs are `data:` URLs built from bytes; width and height are validated integers; the CSP is `default-src 'none'; img-src data:; style-src 'unsafe-inline'`; the window has `sandbox`, `javascript: false`, `contextIsolation`, no Node integration; the URL is size-capped and the window is destroyed in `finally`.
- **Note embeds in reports.** Targets with a URL scheme (including `c:`) become placeholders; targets resolve only through `metadataCache.getFirstLinkpathDest`; images are capped at 512 KB and typed by extension; no network call is made by `renderNoteBlocks` except Kroki when enabled.
- **Stencil and library import.** Files come only from the system picker, size-limited; the converter emits SVG from clamped finite numbers, strict hex colors and escaped text; the editable-shapes converter emits tldraw's own fixed names; `parseGroup` type-checks every field, thumbnails match an anchored linear regex; `StencilStore` validates the folder on every call, re-reads before writing and never overwrites non-stencil files.
- **Sketch loads.** Every load and paste goes through `sanitizeSketchSnapshot` / `sanitizeSketchRecord`; `isRemote` treats anything that is not `data:` after `trim()` as remote, so `blob:`, `asset:`, protocol-relative and control-character-prefixed values are neutralised; the asset store resolves only `data:` URLs; the `url` content and asset handlers are replaced; embeds have no definitions; "Insert embed" is removed; `users` is null so no user record is written.
- **Save outside the vault.** The path is whatever the system dialog returns, nothing else; cancelled or empty means nothing is written; `suggestedName` strips separators, control characters and leading dots; no path is stored.
- **Export writes.** `writeExport` allow-lists the export locations and refuses dot segments.
- **Dependencies.** `npm audit`: 0 vulnerabilities (all and production-only). The lockfile has no non-registry `resolved` URLs; only `esbuild` and `fsevents` have install scripts. `tldraw` and `@tldraw/assets` are pinned to one exact version and tested in lockstep; Dependabot groups them.
- **Build.** `esbuild.config.mjs` inlines `@tldraw/assets` as data URLs, defines `NODE_ENV`, keeps `obsidian`, `electron` and CodeMirror external, and minifies in production; the guard runs in `npm run build`, which CI and the release job both run; `isEntryPoint` compares real paths so a symlinked checkout does not skip it.
- **Scripts.** `install.sh`, `install.ps1`, `uninstall.sh`, `uninstall.ps1` quote their paths, read the plugin id from `manifest.json`, and `rm -rf` only `<vault>/.obsidian/plugins/<id>` after checking the id is a non-empty string. `release.sh` and `version-bump.mjs` bump the four files consistently.
- **Workflows.** CI uses `pull_request`, not `pull_request_target`, and no secrets. The release triggers on pushes to `master` that touch `manifest.json`, skips when the release already exists, and uses a job-scoped `contents: write` only.
- **Threat model evidence.** All 48 test names quoted in section 7 exist in `tests/`; the cited source files exist (the two that do not, `src/services/excalidraw.ts` and its manual-checks file, are in historical log rows for the removed adapter).
