# Opaque Mermaid PNG Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export a Mermaid diagram as a white-background PNG (the default) or a transparent PNG.

**Architecture:** `svgToPng` gains an optional background it paints under the drawing. `diagram-export.ts` owns the formats, their file names and which one gets white. The Export dialog picks its format list from the diagram type.

**Tech Stack:** TypeScript, Svelte 5, Obsidian plugin API, canvas, Vitest with jsdom (`obsidian` is aliased to `tests/support/obsidian.ts`).

**Spec:** `docs/superpowers/specs/2026-12-03-opaque-mermaid-export-design.md`

## Global Constraints

- Mermaid dialog, in this order: `PNG (image)` (preselected, white, `Name.png`), `PNG (transparent)` (`Name.transparent.png`), `SVG (vector)` (`Name.svg`). `Name` is the whole source file name, e.g. `flow.mmd`.
- White means `#ffffff`. Colors set in the diagram source are left alone.
- All exports stay in `diagrams/exports/`.
- Unchanged: SVG output, other diagram types (dialog stays `SVG (vector)` preselected, then `PNG (image)`), sketches, the PDF and note reports.
- Version goes from 0.21.0 to 0.22.0, as its own `chore: update version to 0.22.0` commit.
- Work on a feature branch and open a pull request against `master`; never commit or push directly to `master` (`AGENTS.md`). Merging a `manifest.json` change into `master` publishes a release.
- Every commit message ends with the session's attribution trailer.

## Review Focus

- A diagram source with its own `style` or `classDef` colors: they show unchanged, because white goes underneath (Task 1, paint order).
- A diagram sized only by a fractional `viewBox`: white reaches every edge pixel (Task 1).
- A diagram too large for the canvas to encode: "PNG export failed", not an empty file (Task 1).
- Exporting both PNG versions of one diagram: no replace prompt, both files remain (Task 2).
- A Mermaid syntax error on the default PNG export: a notice, and nothing written (Task 2).

---

### Task 1: White and transparent PNG rendering

**Files:**
- Create: `tests/support/canvas.ts`
- Modify: `src/services/rasterize.ts`, `src/services/diagram-export.ts`
- Test: `tests/services/rasterize.test.ts`, `tests/services/diagram-export.test.ts`

**Interfaces:**
- Produces: `svgToPng(svg: string, background: string | null = null, scale = 2): Promise<ArrayBuffer>`
- Produces: `type DiagramFormat = "svg" | "png" | "png-transparent"`
- Produces: `diagramExportPath(fileName: string, format: DiagramFormat): string`, exported from `diagram-export.ts`
- Unchanged: the signature of `diagramExport(kroki, type, source, format)`
- Produces (tests): `stubCanvas(blob?: Blob | null): unknown[][]`

- [ ] **Step 1: Add the canvas stand-in** (jsdom has no canvas or image decoding)

```ts
// tests/support/canvas.ts
import { vi } from "vitest";

/** Stands in for image decoding and the 2D canvas; returns the drawing calls in order. */
export function stubCanvas(blob: Blob | null = { arrayBuffer: async () => new ArrayBuffer(3) } as Blob): unknown[][] {
  const calls: unknown[][] = [];
  const context = {
    fillStyle: "",
    fillRect: (...args: number[]) => calls.push(["fillRect", context.fillStyle, ...args]),
    drawImage: (_image: unknown, ...args: number[]) => calls.push(["drawImage", ...args]),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(blob));
  vi.stubGlobal("Image", class { src = ""; decoding = ""; decode = async () => {}; });
  return calls;
}
```

Both test files below also need:

```ts
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
```

- [ ] **Step 2: Write the failing tests**

```ts
// tests/services/rasterize.test.ts
describe("svgToPng", () => {
  it("paints the background across the whole canvas, under the diagram", async () => {
    const calls = stubCanvas();
    await svgToPng('<svg viewBox="0 0 100.3 50"></svg>', "#ffffff");
    expect(calls).toEqual([["fillRect", "#ffffff", 0, 0, 201, 100], ["drawImage", 0, 0, 201, 100]]);
  });

  it("paints nothing under a transparent export", async () => {
    const calls = stubCanvas();
    await svgToPng('<svg width="120" height="40"></svg>');
    expect(calls).toEqual([["drawImage", 0, 0, 240, 80]]);
  });

  it("reports a failed encode", async () => {
    stubCanvas(null);
    await expect(svgToPng("<svg></svg>", "#ffffff")).rejects.toThrow("PNG export failed");
  });
});
```

```ts
// tests/services/diagram-export.test.ts, inside describe("diagramExport")
it("makes the Mermaid PNG white and leaves the transparent PNG unpainted", async () => {
  const calls = stubCanvas();
  const kroki = new KrokiClient(() => ({ enabled: false, url: "https://kroki.io" }), vi.fn());
  await diagramExport(kroki, "mermaid", "graph TD", "png");
  expect(calls.map((call) => call[0])).toEqual(["fillRect", "drawImage"]);
  expect(calls[0][1]).toBe("#ffffff");
  calls.length = 0;
  await diagramExport(kroki, "mermaid", "graph TD", "png-transparent");
  expect(calls.map((call) => call[0])).toEqual(["drawImage"]);
});

it("names each format's file after the diagram file", () => {
  expect(diagramExportPath("flow.mmd", "png")).toBe("diagrams/exports/flow.mmd.png");
  expect(diagramExportPath("flow.mmd", "png-transparent")).toBe("diagrams/exports/flow.mmd.transparent.png");
  expect(diagramExportPath("flow.mmd", "svg")).toBe("diagrams/exports/flow.mmd.svg");
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run tests/services/rasterize.test.ts tests/services/diagram-export.test.ts`
Expected: FAIL. No `fillRect` call is recorded and `diagramExportPath` is not exported.

- [ ] **Step 4: Implement the interfaces above**

In `svgToPng`, fill the whole canvas with `background`, when there is one, before `drawImage`. In `diagramExport`, Mermaid `png` passes `"#ffffff"` and `png-transparent` passes no background. The Kroki branch is unchanged.

- [ ] **Step 5: Run the tests and the type check**

Run: `npx vitest run tests/services && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 6: Commit**

```bash
git add src/services tests/services tests/support/canvas.ts
git commit -m "feat: render Mermaid PNG exports on white, or transparent on request"
```

---

### Task 2: Export dialog, editor, docs and version

**Files:**
- Modify: `src/ui/diagrams/ExportDiagramModal.ts`, `src/ui/diagrams/DiagramEditor.svelte`, `src/ui/field-help.ts`
- Modify: `README.md` (the **Diagrams** bullet), `docs/testing/phase-4-manual-checks.md` (check 5)
- Modify (version): `package.json`, `package-lock.json`, `manifest.json`, `versions.json` if the script changes it
- Test: `tests/ui/diagrams/DiagramEditor.test.ts`, `tests/ui/field-help.test.ts`

**Interfaces:**
- Consumes: `DiagramFormat`, `diagramExportPath(fileName, format)`, `stubCanvas()` from Task 1
- Produces: `new ExportDiagramModal(app: App, type: string, onsubmit: (format: DiagramFormat) => Promise<boolean>)`
- Produces: help key `"diagram.mermaidFormat"`, used when `type === "mermaid"`; other types keep `"diagram.format"` and its text. New text, verbatim: `PNG (image) has a white background; PNG (transparent) has none. SVG keeps the diagram as sharp vector graphics.`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/ui/diagrams/DiagramEditor.test.ts
// also import mermaidStub from "obsidian" and stubCanvas from "../../support/canvas",
// and extend afterEach with vi.restoreAllMocks() and vi.unstubAllGlobals()
it("offers a Mermaid diagram a white PNG, preselected, and keeps a transparent one beside it", async () => {
  stubCanvas();
  const { env, target } = await setup("flow.mmd", "graph TD\n");
  const exported = (name: string) => env.app.vault.getFileByPath(`P/diagrams/exports/${name}`);

  click(target.querySelector<HTMLButtonElement>(".ac-export")!);
  const format = settingNamed("Format").dropdowns[0];
  expect([...format.options]).toEqual([["png", "PNG (image)"], ["png-transparent", "PNG (transparent)"], ["svg", "SVG (vector)"]]);
  expect(format.getValue()).toBe("png");
  await settingNamed("Export").buttons[0].click();
  expect(exported("flow.mmd.png")).not.toBeNull();

  resetObsidianStandIn();
  click(target.querySelector<HTMLButtonElement>(".ac-export")!);
  settingNamed("Format").dropdowns[0].change("png-transparent");
  await settingNamed("Export").buttons[0].click();
  expect(exported("flow.mmd.transparent.png")).not.toBeNull();
  expect(exported("flow.mmd.png")).not.toBeNull();
  expect(modals.map((modal) => modal.titleEl.textContent)).toEqual(["Export diagram"]);
});

it("writes nothing when Mermaid cannot render", async () => {
  vi.spyOn(mermaidStub, "render").mockRejectedValue(new Error("Parse error"));
  const { env, target } = await setup("flow.mmd", "graph TD\n");
  click(target.querySelector<HTMLButtonElement>(".ac-export")!);
  await settingNamed("Export").buttons[0].click();
  expect(notices).toContain("Parse error");
  expect(env.app.vault.getFileByPath("P/diagrams/exports/flow.mmd.png")).toBeNull();
});
```

In `tests/ui/field-help.test.ts`, change the diagram dialog line to `new ExportDiagramModal(app, "mermaid", vi.fn()).open();` and follow its `expectDialog` call with:

```ts
expect(settingNamed("Format").nameEl.querySelector(".ac-help-icon")!.getAttribute("data-tooltip")).toBe(FIELD_HELP["diagram.mermaidFormat"]);
```

The existing test "exports SVG into diagrams/exports, confirming a replace" stays as is: it pins the unchanged dialog for other types.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/ui/diagrams/DiagramEditor.test.ts tests/ui/field-help.test.ts`
Expected: FAIL. The Mermaid dialog lists only SVG and PNG, and `diagram.mermaidFormat` does not exist. ("writes nothing" may already pass; it guards existing behavior.)

- [ ] **Step 3: Implement**

`ExportDiagramModal` chooses formats and help key from `type`; `ExportFormatModal` already preselects the first format. `DiagramEditor.svelte` passes `doc.type` to it and builds the export path with `diagramExportPath(doc.fileName, format)`.

- [ ] **Step 4: Update the docs**

- `README.md`: after "Export SVG or PNG into `diagrams/exports/`.", add: "Mermaid PNGs have a white background by default; choose **PNG (transparent)** for none, saved as `.transparent.png`."
- Manual check 5: add that a Mermaid diagram exports as both `PNG (image)` and `PNG (transparent)`, and that on a dark background the first is white and readable and the second shows the background through.

- [ ] **Step 5: Run everything**

Run: `npm run typecheck && npm test && npm run build`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add src/ui tests/ui README.md docs/testing/phase-4-manual-checks.md
git commit -m "feat: offer white and transparent PNG exports for Mermaid diagrams"
```

- [ ] **Step 7: Bump the version** (the release script's steps by hand, so the commit can carry the trailer)

```bash
npm version minor --no-git-tag-version
node version-bump.mjs
npm install
git add package.json package-lock.json manifest.json versions.json
git commit -m "chore: update version to 0.22.0"
```

Expected: `manifest.json` and `package.json` both read `0.22.0`.
