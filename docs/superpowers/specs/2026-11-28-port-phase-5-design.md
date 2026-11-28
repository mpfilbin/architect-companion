# Architect Companion port — Phase 5 design: Sketches (tldraw)

Date: 2026-11-28
Status: Approved 2026-11-28 (open-question recommendations accepted; see the Decisions section at the end).
Builds on: Phases 1–4. This phase relies on Phase 2's routing and item-editor conflict handling, and on Phase 4's `services/` layer and `diagrams/exports`-style export convention.
Version: minor bump (0.5.x → 0.6.0).

## 1. Context and whole-port decision

The whole-port decision (Phase 1 §2) was: **embed tldraw as a React island mounted from Svelte; existing `.tldr` files keep working.** React and tldraw are used only for this module.

**What the app does** (`renderer/views/sketches-view.tsx`):

- Each sketch is `<project>/sketches/<slug>.tldr`, containing the JSON of `getSnapshot(editor.store)` (a `TLEditorSnapshot`). This is **not** tldraw's `.tldr` file-format envelope.
- `loadSnapshot` runs on mount. A file that fails to load shows a blank canvas and the error "This sketch file could not be opened. A blank canvas is shown instead."
- Changes are saved 700 ms after the last user edit to the document (`store.listen`, source `user`, scope `document`).
- Export offers SVG, PNG, transparent PNG, JPEG, WebP and PDF, at 2× scale. An empty canvas shows "Draw something before exporting."
- New-sketch modal: Name, with placeholder "Context sketch". Delete asks for confirmation.

This phase is the **largest change to the plugin's footprint**: new runtime dependencies (React, ReactDOM, tldraw), a much bigger `main.js`, global CSS, and third-party code that by default reaches the network. §5 and §8 deal with those.

## 2. Scope

In scope:

- the Sketches module: list, new, open and edit, autosave, delete, export to SVG and PNG;
- the "New sketch" command;
- Overview's Sketches tile is enabled;
- build changes needed to bundle React and tldraw.

Out of scope:

- real-time collaboration;
- importing images from the web, such as pasted URLs that tldraw would unfurl (§5.3);
- JPEG, WebP and PDF export (§10).

## 3. Behavior

- **List.** `<project>/sketches/*.tldr`, newest first, with the title from the file name.
- **New sketch.** File name `slugify(name).tldr`, with collision suffixing as for diagrams. It starts with an empty snapshot (`{}`, as the app writes) and loads as a blank canvas.
- **Editor.** A full-bleed tldraw canvas fills the module pane. The tldraw instance is keyed by file name.
- **Autosave.** 700 ms after the last user document change, `getSnapshot` → JSON → write (`JSON.stringify(snapshot, null, 2) + "\n"`, as the app's `writeJsonAtomic`).
  - A pending save is flushed when the user switches sketch, switches module, or the view closes.
- **External change while open:**
  - If the file changes on disk and there are no unsaved canvas changes, the snapshot is reloaded in place.
  - If there are unsaved changes, the Phase 2 banner appears with Reload or Keep editing.
  - If the file is deleted, the editor closes with "That sketch no longer exists".
- **Load failure.** The app's blank-canvas error message is shown. The broken file is **not overwritten** until the user draws something, which sends the save through a confirmation: "This sketch couldn't be read. Saving will replace it with the current canvas." The app overwrote it silently on the next change.
- **Delete.** A confirmation, then `fileManager.trashFile`.
- **Export.**
  - SVG uses `editor.getSvgString`. PNG and transparent PNG use `editor.toImage` with `{ format: "png", background, scale: 2 }`.
  - Files are written to `<project>/sketches/exports/<slug>.<ext>`, after a replace confirmation.
  - An empty canvas shows "Draw something before exporting."
- **Theme.** The canvas follows Obsidian's light or dark theme (`body.theme-dark`) through tldraw's user preferences, and updates on the `css-change` workspace event.

## 4. Architecture

```
src/ui/sketches/
  SketchesModule.svelte      list + editor shell (Svelte)
  SketchHost.svelte          owns a <div>; mounts/unmounts the React island; bridges props/events
  NewSketchModal.ts, ExportSketchModal.ts
  react/
    mountSketch.tsx          createRoot(el).render(<SketchCanvas …/>); returns { update, unmount }
    SketchCanvas.tsx         <Tldraw> with onMount: loadSnapshot, store.listen → onChange
src/services/tldraw-assets.ts  self-hosted asset URLs (§5.2)
```

**Boundary.** The Svelte side does all I/O through `ProjectStore`. The island is a pure UI component with this interface:

```ts
mountSketch(el: HTMLElement, props: {
  snapshot: unknown;
  colorScheme: "light" | "dark";
  onChange(snapshot: unknown): void;
  onLoadError(message: string): void;
}): {
  update(props: Partial<{ snapshot: unknown; colorScheme: "light" | "dark" }>): void;
  exportSvg(): Promise<string | null>;
  exportPng(transparent: boolean): Promise<Blob | null>;
  unmount(): void;
};
```

- No React code imports `obsidian`.
- No Svelte code imports `react` or `tldraw`.
- Unmounting is guaranteed: the root is unmounted in `SketchHost`'s `onDestroy`, and the plugin's `onunload` removes any roots still mounted.

**Storage.** `ProjectStore` adds `listSketches`, `readSketch` (returns `{ snapshot: unknown, problem?: string }`), `createSketch`, `saveSketch` and `deleteSketch`. File names are validated as `*.tldr` with no separators and no leading dot, failing with "Sketch file name is not valid". Exports use Phase 4's `writeExport`.

## 5. Build, size, CSS and network

### 5.1 Dependencies and build

- **Dependencies:** `react`, `react-dom`, `tldraw` (pinned to the major version the app used, `^4.2`), and `@types/react`.
- **TypeScript:** `tsconfig.json` gets `"jsx": "react-jsx"` and `src/**/*.tsx` in `include`.
- **esbuild:**
  - turn on `treeShaking: true`. It is currently `false`, copied from ribbon-bar, and with tldraw that would bundle everything;
  - define `process.env.NODE_ENV` as `"production"` for production builds.

  Changes to `esbuild.config.mjs` are security-sensitive under `AGENTS.md` and are listed in the PR.
- **Size budget:** record the `main.js` size before and after in the PR. Target under 4 MB minified; see §11 Q2.

### 5.2 Assets: no CDN

By default tldraw loads fonts, icons and translations from its CDN. The plugin must not make that request.

- Assets are bundled through tldraw's self-hosting path, with asset imports inlined as data URLs by esbuild `loader` rules for `.woff2`, `.svg` and `.json`. They are passed to `<Tldraw assetUrls={…}>`.
- A test fails the build if the bundle contains `cdn.tldraw.com`, or any other `https://` asset base that tldraw would fetch at runtime.

### 5.3 Other tldraw network paths

- Pasting a URL normally creates a bookmark shape and fetches the page to unfurl it. The external-content handlers for `url` are overridden to create plain text instead.
- Image and video assets that are pasted or dropped are stored inline in the snapshot, as in the app. They are never uploaded.
- Any links in the watermark or license UI open only when the user clicks them.

### 5.4 CSS

`tldraw/tldraw.css` is global. It is imported as a string (esbuild `loader: { ".css": "text" }`) and injected as a `<style id="ac-tldraw-css">` element:

- when the first sketch mounts;
- removed when the last one unmounts, and in `onunload`.

That way it doesn't affect Obsidian when no sketch is open. The container gets `.ac-sketch`, and the plugin's own overrides stay prefixed with `ac-`.

### 5.5 Keyboard

tldraw handles shortcuts inside its container. Obsidian's global hotkeys, such as the command palette, must still work. Decide by manual test whether `keydown` propagation needs filtering at the host element; see §9.

## 6. Licensing

tldraw 4.x needs a license key for production use, and shows a watermark without one. The app shipped without a key and the watermark visible. That was its documented choice for personal use.

This plugin is distributed through GitHub releases, so the license terms decide whether shipping it with the watermark is allowed. See §11 Q1; the answer is **required before planning**.

## 7. Error handling

| Situation | Behavior |
|---|---|
| `.tldr` unreadable or invalid JSON | Blank canvas with the app's message, and the file is protected from overwrite (§3) |
| `loadSnapshot` throws on schema mismatch | Same as above |
| Save fails | Notice with the error; canvas changes are kept, and the next change retries |
| Export of an empty canvas | "Draw something before exporting." |

## 8. Security and threat model

- **New third-party runtime code in `main.js`** (React, tldraw), with no install scripts. This is reviewed as a dependency addition (TB-7 / supply chain), and its licence is recorded.
- **Network.** There must be none: assets are self-hosted (§5.2), URL unfurling is disabled (§5.3), and a test guards both. This adds a threat-model control C-15 "Sketches make no network requests".
- **DOM.** tldraw renders its own DOM, including user-provided SVG and images in shapes, inside the plugin's container. Shapes come from the user's own `.tldr` files. A crafted shared `.tldr` is a hostile input: tldraw sanitizes pasted SVG, but this is recorded as a reasoned risk (E-1 blast radius) and covered by the manual test plan.
- **Global CSS** is injected only while a sketch is open (§5.4).
- **File writes:** `sketches/*.tldr` and `sketches/exports/*`, through `projectPath` (C-1).
- **`esbuild.config.mjs` changes** (§5.1) are flagged in the PR.

## 9. Testing

- **Store:**
  - sketch create with collision suffixing, read, save and delete;
  - name validation;
  - an unreadable file reports a problem and is not overwritten without confirmation.
- **Island boundary:**
  - `SketchHost` tests use a stubbed `mountSketch`: mount on open, `update` on theme change, `unmount` on destroy and on plugin unload, and that a pending save is flushed on switch;
  - one jsdom smoke test mounts the real `SketchCanvas`, with `ResizeObserver` and canvas polyfilled. If that proves impractical, record it and rely on the manual test.
- **Build guard:** a test greps the production `main.js` for `cdn.tldraw.com` and fails if it is found.
- **Manual (real Obsidian):**
  - opening `.tldr` files created by the app;
  - drawing, autosave, and reopening;
  - light and dark themes;
  - Obsidian hotkeys while the canvas has focus;
  - export SVG and PNG;
  - no network requests during a session (DevTools Network panel);
  - plugin load time with the bigger bundle.

## 10. Deliberate differences from the app

1. A broken sketch file is protected from silent overwrite.
2. Export formats are reduced to SVG, PNG and transparent PNG (JPEG, WebP and PDF are dropped), and exports are written into the vault.
3. URL unfurling is disabled (no network).

## 11. Open questions

1. **(Blocking) tldraw licence for a distributed plugin.** Options:
   - (a) obtain a license key; it would be embedded in a public plugin, so check whether the terms allow that;
   - (b) ship with the watermark, if the hobby or non-commercial terms allow distribution;
   - (c) replace tldraw with an MIT-licensed canvas;
   - (d) defer Sketches and point users to Obsidian Canvas or the Excalidraw plugin.

   This needs your decision, after reading tldraw's current licence.
2. **(Blocking) Bundle size.** tldraw plus React adds several MB to `main.js`, which Obsidian parses at every startup, even for users who never open a sketch. Is that acceptable? If not, options:
   - (a) split Sketches into a separate companion plugin;
   - (b) lazy-load a second bundle from the plugin folder. That needs extra release assets and an `eval`-like load, which is a security concern.

   Recommendation: (a), if the size is over budget.
3. **The `.tldr` format.** Keep the app's raw `TLEditorSnapshot` JSON for compatibility, or switch to tldraw's official `.tldr` envelope so the files also open on tldraw.com? Recommendation: keep reading both, keep writing the app's format, and offer "Export as tldraw file" later.
4. **Obsidian file association.** Should `.tldr` files open in the Sketches editor when clicked in the file explorer (`registerExtensions(["tldr"], …)`)? That could conflict with other tldraw plugins. Recommendation: no; open them only from the module.

## 12. Decisions (2026-11-28)

1. **Licence: deferred.** The plugin is not being published yet, so it ships with the watermark for personal use. Revisit this before any public release.
2. **Bundle size: accepted for now.** Measure load time in real use, then decide whether to split Sketches into a companion plugin.
3. The app's snapshot format is kept for writing, and both formats are read.
4. There is no `.tldr` file association.
