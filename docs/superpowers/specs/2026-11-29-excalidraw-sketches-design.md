# Excalidraw sketches: design

Date: 2026-11-29. Status: approved design, awaiting spec review. Target version: 0.14.0 (feature).

## 1. Goal

When the [Excalidraw community plugin](https://github.com/zsviczian/obsidian-excalidraw-plugin) is installed and enabled, the Sketches module can create, list, open, export and delete Excalidraw drawings alongside tldraw sketches. Without Excalidraw, Sketches behaves exactly as today.

## 2. Scope

In scope:

- choosing tldraw or Excalidraw when creating a sketch;
- listing Excalidraw drawings in the project's `sketches/` folder next to `.tldr` files;
- opening an Excalidraw drawing in Excalidraw's own view;
- exporting an Excalidraw drawing as SVG, PNG with a white background, or transparent PNG into `sketches/exports/`;
- deleting an Excalidraw drawing;
- a clear state when Excalidraw is missing or its API lacks a function.

Out of scope:

- editing Excalidraw drawings inside the Sketches panel (Excalidraw draws into its own view; saving, autosave and disk conflicts are Excalidraw's responsibility);
- converting between `.tldr` and Excalidraw formats;
- Excalidraw drawings elsewhere in the vault (only the project's `sketches/` folder);
- including sketches in the architecture report (unchanged: sketches are not in the report today).

## 3. Behaviour

### 3.1 Detecting Excalidraw

Excalidraw is "available" when `app.plugins.getPlugin("obsidian-excalidraw-plugin")` returns the plugin (Obsidian returns only enabled plugins). Each feature additionally requires the specific API function it uses (§4.1). Availability is re-read when the Sketches view gains focus, as Kroki's state is in the Diagrams module, so enabling Excalidraw in settings takes effect without a reload.

### 3.2 Creating

- The New sketch dialog gains an **Editor** dropdown, with options **tldraw** and **Excalidraw**, default **tldraw**, and a (?) help entry (`sketch.editor`). The dropdown appears only when Excalidraw can create drawings (§4.1).
- **tldraw:** unchanged (`ProjectStore.createSketch`).
- **Excalidraw:** the plugin picks a base name with `slugify(title)`, suffixed `-2`, `-3`, … until no file in `sketches/` uses that base with any sketch extension (`.tldr`, `.excalidraw.md`, `.excalidraw`). It calls Excalidraw's `create({ filename: base, foldername: "<project>/sketches", onNewPane: true })`. Excalidraw writes the file in its configured format (normally `<base>.excalidraw.md`) and opens it in a new tab. The plugin then touches `architect.json`, as other creates do, and routes the Sketches view to the new file.
- If `create` throws, a Notice shows "Excalidraw couldn't create the sketch: <message>" and the dialog stays open.

### 3.3 Listing

- `sketches/` lists `.tldr`, `.excalidraw.md` and `.excalidraw` files, newest first, as today.
- Each entry knows its **engine**: `tldraw` or `excalidraw`, from the file name.
- The title strips the extension (`Context map.excalidraw.md` → "Context map").
- Excalidraw entries show a small **Excalidraw** pill (`ac-badge ac-badge-purple ac-badge-plain`) after the title.
- Excalidraw drawings are listed whether or not Excalidraw is installed.

### 3.4 Opening an Excalidraw sketch

Selecting an Excalidraw entry shows an **Excalidraw sketch panel** in the Sketches view, not the tldraw editor:

- header: ← back, the title, the Excalidraw pill, **Export** and **Delete** (as in the tldraw editor);
- body: a short line, "This sketch is edited in Excalidraw.", and an **Open in Excalidraw** button that calls `openFileInNewOrAdjacentLeaf(file)` (fallback: `workspace.getLeaf("tab").openFile(file)`).
- When Excalidraw is unavailable: Open and Export are hidden, and the body reads "Install or enable the Excalidraw plugin to edit or export this sketch." Delete still works.

### 3.5 Exporting

- **Export** opens the existing export-format dialog with the tldraw sketch formats: SVG (vector), PNG (white background), PNG (transparent).
- The plugin obtains a fresh scripting instance with `getAPI()`, then:
  - SVG: `createSVG(path, true, { withBackground: true, withTheme: false })`, serialised with `XMLSerializer` to text;
  - PNG: `createPNG(path, 2, { withBackground: true, withTheme: false })`, a `Blob`, read as an `ArrayBuffer`;
  - transparent PNG: as PNG with `withBackground: false`.
- The result is written with `ProjectStore.writeExport` to `sketches/exports/<file name>.svg`, `.png` or `.transparent.png`, through the existing allow-list, with the existing "Replace the existing export?" prompt.
- Errors show a Notice and leave the dialog open. An empty drawing exports whatever Excalidraw returns.
- The exported SVG is never inserted into the page; it is only written to a file.

### 3.6 Deleting

Delete uses the tldraw editor's confirmation ("Delete this sketch?", "The sketch file will be removed from the project folder.") and `ProjectStore.deleteSketch`, which trashes the file with `fileManager.trashFile` and touches `architect.json`.

## 4. Architecture

### 4.1 Excalidraw adapter: `src/services/excalidraw.ts`

The only module that touches the Excalidraw plugin. It exports a small interface the rest of the plugin uses:

```ts
export interface ExcalidrawApi {
  canCreate: boolean;
  canOpen: boolean;
  canExport: boolean;
  create(folder: string, baseName: string): Promise<void>;
  open(file: TFile): void;
  exportSvg(file: TFile): Promise<string>;
  exportPng(file: TFile, transparent: boolean): Promise<ArrayBuffer>;
}

export function excalidrawApi(app: App): ExcalidrawApi | null;
```

- `excalidrawApi` returns `null` when the plugin is absent.
- Each `can*` flag is true only when the functions it needs exist (`typeof … === "function"`): `getAPI` and `create` for creating; `getAPI`, `createSVG` and `createPNG` for exporting; opening always works through the Obsidian fallback.
- Every call gets a fresh instance through `getAPI()` (falling back to the plugin's `ea`), so the plugin never disturbs a shared scripting state.
- The existing `excalidrawPluginInstalled` in `src/ui/diagrams/excalidraw.ts` is reimplemented on top of this adapter, so detection lives in one place.

### 4.2 Domain: `src/domain/sketches.ts`

- `SketchEngine = "tldraw" | "excalidraw"`; `SketchInfo` gains `engine`.
- `EXCALIDRAW_EXTENSIONS = [".excalidraw.md", ".excalidraw"]`.
- `sketchEngine(fileName)`, `isExcalidrawSketchName(name)` and `isAnySketchName(name)`, with the same safety rules as `isValidSketchFileName` (no leading dot, no slashes).
- `sketchTitle` strips any sketch extension.
- `uniqueSketchBase(title, taken)` returns a base name free across all sketch extensions.
- tldraw-only functions (`parseSketch`, `serializeSketch`, `isValidSketchFileName`) are unchanged.

### 4.3 Storage: `ProjectStore`

- `listSketches` lists both engines.
- `sketchFile(fileName)` and `deleteSketch(fileName)` accept either engine.
- `readSketch`, `saveSketch` and `createSketch` stay tldraw-only.
- New: `touchSketches()`, which touches `architect.json` after Excalidraw creates a file.
- No new write path: Excalidraw writes the drawing itself, and exports use `writeExport`.

### 4.4 UI

- `NewSketchModal` gains the Editor dropdown (§3.2), and its callback receives the chosen engine.
- `SketchesModule` passes the engine to the list, creates through the adapter for Excalidraw, and routes selection by engine:
  - tldraw → `SketchEditor` (unchanged);
  - Excalidraw → a new `ExcalidrawSketch.svelte` (§3.4–3.6).
- `FileList` items gain an optional `badge` for the Excalidraw pill.
- A new field-help entry: `sketch.editor`.

## 5. Security and threat model

- **New capability: calling a third-party plugin's API.** This is a local trust boundary with no network. Excalidraw's code runs with the same privileges as this plugin either way. The adapter limits what is called to the functions in §4.1 and checks each one before use.
- **File writes:** Excalidraw writes the drawing file into the project's `sketches/` folder at the plugin's request. Exports are written by this plugin through the existing `writeExport` allow-list (`sketches/exports/*`). No new allow-list entries.
- **DOM:** no exported SVG is inserted into the page, and there is no `innerHTML`.
- **Network:** this plugin makes no requests. Exporting a drawing that embeds remote images or links may cause **Excalidraw** to fetch those images while rendering. That is Excalidraw's behaviour, triggered by a user action, and is documented as a reasoned risk in the threat model.
- **Threat model updates:**
  - a new control, C-16, for the Excalidraw adapter boundary;
  - a TB note on the third-party plugin API;
  - a §11 row;
  - the AGENTS.md rule that only `src/services/excalidraw.ts` may touch the Excalidraw plugin.

## 6. Testing

Automated tests (Vitest, jsdom, with a fake Excalidraw plugin object; the real plugin is never loaded):

- **domain:** engine detection, titles, `uniqueSketchBase` across extensions, and rejection of unsafe names;
- **adapter:**
  - `null` without the plugin;
  - `can*` flags off when functions are missing;
  - `create` passes folder and base name;
  - SVG is serialised to text;
  - PNG and transparent PNG pass the right settings;
  - a fresh `getAPI()` instance per call;
- **store:** listing both engines, and deleting an Excalidraw sketch;
- **NewSketchModal:** no Editor dropdown without Excalidraw; with it, choosing Excalidraw calls the adapter;
- **SketchesModule:**
  - the Excalidraw pill in the list;
  - the panel's Open, Export and Delete;
  - the unavailable state;
  - the tldraw path unchanged;
- **field help:** `sketch.editor` covered by the existing completeness test.

Manual checks: a new `docs/testing/excalidraw-sketches-manual-checks.md`, run in real Obsidian with Excalidraw installed:

- create from the dialog, with the file appearing in `sketches/` and opening in Excalidraw;
- the list shows the pill;
- Open in Excalidraw;
- the three exports open correctly;
- Delete;
- disabling Excalidraw shows the unavailable state;
- a drawing with a remote image: record whether Excalidraw fetches it on export.

## 7. Risks and open points

- **API drift.** The typings checked are for Excalidraw 1.9.14, while current releases are 2.x. The functions used have stayed the same, and the adapter's checks degrade gracefully, but the manual checks are the real confirmation. The plan's first task verifies `create`'s return value and the extension it appends against Excalidraw's current source.
- **Configured file format.** If Excalidraw is set to the legacy `.excalidraw` format, those files are listed too. No setting is needed.
- **Diagrams module overlap.** `.excalidraw` files in `diagrams/` stay a Diagrams feature. Only `sketches/` is affected.

## 8. Decisions

1. tldraw stays; Excalidraw is an optional second editor (the user chose "Offer both").
2. Excalidraw drawings open in Excalidraw's own view; the Sketches panel shows Open, Export and Delete.
3. Exports reuse the tldraw sketch formats and the `sketches/exports/` location.
4. All Excalidraw access goes through one adapter that checks each function before use.
