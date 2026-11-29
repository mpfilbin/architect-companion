# Excalidraw Sketches Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When the Excalidraw community plugin is installed, Sketches can create, list, open, export and delete Excalidraw drawings alongside tldraw sketches.

**Architecture:** One adapter, `src/services/excalidraw.ts`, is the only code that touches the Excalidraw plugin. It checks each ExcalidrawAutomate function before calling it, and uses a fresh `getAPI()` instance per call. The domain and storage learn a second sketch engine based on the file name. The Sketches module routes Excalidraw files to a small panel (Open, Export, Delete) instead of the tldraw editor.

**Tech Stack:** TypeScript, Svelte 5 (runes), Obsidian API, Vitest + jsdom.

**Spec:** `docs/superpowers/specs/2026-11-29-excalidraw-sketches-design.md`

## Global Constraints

- Work and commit directly on `master` (the user's standing preference while the plugin is unpublished). Never push.
- Every commit uses Conventional Commits and ends with a blank line, then exactly `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `npm run typecheck`, `npm test` and `npm run build` (which ends with `bundle guard: ok`) must pass before each commit. Output must be warning-free. The repo's `.tool-versions` selects Node 24.21.0.
- Only `src/services/excalidraw.ts` may access the Excalidraw plugin (`app.plugins.getPlugin("obsidian-excalidraw-plugin")`).
- No `innerHTML`, no `{@html}`, no network requests, no new npm dependencies.
- Domain files stay pure: no `obsidian`, Svelte or DOM imports in `src/domain/`. The ported files `catalog`, `checks`, `risks`, `traceability` and `health` are not modified.
- Exports are written only through `ProjectStore.writeExport` to `sketches/exports/<file name><suffix>`, with suffixes `.svg`, `.png` and `.transparent.png`.
- In jsdom tests, synthetic events use `{ bubbles: true }`. Tests never load the real Excalidraw plugin; they use a fake plugin object.
- The version bump happens only in the last task: `npm version minor --no-git-tag-version`, then `node version-bump.mjs`, then `npm install`, committed on its own as `chore: update version to 0.14.0`.

## Verified ExcalidrawAutomate facts (current `master` source, `src/shared/ExcalidrawAutomate.ts`)

- `create({ filename, foldername, onNewPane })` returns `Promise<string>`, the new file's vault path. A `filename` that doesn't end in `.md` gets `.excalidraw.md` appended. With `onNewPane: true` it also opens the drawing.
- `createSVG(templatePath, embedFont, exportSettings)` returns `Promise<SVGSVGElement>`. `createPNG(templatePath, scale, exportSettings)` returns `Promise<Blob>`. `exportSettings` is `{ withBackground: boolean; withTheme: boolean }`.
- `getAPI()` returns a new instance and registers it in `plugin.eaInstances`. `destroy()` exists, so call it when done.
- The plugin exposes its base instance as `plugin.ea`.

## File map

| File | Change |
|---|---|
| `src/domain/sketches.ts` | Engine type, Excalidraw extensions, name checks, titles, `uniqueSketchBase` |
| `src/storage/ProjectStore.ts` | List and delete both engines; `sketchFolder()`, `touchSketches()` |
| `src/services/excalidraw.ts` (new) | The adapter |
| `src/ui/diagrams/excalidraw.ts` | `excalidrawPluginInstalled` delegates to the adapter |
| `src/ui/components/FileList.svelte` | Optional `badge` per item |
| `src/ui/sketches/NewSketchModal.ts` | Editor dropdown |
| `src/ui/field-help.ts` | `sketch.editor` |
| `src/ui/sketches/ExcalidrawSketch.svelte` (new) | The Excalidraw sketch panel |
| `src/ui/sketches/SketchesModule.svelte` | Engine routing, Excalidraw create, availability refresh |
| `styles.css` | Badge spacing in the list; panel spacing |
| Docs | Threat model C-16, AGENTS.md, README, manual checks |

---

### Task 1: Sketch engines in the domain

**Files:**
- Modify: `src/domain/sketches.ts`
- Test: `tests/domain/sketches.test.ts` (append)

**Interfaces:**
- Produces:
  - `type SketchEngine = "tldraw" | "excalidraw"`
  - `SketchInfo.engine: SketchEngine`
  - `EXCALIDRAW_EXTENSIONS: string[]`
  - `isExcalidrawSketchName(name: string): boolean`
  - `isAnySketchName(name: string): boolean`
  - `sketchEngine(fileName: string): SketchEngine`
  - `sketchTitle(fileName: string): string` (now handles Excalidraw names)
  - `uniqueSketchBase(title: string, taken: (fileName: string) => boolean): string`

- [ ] **Step 1: Write the failing tests** (append to `tests/domain/sketches.test.ts`, adding the new names to its import from `../../src/domain/sketches`)

```ts
describe("sketch engines", () => {
  it("recognises Excalidraw drawings by name, safely", () => {
    expect(isExcalidrawSketchName("map.excalidraw.md")).toBe(true);
    expect(isExcalidrawSketchName("map.excalidraw")).toBe(true);
    expect(isExcalidrawSketchName(".excalidraw.md")).toBe(false);
    expect(isExcalidrawSketchName(".hidden.excalidraw.md")).toBe(false);
    expect(isExcalidrawSketchName("a/b.excalidraw.md")).toBe(false);
    expect(isExcalidrawSketchName("notes.md")).toBe(false);
    expect(isExcalidrawSketchName("board.tldr")).toBe(false);
  });

  it("accepts either engine and reports which", () => {
    expect(isAnySketchName("board.tldr")).toBe(true);
    expect(isAnySketchName("map.excalidraw.md")).toBe(true);
    expect(isAnySketchName("readme.md")).toBe(false);
    expect(sketchEngine("board.tldr")).toBe("tldraw");
    expect(sketchEngine("map.excalidraw.md")).toBe("excalidraw");
    expect(sketchEngine("map.excalidraw")).toBe("excalidraw");
  });

  it("titles Excalidraw drawings without their extension", () => {
    expect(sketchTitle("context-map.excalidraw.md")).toBe("Context Map");
    expect(sketchTitle("context-map.excalidraw")).toBe("Context Map");
    expect(sketchTitle("Drawing 2026-11-29 10.15.excalidraw.md")).toBe("Drawing 2026-11-29 10.15");
    expect(sketchTitle("new-board.tldr")).toBe("New Board");
  });

  it("picks a base name free across every sketch extension", () => {
    const files = new Set(["context-map.tldr", "context-map-2.excalidraw.md", "context-map-3.excalidraw"]);
    expect(uniqueSketchBase("Context map", (name) => files.has(name))).toBe("context-map-4");
    expect(uniqueSketchBase("Fresh", () => false)).toBe("fresh");
    expect(() => uniqueSketchBase("   ", () => false)).toThrow("Sketch name is required");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/domain/sketches.test.ts`
Expected: FAIL. `isExcalidrawSketchName` and the other new names are not exported.

- [ ] **Step 3: Implement** in `src/domain/sketches.ts`

Replace the `SketchInfo` interface with:

```ts
export type SketchEngine = "tldraw" | "excalidraw";

/** File names the Excalidraw plugin uses: its Markdown format and the legacy raw format. */
export const EXCALIDRAW_EXTENSIONS = [".excalidraw.md", ".excalidraw"];

export interface SketchInfo {
  fileName: string;
  title: string;
  /** Which editor owns the file, from its name. */
  engine: SketchEngine;
  /** File modification time, ms. */
  updatedAt: number;
}
```

Add after `isValidSketchFileName`:

```ts
function isSafeName(name: string): boolean {
  return typeof name === "string" && name !== "" && !name.startsWith(".") && !name.includes("/") && !name.includes("\\");
}

export function isExcalidrawSketchName(name: string): boolean {
  return isSafeName(name) && EXCALIDRAW_EXTENSIONS.some((ext) => name.endsWith(ext) && name.length > ext.length);
}

export function isAnySketchName(name: string): boolean {
  return isValidSketchFileName(name) || isExcalidrawSketchName(name);
}

export function sketchEngine(fileName: string): SketchEngine {
  return isExcalidrawSketchName(fileName) ? "excalidraw" : "tldraw";
}
```

Replace `sketchTitle` with:

```ts
export function sketchTitle(fileName: string): string {
  const ext = EXCALIDRAW_EXTENSIONS.find((candidate) => fileName.endsWith(candidate));
  if (!ext) return diagramTitle(fileName);
  const base = fileName.slice(0, -ext.length);
  // Names the user typed in Excalidraw keep their spelling; our slugs become Title Case.
  if (/\s/.test(base)) return base;
  return base
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
```

Add after `sketchFileName`:

```ts
/** A slug base name that no sketch file uses with any extension (.tldr, .excalidraw.md, .excalidraw). */
export function uniqueSketchBase(title: string, taken: (fileName: string) => boolean): string {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("Sketch name is required");
  const base = slugify(trimmed);
  const used = (candidate: string) => [SKETCH_EXTENSION, ...EXCALIDRAW_EXTENSIONS].some((ext) => taken(`${candidate}${ext}`));
  let candidate = base;
  for (let suffix = 2; used(candidate); suffix += 1) candidate = `${base}-${suffix}`;
  return candidate;
}
```

- [ ] **Step 4: Fix `SketchInfo` producers so the typecheck passes.** `ProjectStore.sketchInfo` must now set `engine`. In `src/storage/ProjectStore.ts`, change the import from `../domain/sketches` to add `sketchEngine`, and change `sketchInfo` to:

```ts
  private sketchInfo(file: TFile): SketchInfo {
    return { fileName: file.name, title: sketchTitle(file.name), engine: sketchEngine(file.name), updatedAt: file.stat.mtime };
  }
```

Run `npm run typecheck`. Any test fixture typed as `SketchInfo` or `SketchDoc` that now lacks `engine` needs `engine: "tldraw"` added.

- [ ] **Step 5: Run the tests**

Run: `npx vitest run tests/domain/sketches.test.ts` and then `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/domain/sketches.ts src/storage/ProjectStore.ts tests
git commit -m "feat(sketches): recognise Excalidraw drawings as a second sketch engine

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Storage lists and deletes both engines

**Files:**
- Modify: `src/storage/ProjectStore.ts` (`listSketches`, `sketchFile`, `deleteSketch`; new `sketchFolder`, `touchSketches`, `existingAnySketch`)
- Test: `tests/storage/ProjectStore.sketches.test.ts` (append)

**Interfaces:**
- Consumes (Task 1): `EXCALIDRAW_EXTENSIONS`, `isAnySketchName`, `SketchInfo.engine`.
- Produces:
  - `listSketches(): SketchInfo[]` (both engines)
  - `sketchFile(fileName): TFile | null` (either engine)
  - `deleteSketch(fileName): Promise<void>` (either engine)
  - `sketchFolder(): string` (the vault path of the project's `sketches` folder)
  - `touchSketches(): Promise<void>`

- [ ] **Step 1: Write the failing tests** (append; reuse the file's existing imports and helpers, such as `makeApp`, `seedProject` and `ProjectStore.open`)

```ts
describe("ProjectStore Excalidraw sketches", () => {
  async function open() {
    const env = makeApp();
    await seedProject(env.vault, "P");
    await env.vault.seed("P/sketches/board.tldr", "{}\n");
    await env.vault.seed("P/sketches/context-map.excalidraw.md", "---\nexcalidraw-plugin: parsed\n---\n");
    await env.vault.seed("P/sketches/legacy.excalidraw", "{}");
    await env.vault.seed("P/sketches/readme.md", "# not a sketch\n");
    return { env, store: await ProjectStore.open(env.app, "P") };
  }

  it("lists both engines, with titles and engines", async () => {
    const { store } = await open();
    const listed = store.listSketches().map((s) => [s.fileName, s.title, s.engine]);
    expect(listed).toEqual(expect.arrayContaining([
      ["board.tldr", "Board", "tldraw"],
      ["context-map.excalidraw.md", "Context Map", "excalidraw"],
      ["legacy.excalidraw", "Legacy", "excalidraw"],
    ]));
    expect(listed).toHaveLength(3);
  });

  it("finds and deletes an Excalidraw sketch, but never reads it as tldraw", async () => {
    const { env, store } = await open();
    expect(store.sketchFile("context-map.excalidraw.md")?.path).toBe("P/sketches/context-map.excalidraw.md");
    await expect(store.readSketch("context-map.excalidraw.md")).rejects.toThrow();
    await store.deleteSketch("context-map.excalidraw.md");
    expect(env.vault.text("P/sketches/context-map.excalidraw.md")).toBeUndefined();
  });

  it("names the sketches folder and touches the project after an outside create", async () => {
    const { env, store } = await open();
    expect(store.sketchFolder()).toBe("P/sketches");
    const before = JSON.parse(env.vault.text("P/architect.json")!).updated;
    await new Promise((resolve) => setTimeout(resolve, 5));
    await store.touchSketches();
    expect(JSON.parse(env.vault.text("P/architect.json")!).updated).not.toBe(before);
  });
});
```

`touchMeta` rewrites `architect.json` with `updated: new Date().toISOString()`, so the 5 ms wait guarantees a different value.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/storage/ProjectStore.sketches.test.ts`
Expected: FAIL. Only `.tldr` files are listed, and `sketchFolder` and `touchSketches` don't exist.

- [ ] **Step 3: Implement** in `src/storage/ProjectStore.ts`

Add `EXCALIDRAW_EXTENSIONS` and `isAnySketchName` to the `../domain/sketches` import. Then:

```ts
  listSketches(): SketchInfo[] {
    return this.list("sketches", [SKETCH_EXTENSION, ...EXCALIDRAW_EXTENSIONS])
      .filter((file) => isAnySketchName(file.name))
      .map((file) => this.sketchInfo(file))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.fileName.localeCompare(b.fileName));
  }

  sketchFile(fileName: string): TFile | null {
    if (!isAnySketchName(fileName)) return null;
    return this.file(`sketches/${fileName}`);
  }

  /** The vault path of the project's sketches folder (where Excalidraw is asked to create drawings). */
  sketchFolder(): string {
    return projectPath(this.root, "sketches");
  }

  /** Records a change made outside this store (Excalidraw created a drawing in sketches/). */
  touchSketches(): Promise<void> {
    return this.serialize(() => this.touchMeta());
  }
```

Change `deleteSketch` to use a new helper that accepts either engine:

```ts
  deleteSketch(fileName: string): Promise<void> {
    return this.serialize(async () => {
      const file = this.existingAnySketch(fileName);
      await this.app.fileManager.trashFile(file);
      await this.touchMeta();
    });
  }

  private existingAnySketch(fileName: string): TFile {
    if (!isAnySketchName(fileName)) throw new Error(SKETCH_INVALID);
    const file = this.file(`sketches/${fileName}`);
    if (!file) throw new Error(SKETCH_GONE);
    return file;
  }
```

Leave `readSketch`, `saveSketch`, `createSketch` and `existingSketch` unchanged. They stay tldraw-only.

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/storage` and then `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/storage/ProjectStore.ts tests/storage/ProjectStore.sketches.test.ts
git commit -m "feat(sketches): list and delete Excalidraw drawings in the project store

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: The Excalidraw adapter

**Files:**
- Create: `src/services/excalidraw.ts`
- Modify: `src/ui/diagrams/excalidraw.ts`
- Test: `tests/services/excalidraw.test.ts` (new)

**Interfaces:**
- Produces:

```ts
export const EXCALIDRAW_PLUGIN_ID = "obsidian-excalidraw-plugin";
export interface ExcalidrawApi {
  canCreate: boolean;
  canExport: boolean;
  /** Creates <folder>/<baseName>.excalidraw.md and opens it in a new tab; resolves to the new file's vault path. */
  create(folder: string, baseName: string): Promise<string>;
  open(file: TFile): Promise<void>;
  exportSvg(file: TFile): Promise<string>;
  exportPng(file: TFile, transparent: boolean): Promise<ArrayBuffer>;
}
export function excalidrawApi(app: App): ExcalidrawApi | null;
```

(The spec sketched `create` as returning `Promise<void>`. It returns the created path because `create()` provides it and the Sketches view routes to the new file.)

- [ ] **Step 1: Write the failing tests** in `tests/services/excalidraw.test.ts`

```ts
// @vitest-environment jsdom
import type { TFile } from "obsidian";
import { describe, expect, it, vi } from "vitest";
import { EXCALIDRAW_PLUGIN_ID, excalidrawApi } from "../../src/services/excalidraw";
import { excalidrawPluginInstalled } from "../../src/ui/diagrams/excalidraw";
import { makeApp } from "../support/vault";

const file = { path: "P/sketches/map.excalidraw.md", name: "map.excalidraw.md" } as TFile;

function automate() {
  return {
    create: vi.fn(async (p: { filename: string; foldername: string }) => `${p.foldername}/${p.filename}.excalidraw.md`),
    createSVG: vi.fn(async () => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "10");
      return svg;
    }),
    createPNG: vi.fn(async () => ({ arrayBuffer: async () => new Uint8Array([1, 2]).buffer })),
    openFileInNewOrAdjacentLeaf: vi.fn(),
    destroy: vi.fn(),
  };
}

function withPlugin(ea: object | undefined) {
  const env = makeApp();
  (env.app as any).plugins = { getPlugin: (id: string) => (id === EXCALIDRAW_PLUGIN_ID ? { ea } : null) };
  return env;
}

function withFreshInstances() {
  const fresh = automate();
  const base = { ...automate(), getAPI: vi.fn(() => fresh) };
  return { env: withPlugin(base), base, fresh };
}

describe("excalidrawApi", () => {
  it("is null without the plugin", () => {
    expect(excalidrawApi(makeApp().app)).toBeNull();
    const env = makeApp();
    (env.app as any).plugins = { getPlugin: () => null };
    expect(excalidrawApi(env.app)).toBeNull();
    expect(excalidrawPluginInstalled(env.app)).toBe(false);
  });

  it("turns features off when the scripting functions are missing", () => {
    const api = excalidrawApi(withPlugin({}).app)!;
    expect(api.canCreate).toBe(false);
    expect(api.canExport).toBe(false);
    const full = excalidrawApi(withFreshInstances().env.app)!;
    expect(full.canCreate).toBe(true);
    expect(full.canExport).toBe(true);
    expect(excalidrawPluginInstalled(withPlugin({}).app)).toBe(true);
  });

  it("creates in the folder with a fresh instance, opening a new pane, and returns the path", async () => {
    const { env, base, fresh } = withFreshInstances();
    const path = await excalidrawApi(env.app)!.create("P/sketches", "context-map");
    expect(path).toBe("P/sketches/context-map.excalidraw.md");
    expect(fresh.create).toHaveBeenCalledWith({ filename: "context-map", foldername: "P/sketches", onNewPane: true });
    expect(base.create).not.toHaveBeenCalled();
    expect(fresh.destroy).toHaveBeenCalled();
  });

  it("exports SVG as text with the background and no theme", async () => {
    const { env, fresh } = withFreshInstances();
    const svg = await excalidrawApi(env.app)!.exportSvg(file);
    expect(svg).toContain("<svg");
    expect(fresh.createSVG).toHaveBeenCalledWith(file.path, true, { withBackground: true, withTheme: false });
  });

  it("exports PNG at scale 2, with or without the background", async () => {
    const { env, fresh } = withFreshInstances();
    const api = excalidrawApi(env.app)!;
    expect((await api.exportPng(file, false)).byteLength).toBe(2);
    expect(fresh.createPNG).toHaveBeenLastCalledWith(file.path, 2, { withBackground: true, withTheme: false });
    await api.exportPng(file, true);
    expect(fresh.createPNG).toHaveBeenLastCalledWith(file.path, 2, { withBackground: false, withTheme: false });
  });

  it("uses the base instance when getAPI is missing, without destroying it", async () => {
    const base = automate();
    await excalidrawApi(withPlugin(base).app)!.create("P/sketches", "x");
    expect(base.create).toHaveBeenCalled();
    expect(base.destroy).not.toHaveBeenCalled();
  });

  it("opens with Excalidraw when it can, otherwise in a new Obsidian tab", async () => {
    const { env, base } = withFreshInstances();
    await excalidrawApi(env.app)!.open(file);
    expect(base.openFileInNewOrAdjacentLeaf).toHaveBeenCalledWith(file);
    const plain = withPlugin({});
    await excalidrawApi(plain.app)!.open(file);
    expect(plain.workspace.leaves.at(-1).viewState).toEqual({ file: file.path });
  });

  it("refuses to create or export when the functions are missing", async () => {
    const api = excalidrawApi(withPlugin({}).app)!;
    await expect(api.create("P/sketches", "x")).rejects.toThrow("Excalidraw can't create drawings");
    await expect(api.exportSvg(file)).rejects.toThrow("Excalidraw can't export drawings");
  });
});
```

`makeApp`'s fake `getLeaf()` records an opened file as `leaf.viewState = { file: path }` (`tests/support/vault.ts`).

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/services/excalidraw.test.ts`
Expected: FAIL. The module `../../src/services/excalidraw` is not found.

- [ ] **Step 3: Implement** `src/services/excalidraw.ts`

```ts
import type { App, TFile } from "obsidian";

/**
 * The only module that touches the Excalidraw community plugin (threat model C-16). It calls a few
 * ExcalidrawAutomate functions, checking each exists first, and uses a fresh getAPI() instance per call so the
 * plugin's shared scripting state is never disturbed.
 */
export const EXCALIDRAW_PLUGIN_ID = "obsidian-excalidraw-plugin";

interface ExportSettings {
  withBackground: boolean;
  withTheme: boolean;
}

interface Automate {
  getAPI?(): Automate;
  destroy?(): void;
  create?(params: { filename: string; foldername: string; onNewPane: boolean }): Promise<string>;
  createSVG?(templatePath: string, embedFont: boolean, exportSettings: ExportSettings): Promise<SVGSVGElement>;
  createPNG?(templatePath: string, scale: number, exportSettings: ExportSettings): Promise<{ arrayBuffer(): Promise<ArrayBuffer> }>;
  openFileInNewOrAdjacentLeaf?(file: TFile): unknown;
}

export interface ExcalidrawApi {
  canCreate: boolean;
  canExport: boolean;
  /** Creates <folder>/<baseName>.excalidraw.md and opens it in a new tab; resolves to the new file's vault path. */
  create(folder: string, baseName: string): Promise<string>;
  open(file: TFile): Promise<void>;
  exportSvg(file: TFile): Promise<string>;
  exportPng(file: TFile, transparent: boolean): Promise<ArrayBuffer>;
}

const isFunction = (value: unknown): value is (...args: never[]) => unknown => typeof value === "function";

function plugin(app: App): { ea?: Automate } | null {
  const plugins = (app as unknown as { plugins?: { getPlugin?(id: string): unknown } }).plugins;
  const found = plugins?.getPlugin?.(EXCALIDRAW_PLUGIN_ID);
  return found && typeof found === "object" ? (found as { ea?: Automate }) : null;
}

/** The Excalidraw adapter, or null when the plugin is not installed and enabled. */
export function excalidrawApi(app: App): ExcalidrawApi | null {
  const found = plugin(app);
  if (!found) return null;
  const base: Automate = found.ea ?? {};
  const canCreate = isFunction(base.create);
  const canExport = isFunction(base.createSVG) && isFunction(base.createPNG);

  /** Runs with a fresh instance (destroyed afterwards), or the base instance when getAPI is missing. */
  async function withInstance<T>(run: (ea: Automate) => Promise<T>): Promise<T> {
    const fresh = isFunction(base.getAPI) ? base.getAPI() : null;
    try {
      return await run(fresh ?? base);
    } finally {
      if (fresh && isFunction(fresh.destroy)) fresh.destroy();
    }
  }

  return {
    canCreate,
    canExport,
    create(folder, baseName) {
      if (!canCreate) return Promise.reject(new Error("Excalidraw can't create drawings in this version."));
      return withInstance((ea) => ea.create!({ filename: baseName, foldername: folder, onNewPane: true }));
    },
    async open(file) {
      if (isFunction(base.openFileInNewOrAdjacentLeaf)) {
        base.openFileInNewOrAdjacentLeaf(file);
        return;
      }
      await app.workspace.getLeaf("tab").openFile(file);
    },
    exportSvg(file) {
      if (!canExport) return Promise.reject(new Error("Excalidraw can't export drawings in this version."));
      return withInstance(async (ea) => {
        const svg = await ea.createSVG!(file.path, true, { withBackground: true, withTheme: false });
        return new XMLSerializer().serializeToString(svg);
      });
    },
    exportPng(file, transparent) {
      if (!canExport) return Promise.reject(new Error("Excalidraw can't export drawings in this version."));
      return withInstance(async (ea) => {
        const png = await ea.createPNG!(file.path, 2, { withBackground: !transparent, withTheme: false });
        return png.arrayBuffer();
      });
    },
  };
}
```

Replace the body of `src/ui/diagrams/excalidraw.ts` with:

```ts
import type { App } from "obsidian";
import { excalidrawApi } from "../../services/excalidraw";

/** The Excalidraw community plugin also claims .excalidraw; offer to open there when it's installed. */
export function excalidrawPluginInstalled(app: App): boolean {
  return excalidrawApi(app) !== null;
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/services/excalidraw.test.ts tests/ui/diagrams` and then `npm test`
Expected: PASS. The DiagramEditor "Open in Excalidraw" test still passes, since its fake plugin is `{}`, which is non-null.

- [ ] **Step 5: Commit**

```bash
git add src/services/excalidraw.ts src/ui/diagrams/excalidraw.ts tests/services/excalidraw.test.ts
git commit -m "feat(sketches): add the Excalidraw adapter

The only code that touches the Excalidraw plugin. Each ExcalidrawAutomate
function is checked before use and every call gets a fresh getAPI()
instance, destroyed afterwards.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: List badge, Editor dropdown and help text

**Files:**
- Modify: `src/ui/components/FileList.svelte`, `src/ui/sketches/NewSketchModal.ts`, `src/ui/field-help.ts`, `styles.css`
- Test: `tests/ui/components/FileList.test.ts` (append), `tests/ui/sketches/NewSketchModal.test.ts` (modify and append)

**Interfaces:**
- Consumes (Task 1): `SketchEngine`.
- Produces:
  - `FileList` items accept `badge?: string`, rendered as `<span class="ac-badge ac-badge-purple ac-badge-plain ac-file-badge">`.
  - `new NewSketchModal(app, onsubmit: (title: string, engine: SketchEngine) => Promise<boolean>, options?: { excalidraw: boolean })`.
  - `FIELD_HELP["sketch.editor"]`.

- [ ] **Step 1: Write the failing tests**

Append to `tests/ui/components/FileList.test.ts`, using its existing `render` import:

```ts
  it("shows an item's badge next to its title", () => {
    const target = render(FileList, {
      heading: "Sketches", noun: "sketch", kind: "sketch", active: null, onopen: () => {}, onnew: () => {},
      items: [{ fileName: "a.tldr", title: "A" }, { fileName: "m.excalidraw.md", title: "M", badge: "Excalidraw" }],
    });
    const rows = [...target.querySelectorAll(".ac-sketch-row")];
    expect(rows[0].querySelector(".ac-file-badge")).toBeNull();
    expect(rows[1].querySelector(".ac-file-badge")?.textContent).toBe("Excalidraw");
  });
```

If `FileList.test.ts` sits inside a `describe`, put the test inside it, before the closing `});`.

In `tests/ui/sketches/NewSketchModal.test.ts`, change the existing expectation to `expect(onsubmit).toHaveBeenCalledWith("Context sketch", "tldraw");`. Add `expect(() => settingNamed("Editor")).toThrow();` to that test, then append:

```ts
  it("offers the Excalidraw editor when it is available", async () => {
    const onsubmit = vi.fn(async () => true);
    new NewSketchModal(makeApp().app, onsubmit, { excalidraw: true }).open();
    const editor = settingNamed("Editor").dropdowns[0];
    expect([...editor.options.entries()]).toEqual([["tldraw", "tldraw"], ["excalidraw", "Excalidraw"]]);
    expect(editor.getValue()).toBe("tldraw");
    settingNamed("Name").texts[0].change("Context map");
    editor.change("excalidraw");
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Context map", "excalidraw");
  });
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/ui/components/FileList.test.ts tests/ui/sketches/NewSketchModal.test.ts`
Expected: FAIL. There's no badge, and `onsubmit` is called with one argument.

- [ ] **Step 3: Implement**

In `src/ui/components/FileList.svelte`, change the items type to `{ fileName: string; title: string; detail?: string; badge?: string }[]` and the title line to:

```svelte
          <span class="ac-file-title"><strong>{item.title}</strong>{#if item.badge}<span class="ac-badge ac-badge-purple ac-badge-plain ac-file-badge">{item.badge}</span>{/if}</span>
```

`src/ui/sketches/NewSketchModal.ts` becomes:

```ts
import { Modal, Setting, type App } from "obsidian";
import type { SketchEngine } from "../../domain/sketches";
import { fieldHelp } from "../components/help";

export class NewSketchModal extends Modal {
  private title = "";
  private engine: SketchEngine = "tldraw";

  constructor(
    app: App,
    private readonly onsubmit: (title: string, engine: SketchEngine) => Promise<boolean>,
    private readonly options: { excalidraw: boolean } = { excalidraw: false },
  ) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("New sketch");
    fieldHelp(new Setting(this.contentEl).setName("Name"), "sketch.name").addText((text) => text.setPlaceholder("Context sketch").onChange((value) => (this.title = value)));
    if (this.options.excalidraw) {
      fieldHelp(new Setting(this.contentEl).setName("Editor"), "sketch.editor").addDropdown((dropdown) =>
        dropdown
          .addOption("tldraw", "tldraw")
          .addOption("excalidraw", "Excalidraw")
          .setValue(this.engine)
          .onChange((value) => (this.engine = value as SketchEngine)),
      );
    }
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          if (await this.onsubmit(this.title, this.engine)) this.close();
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
```

In `src/ui/field-help.ts`, add after `"sketch.name"`:

```ts
  "sketch.editor": "Which drawing tool to use. tldraw sketches open here in the Sketches panel; Excalidraw sketches open in the Excalidraw plugin's own tab.",
```

Append to `styles.css`:

```css
/* A list entry's title with an optional badge (an Excalidraw sketch). */
.ac-file-title { display: inline-flex; align-items: center; flex-wrap: wrap; gap: var(--size-4-2); }
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/ui/components tests/ui/sketches tests/ui/field-help.test.ts` and then `npm test`
Expected: PASS. If the stand-in `DropdownComponent` lacks `change` or `getValue`, read `tests/support/obsidian.ts` and use the methods it provides; the BlockModal tests use `change` and `getValue`.

- [ ] **Step 5: Commit**

```bash
git add src/ui/components/FileList.svelte src/ui/sketches/NewSketchModal.ts src/ui/field-help.ts styles.css tests
git commit -m "feat(sketches): Editor choice in New sketch and a list badge

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: The Excalidraw sketch panel and module wiring

**Files:**
- Create: `src/ui/sketches/ExcalidrawSketch.svelte`
- Modify: `src/ui/sketches/SketchesModule.svelte`, `styles.css`
- Test: `tests/ui/sketches/SketchesModule.test.ts` (append)

**Interfaces:**
- Consumes:
  - Task 1: `sketchEngine`, `sketchTitle`, `uniqueSketchBase`, `SketchEngine`.
  - Task 2: `sketchFile`, `sketchFolder`, `touchSketches`, `deleteSketch`, `listSketches`.
  - Task 3: `excalidrawApi`, `ExcalidrawApi`.
  - Task 4: `NewSketchModal` options and the `FileList` badge.
- Produces: `ExcalidrawSketch.svelte`, with props `{ host: WorkspaceHost; project: ProjectState; fileName: string; excalidraw: ExcalidrawApi | null; onclose: () => void }`.

- [ ] **Step 1: Write the failing tests** (append inside the `describe("SketchesModule")` block in `tests/ui/sketches/SketchesModule.test.ts`)

Add `settingNamed` to the file's `obsidian` import if it isn't there yet, and add `import { EXCALIDRAW_PLUGIN_ID } from "../../../src/services/excalidraw";`. Add this helper above `describe`:

```ts
function fakeExcalidraw(env: ReturnType<typeof makeApp>) {
  const fresh = {
    create: vi.fn(async (p: { filename: string; foldername: string }) => {
      const path = `${p.foldername}/${p.filename}.excalidraw.md`;
      await env.vault.seed(path, "---\nexcalidraw-plugin: parsed\n---\n");
      return path;
    }),
    createSVG: vi.fn(async () => document.createElementNS("http://www.w3.org/2000/svg", "svg")),
    createPNG: vi.fn(async () => ({ arrayBuffer: async () => new Uint8Array([1]).buffer })),
    destroy: vi.fn(),
  };
  const base = { ...fresh, getAPI: () => fresh, openFileInNewOrAdjacentLeaf: vi.fn() };
  (env.app as any).plugins = { getPlugin: (id: string) => (id === EXCALIDRAW_PLUGIN_ID ? { ea: base } : null) };
  return { base, fresh };
}

async function setupExcalidraw(item: string | null, withPlugin: boolean) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/sketches/board.tldr", "{}\n");
  await env.vault.seed("P/sketches/map.excalidraw.md", "---\nexcalidraw-plugin: parsed\n---\n");
  const fake = withPlugin ? fakeExcalidraw(env) : null;
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), guard: new NavigationGuard(), confirmLeave: async () => true };
  const onroute = vi.fn();
  return { env, fake, onroute, target: render(SketchesModule, { host, project, item, onroute }) };
}
```

Tests:

```ts
  it("lists Excalidraw drawings with a badge, with or without the plugin", async () => {
    const { target } = await setupExcalidraw(null, false);
    const rows = [...target.querySelectorAll(".ac-sketch-row")];
    const map = rows.find((r) => r.textContent?.includes("Map"))!;
    expect(map.querySelector(".ac-file-badge")?.textContent).toBe("Excalidraw");
    expect(rows.find((r) => r.textContent?.includes("Board"))!.querySelector(".ac-file-badge")).toBeNull();
  });

  it("shows the unavailable state for an Excalidraw sketch when the plugin is missing, but still deletes", async () => {
    const { env, target, onroute } = await setupExcalidraw("map.excalidraw.md", false);
    expect(target.querySelector(".ac-excalidraw-sketch h2")?.textContent).toBe("Map");
    expect(target.textContent).toContain("Install or enable the Excalidraw plugin to edit or export this sketch.");
    expect(target.querySelector(".ac-open-excalidraw")).toBeNull();
    expect(target.querySelector(".ac-export")).toBeNull();
    click(target.querySelector<HTMLButtonElement>(".ac-delete")!);
    await settingNamed("Delete").buttons[1].click();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/map.excalidraw.md")).toBeUndefined());
    expect(onroute).toHaveBeenCalledWith(null);
  });

  it("opens and exports an Excalidraw sketch through the plugin", async () => {
    const { env, fake, target } = await setupExcalidraw("map.excalidraw.md", true);
    expect(target.textContent).toContain("This sketch is edited in Excalidraw.");
    click(target.querySelector<HTMLButtonElement>(".ac-open-excalidraw")!);
    await vi.waitFor(() => expect(fake!.base.openFileInNewOrAdjacentLeaf).toHaveBeenCalled());
    expect(fake!.base.openFileInNewOrAdjacentLeaf.mock.calls[0][0].path).toBe("P/sketches/map.excalidraw.md");
    click(target.querySelector<HTMLButtonElement>(".ac-export")!);
    settingNamed("Format").dropdowns[0].change("svg");
    await settingNamed("Export").buttons[0].click();
    await vi.waitFor(() => expect(env.vault.text("P/sketches/exports/map.excalidraw.md.svg")).toContain("<svg"));
  });

  it("creates an Excalidraw sketch from New sketch and routes to it", async () => {
    const { env, fake, target, onroute } = await setupExcalidraw(null, true);
    click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
    settingNamed("Name").texts[0].change("Map");
    settingNamed("Editor").dropdowns[0].change("excalidraw");
    await settingNamed("Create").buttons[0].click();
    // "map" is taken by map.excalidraw.md, so the new base is map-2.
    expect(fake!.fresh.create).toHaveBeenCalledWith({ filename: "map-2", foldername: "P/sketches", onNewPane: true });
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("map-2.excalidraw.md"));
    expect(env.vault.text("P/sketches/map-2.excalidraw.md")).toBeDefined();
  });

  it("offers no Editor choice without the plugin", async () => {
    const { target } = await setupExcalidraw(null, false);
    click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
    expect(() => settingNamed("Editor")).toThrow();
  });
```

The delete confirmation button index follows the existing `ConfirmModal` convention in this repo: `buttons[1]` confirms, as in the DiagramEditor delete test. Check that test if it fails.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run tests/ui/sketches/SketchesModule.test.ts`
Expected: FAIL. Excalidraw items go to `readSketch` and show "That sketch no longer exists", and there is no Editor option.

- [ ] **Step 3: Implement** `src/ui/sketches/ExcalidrawSketch.svelte`

```svelte
<script lang="ts">
  import { Notice } from "obsidian";
  import { errorText } from "../../domain/errors";
  import { sketchTitle } from "../../domain/sketches";
  import type { ExcalidrawApi } from "../../services/excalidraw";
  import type { WorkspaceHost } from "../host";
  import { ConfirmModal, confirmAction } from "../modals/ConfirmModal";
  import { ExportFormatModal } from "../modals/ExportFormatModal";
  import type { ProjectState } from "../state";

  type SketchFormat = "svg" | "png" | "png-transparent";

  /** An Excalidraw sketch: edited in Excalidraw's own tab; exported and deleted from here. */
  let {
    host,
    project,
    fileName,
    excalidraw,
    onclose,
  }: { host: WorkspaceHost; project: ProjectState; fileName: string; excalidraw: ExcalidrawApi | null; onclose: () => void } = $props();

  const SUFFIX: Record<SketchFormat, string> = { svg: ".svg", png: ".png", "png-transparent": ".transparent.png" };

  async function openInExcalidraw(): Promise<void> {
    const file = project.store.sketchFile(fileName);
    if (!file || !excalidraw) return;
    try {
      await excalidraw.open(file);
    } catch (error) {
      new Notice(errorText(error));
    }
  }

  async function exportAs(format: SketchFormat): Promise<boolean> {
    const file = project.store.sketchFile(fileName);
    if (!file || !excalidraw?.canExport) return false;
    const relative = `sketches/exports/${fileName}${SUFFIX[format]}`;
    if (project.store.exportExists(relative)) {
      const replace = await confirmAction(host.app, { title: "Replace the existing export?", message: `${relative} already exists.`, confirmText: "Replace" });
      if (!replace) return false;
    }
    let data: string | ArrayBuffer;
    try {
      data = format === "svg" ? await excalidraw.exportSvg(file) : await excalidraw.exportPng(file, format === "png-transparent");
    } catch (error) {
      new Notice(`Excalidraw couldn't export the sketch: ${errorText(error)}`);
      return false;
    }
    const result = await project.run((store) => store.writeExport(relative, data));
    if (result.ok) new Notice("Sketch exported");
    return result.ok;
  }

  function openExport(): void {
    new ExportFormatModal<SketchFormat>(host.app, {
      title: "Export sketch",
      help: "sketch.format",
      formats: [
        { id: "svg", label: "SVG (vector)" },
        { id: "png", label: "PNG (white background)" },
        { id: "png-transparent", label: "PNG (transparent)" },
      ],
      onsubmit: exportAs,
    }).open();
  }

  function confirmDelete(): void {
    new ConfirmModal(
      host.app,
      { title: "Delete this sketch?", message: "The sketch file will be removed from the project folder.", confirmText: "Delete" },
      async () => {
        const result = await project.run((store) => store.deleteSketch(fileName));
        if (result.ok) onclose();
      },
    ).open();
  }
</script>

<div class="ac-sketch-editor ac-excalidraw-sketch">
  <div class="ac-module-header">
    <button class="clickable-icon" aria-label="All sketches" onclick={() => onclose()}>←</button>
    <h2>{sketchTitle(fileName)}</h2>
    <span class="ac-badge ac-badge-purple ac-badge-plain">Excalidraw</span>
    <span class="ac-spacer"></span>
    <div class="ac-actions">
      {#if excalidraw?.canExport}<button class="ac-export" onclick={openExport}>Export</button>{/if}
      <button class="mod-warning ac-delete" onclick={confirmDelete}>Delete</button>
    </div>
  </div>
  {#if excalidraw}
    <div class="ac-excalidraw-open">
      <p>This sketch is edited in Excalidraw.</p>
      <button class="mod-cta ac-open-excalidraw" onclick={openInExcalidraw}>Open in Excalidraw</button>
    </div>
  {:else}
    <div class="ac-callout ac-callout-orange">Install or enable the Excalidraw plugin to edit or export this sketch.</div>
  {/if}
</div>
```

`ConfirmModal`'s callback is typed `() => void` (`src/ui/modals/ConfirmModal.ts`), and an async arrow is assignable to it.

Update `src/ui/sketches/SketchesModule.svelte`:

```svelte
<script lang="ts">
  import { Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import { errorText } from "../../domain/errors";
  import { sketchEngine, uniqueSketchBase, type SketchEngine } from "../../domain/sketches";
  import { excalidrawApi, type ExcalidrawApi } from "../../services/excalidraw";
  import FileList from "../components/FileList.svelte";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import ExcalidrawSketch from "./ExcalidrawSketch.svelte";
  import { NewSketchModal } from "./NewSketchModal";
  import SketchEditor from "./SketchEditor.svelte";

  let { host, project, item, onroute }: { host: WorkspaceHost; project: ProjectState; item: string | null; onroute: (item: string | null) => void } =
    $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let sketches = $derived($current ? project.store.listSketches() : []);
  let items = $derived(sketches.map((sketch) => ({ ...sketch, badge: sketch.engine === "excalidraw" ? "Excalidraw" : undefined })));

  // Excalidraw can be enabled or disabled in settings; re-check when the window regains focus.
  // svelte-ignore state_referenced_locally -- refreshed on window focus
  let excalidraw = $state<ExcalidrawApi | null>(excalidrawApi(host.app));
  function onFocus(): void {
    excalidraw = excalidrawApi(host.app);
  }

  async function createExcalidraw(title: string): Promise<boolean> {
    if (!excalidraw?.canCreate) return false;
    let base: string;
    try {
      base = uniqueSketchBase(title, (name) => project.store.sketchFile(name) !== null);
    } catch (error) {
      new Notice(errorText(error));
      return false;
    }
    try {
      const path = await excalidraw.create(project.store.sketchFolder(), base);
      await project.run((store) => store.touchSketches());
      onroute(path.slice(path.lastIndexOf("/") + 1));
      return true;
    } catch (error) {
      new Notice(`Excalidraw couldn't create the sketch: ${errorText(error)}`);
      return false;
    }
  }

  function openNew(): void {
    new NewSketchModal(
      host.app,
      async (title, engine: SketchEngine) => {
        if (engine === "excalidraw") return createExcalidraw(title);
        const result = await project.run((store) => store.createSketch(title));
        if (result.ok) onroute(result.value.fileName);
        return result.ok;
      },
      { excalidraw: excalidraw?.canCreate ?? false },
    ).open();
  }

  onMount(() => {
    window.addEventListener("focus", onFocus);
    // svelte-ignore state_referenced_locally -- the "" route (from the New sketch command) is handled once
    if (item === "") {
      onroute(null);
      openNew();
    }
  });

  onDestroy(() => window.removeEventListener("focus", onFocus));
</script>

<div class="ac-split ac-sketches">
  <FileList heading="Sketches" noun="sketch" kind="sketch" {items} active={item} empty="No sketches" onopen={(fileName) => onroute(fileName)} onnew={openNew} />
  <div class="ac-sketch-main">
    {#if item}
      {#key item}
        {#if sketchEngine(item) === "excalidraw"}
          {#if project.store.sketchFile(item)}
            <ExcalidrawSketch {host} {project} fileName={item} {excalidraw} onclose={() => onroute(null)} />
          {:else}
            <p class="ac-warning">That sketch no longer exists</p>
          {/if}
        {:else}
          {#await project.store.readSketch(item) then doc}
            <SketchEditor {host} {project} {doc} onclose={() => onroute(null)} />
          {:catch}
            <p class="ac-warning">That sketch no longer exists</p>
          {/await}
        {/if}
      {/key}
    {:else}
      <div class="ac-empty">
        <p><strong>No sketch open</strong></p>
        <p>Freeform diagrams are saved as .tldr files in the project folder.{excalidraw ? " With the Excalidraw plugin, you can also create Excalidraw drawings." : ""}</p>
      </div>
    {/if}
  </div>
</div>
```

Append to `styles.css`:

```css
/* The Excalidraw sketch panel. */
.ac-excalidraw-open { display: flex; flex-direction: column; align-items: flex-start; gap: var(--size-4-3); padding: var(--size-4-4) 0; color: var(--text-muted); }
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run tests/ui/sketches` and then `npm test`, `npm run typecheck` and `npm run build`
Expected: PASS, with no Svelte warnings in the build output.

- [ ] **Step 5: Commit**

```bash
git add src/ui/sketches styles.css tests/ui/sketches
git commit -m "feat(sketches): create, open, export and delete Excalidraw sketches

New sketch offers Excalidraw when the plugin can create drawings; such
sketches open in Excalidraw's tab, export through it into sketches/exports,
and delete from the Sketches panel. Without the plugin they are still
listed and can be deleted.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Docs, threat model, manual checks and version

**Files:**
- Modify: `docs/security/threat-model.md`, `AGENTS.md`, `README.md`
- Create: `docs/testing/excalidraw-sketches-manual-checks.md`
- Modify (version): `package.json`, `package-lock.json`, `manifest.json`, `versions.json`

- [ ] **Step 1: Threat model.** Read `docs/security/threat-model.md` and match its style. Add:
  - a "Third-party plugin API" line to the §1.2 trigger table, if a matching row isn't already there;
  - in §6, a control **C-16 Excalidraw plugin access is confined to one adapter** (`src/services/excalidraw.ts`):
    - only `getAPI`, `destroy`, `create`, `createSVG`, `createPNG` and `openFileInNewOrAdjacentLeaf` are called, each checked first;
    - each call uses a fresh instance;
    - Excalidraw writes the drawing into `sketches/`;
    - exports go through `writeExport`'s `sketches/exports/*` allow-list;
    - exported SVG is never inserted into the DOM;
    - tests: `tests/services/excalidraw.test.ts`;
  - a reasoned-risk note: exporting a drawing with embedded remote images may make Excalidraw fetch them. This is Excalidraw's behaviour, triggered by the user, and is covered by a manual check;
  - a §11 row dated 2026-11-29 for Excalidraw sketches (v0.14.0), stating that it was reviewed in code and the manual checks are pending.

- [ ] **Step 2: AGENTS.md.** Add the rule: "Only `src/services/excalidraw.ts` may access the Excalidraw plugin (`obsidian-excalidraw-plugin`); everything else goes through its `ExcalidrawApi`."

- [ ] **Step 3: README.** Extend the Sketches feature bullet: "With the Excalidraw plugin installed, New sketch can also create Excalidraw drawings in `sketches/`. They open in Excalidraw, and export and delete from the Sketches panel."

- [ ] **Step 4: Manual checklist** `docs/testing/excalidraw-sketches-manual-checks.md`:

```markdown
# Excalidraw sketches: manual checks

Run in real Obsidian (desktop) with the Excalidraw plugin installed and enabled.

Obsidian version: ____________ Excalidraw version: ____________

- [ ] **1. Create.** Sketches → New → Editor: Excalidraw, Name "Context map" → Create. `sketches/context-map.excalidraw.md` appears and opens in Excalidraw in a new tab. The Sketches view selects it.
- [ ] **2. List.** The list shows "Context Map" with an Excalidraw badge, next to tldraw sketches.
- [ ] **3. Open.** Selecting it shows "This sketch is edited in Excalidraw." Open in Excalidraw opens the drawing.
- [ ] **4. Export.** Draw something, then export SVG, PNG (white background) and PNG (transparent). The files appear in `sketches/exports/` and open correctly.
- [ ] **5. Delete.** Delete removes the file (to the system trash or Obsidian's .trash) and returns to the list.
- [ ] **6. Unavailable.** Disable Excalidraw, refocus the window, and open an Excalidraw sketch: the orange "Install or enable…" message shows, with no Open or Export button. Delete still works. New sketch has no Editor choice.
- [ ] **7. Remote images.** In an Excalidraw sketch, embed an image by URL, then export SVG with DevTools → Network open. Record whether Excalidraw fetches the image: ____________
- [ ] **8. tldraw unchanged.** Creating, editing and exporting a tldraw sketch still works as before.
```

- [ ] **Step 5: Verify, then commit the docs**

Run: `npm run typecheck && npm test && npm run build`
Expected: all pass; `bundle guard: ok`.

```bash
git add docs/security/threat-model.md AGENTS.md README.md docs/testing/excalidraw-sketches-manual-checks.md
git commit -m "docs: Excalidraw sketches in the threat model, README and manual checks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Version 0.14.0**

```bash
npm version minor --no-git-tag-version
node version-bump.mjs
npm install
git add package.json package-lock.json manifest.json versions.json
git commit -m "chore: update version to 0.14.0

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `package.json` and `manifest.json` both read `0.14.0`.

---

## Self-review

- **Spec coverage:**

  | Spec | Tasks |
  |---|---|
  | §3.1 detection | Task 3, plus focus refresh in Task 5 |
  | §3.2 create | Tasks 1, 4 and 5 |
  | §3.3 list | Tasks 1, 2, 4 and 5 |
  | §3.4 open panel | Task 5 |
  | §3.5 export | Tasks 3 and 5 |
  | §3.6 delete | Tasks 2 and 5 |
  | §4.1 adapter and `excalidrawPluginInstalled` | Task 3 |
  | §4.2 domain | Task 1 |
  | §4.3 storage | Task 2 |
  | §4.4 UI | Tasks 4 and 5 |
  | §5 security | Task 6 and the Global Constraints |
  | §6 tests | Each task, plus the manual list in Task 6 |
  | §7 API drift | Resolved: verified facts above |

- **Deliberate refinement:** `ExcalidrawApi.create` resolves to the created path, where the spec had `void`. `canOpen` is dropped, because opening always works through the Obsidian fallback, as the spec says.
- **Type consistency:** these names match across tasks: `SketchEngine`, `sketchEngine`, `isAnySketchName`, `uniqueSketchBase`, `sketchFolder`, `touchSketches`, `excalidrawApi`, `ExcalidrawApi` (`canCreate`, `canExport`, `create`, `open`, `exportSvg`, `exportPng`), and `NewSketchModal(app, onsubmit(title, engine), { excalidraw })`.
