# Full-Height Diagram Editor and Pannable Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The diagram editor and preview fill the window, and Kroki diagrams can be zoomed and panned.

**Architecture:** The layout is CSS only, hooked on a new `ac-diagrams` class, following the existing `.ac-module:has(> .ac-sketches)` pattern. Zoom and pan math is a pure module; a `ZoomableImage` component applies it to the Kroki `<img>`. Mermaid keeps Obsidian's own controls and only gets a full-height `.mermaid` element.

**Tech Stack:** TypeScript, Svelte 5, CodeMirror 6, CSS, Vitest with jsdom (`obsidian` is aliased to `tests/support/obsidian.ts`), headless Microsoft Edge for layout checks.

**Spec:** `docs/superpowers/specs/2026-12-03-diagram-preview-fill-design.md`

## Global Constraints

- The two columns stay side by side, equal in width, filling the height left under the title bar and any banner. They stop shrinking at 320px; then the page scrolls.
- Kroki SVG stays an `<img>`. It is never inserted into the page as markup.
- Obsidian's Mermaid controls are not replaced, restyled or intercepted.
- Kroki zoom runs from the fitted size (natural size, shrunk if needed to fit the width) to 3× natural size. A plain scroll never zooms. Every new render starts fitted.
- The layout must not depend on Mermaid offering zoom (minimum Obsidian 1.14.0).
- `styles.css` uses Obsidian CSS variables only.
- Version goes from 0.22.0 to 0.23.0, as its own `chore: update version to 0.23.0` commit.
- Work on `feat/diagram-preview-fill`. Do not push. Every commit message ends with the session's attribution trailer.

## Review Focus

- A Kroki SVG with no natural size (reported as 0×0): zooming does nothing, and no `NaN` reaches the style (Tasks 2 and 3).
- The pane is resized while zoomed: the diagram returns to fitted rather than being stranded out of view (Task 3).
- A scrollbar vanishing as zoom starts: not treated as a resize, so the zoom holds (Task 3).
- A tall diagram scrolled down, then zoomed: the point under the pointer stays put (Task 3).
- A long diagram list: it scrolls in its own column without stretching the editor or scrolling the page (Task 1).

---

### Task 1: Full-height layout

**Files:**
- Modify: `src/ui/diagrams/DiagramsModule.svelte` (root `div` gets `ac-split ac-diagrams`), `styles.css`
- Test: `tests/ui/diagrams/DiagramsModule.test.ts`; a layout harness in the session scratchpad (not committed)

**Interfaces:**
- Produces: the DOM hook `.ac-split.ac-diagrams > .ac-diagram-main`. `.ac-diagram-preview` is a flex column with a definite height, so a child with `flex: 1; min-height: 0` fills it (Task 3 relies on this).

- [ ] **Step 1: Write the failing test**

In `DiagramsModule.test.ts`, using that file's existing setup:

```ts
it("marks the module so the editor and preview can fill it", async () => {
  // render as the file's other tests do
  expect(target.querySelector(".ac-split.ac-diagrams > .ac-diagram-main")).not.toBeNull();
});
```

- [ ] **Step 2: Build the layout harness**

jsdom does no layout, so measure in a real engine. In an empty scratchpad directory:

- A page that links the repo's `styles.css`, defines the `--size-*` variables it needs, makes `body` fill the window, and builds `.ac-workspace > nav.ac-nav + main.ac-module > .ac-split.ac-diagrams > aside.ac-file-list + .ac-diagram-main > .ac-module-header + .ac-diagram-editor`.
- `.ac-source` holds a real editor: bundle `createSourceEditor` from `src/ui/diagrams/source-editor.ts` with esbuild, with 300 lines of source.
- `.ac-diagram-preview > .ac-mermaid > .mermaid`, filled by `pele.mount(element, source, { zoom: {} })` with a flowchart wide enough to be shrunk. `pele.min.js` is a copy of `lib/pele.min.js` read out of the installed `obsidian-1.16.0.asar`, kept in its own subdirectory.
- The page writes its measurements as JSON into `<pre id="result">`.

Run each case with `"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" --headless=new --user-data-dir=<scratch>/profile --window-size=W,H --virtual-time-budget=5000 --dump-dom file://<page>`.

| Check | Window | Passes when |
|---|---|---|
| C1 | 1400×900 | `.ac-diagram-editor` bottom is within 2px of the module's content bottom |
| C2 | 1400×900 | `.ac-source` and `.ac-diagram-preview` heights differ by at most 1px |
| C3 | 1400×900 | `.cm-scroller` `scrollHeight > clientHeight`, and `.ac-module` does not scroll |
| C4 | 1400×900 | `.mermaid` height is within 2px of the preview's; after a `dblclick` on it, the `svg` height is at least that minus 2px |
| C5 | 1400×420 | `.ac-diagram-editor` height is 320±1px, and `.ac-module` scrolls |
| C6 | 1400×900, 60 list entries | `.ac-file-list` scrolls, and `.ac-module` does not |

- [ ] **Step 3: Run both to verify they fail**

Run: `npx vitest run tests/ui/diagrams/DiagramsModule.test.ts`, then the harness.
Expected: the new test FAILS; at least C1, C3 and C4 fail against the current CSS. If pele cannot be mounted outside Obsidian, record that, run the other checks, and leave the zoom half of C4 to the manual check.

- [ ] **Step 4: Implement**

Add the class. In `styles.css`: under `.ac-module:has(> .ac-diagrams)` make the module a column and let the split, `.ac-diagram-main` and `.ac-diagram-editor` take the free height (`min-height: 320px` on the editor grid, one row of `minmax(0, 1fr)`, stretched). Replace the editor's `min-height: 420px` with filling `.ac-source`, scrolling in `.cm-scroller`. The preview scrolls its own overflow; `.mermaid` and any wrapper between it and `.ac-mermaid` fill the preview. The diagram list scrolls its own overflow.

- [ ] **Step 5: Run both to verify they pass**

Run the same two commands. Expected: the test passes and C1–C6 pass.

- [ ] **Step 6: Commit**

```bash
git add src/ui/diagrams/DiagramsModule.svelte styles.css tests/ui/diagrams/DiagramsModule.test.ts
git commit -m "feat: fill the window with the diagram editor and preview"
```

---

### Task 2: Zoom and pan math

**Files:**
- Create: `src/ui/diagrams/pan-zoom.ts`
- Test: `tests/ui/diagrams/pan-zoom.test.ts`

**Interfaces:**
- Produces:

```ts
export interface Size { width: number; height: number }
export interface Point { x: number; y: number }
/** Image scale (1 = natural) and the offset of its top-left corner within the view, in px. */
export interface View { scale: number; x: number; y: number }
export const MAX_SCALE = 3;
export const ZOOM_STEP = 1.5;
export const PAN_STEP = 40;
export function fitScale(natural: Size, box: Size): number;
export function clampView(view: View, natural: Size, box: Size): View;
/** Zooms about `point`; null means "back to fitted". */
export function zoomAt(view: View, factor: number, point: Point, natural: Size, box: Size): View | null;
export function panBy(view: View, dx: number, dy: number, natural: Size, box: Size): View;
```

- [ ] **Step 1: Write the failing tests**

```ts
const box = { width: 500, height: 400 };
const wide = { width: 1000, height: 500 };
const small = { width: 100, height: 50 };
const fitted = { scale: 0.5, x: 0, y: 0 };

describe("pan and zoom", () => {
  it("fits to the width without enlarging, and survives a missing size", () => {
    expect(fitScale(wide, box)).toBe(0.5);
    expect(fitScale(small, box)).toBe(1);
    expect(fitScale({ width: 0, height: 0 }, box)).toBe(1);
  });

  it("zooms about a point", () => {
    expect(zoomAt(fitted, 2, { x: 250, y: 100 }, wide, box)).toEqual({ scale: 1, x: -250, y: -100 });
  });

  it("stops at 3x natural, and returns to fitted at the bottom", () => {
    expect(zoomAt(fitted, 100, { x: 0, y: 0 }, wide, box)!.scale).toBe(3);
    expect(zoomAt({ scale: 1, x: -250, y: -100 }, 0.25, { x: 0, y: 0 }, wide, box)).toBeNull();
    expect(zoomAt(fitted, 0.5, { x: 0, y: 0 }, wide, box)).toBeNull();
  });

  it("does nothing for an image with no natural size", () => {
    expect(zoomAt({ scale: 1, x: 0, y: 0 }, 2, { x: 0, y: 0 }, { width: 0, height: 0 }, box)).toBeNull();
  });

  it("keeps a large image covering the view", () => {
    const view = { scale: 1, x: 0, y: 0 };
    expect(panBy(view, -9999, -9999, wide, box)).toEqual({ scale: 1, x: -500, y: -100 });
    expect(panBy(view, 50, 50, wide, box)).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("keeps a small image inside the view", () => {
    const view = { scale: 2, x: 0, y: 0 };
    expect(panBy(view, 50, 20, small, box)).toEqual({ scale: 2, x: 50, y: 20 });
    expect(panBy(view, 9999, 9999, small, box)).toEqual({ scale: 2, x: 300, y: 300 });
    expect(clampView({ scale: 2, x: -50, y: -50 }, small, box)).toEqual({ scale: 2, x: 0, y: 0 });
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/diagrams/pan-zoom.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement the interface**

`fitScale` is `min(1, box.width / natural.width)`, or 1 when either width is not positive. On each axis, with `slack = box − natural × scale`, the offset is clamped to `[min(0, slack), max(0, slack)]`. `zoomAt` limits the scale to `[fitScale, MAX_SCALE]` and returns null at or below `fitScale × 1.001`, or when either natural dimension is not positive.

- [ ] **Step 4: Run to verify they pass**

Run: the same command. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/diagrams/pan-zoom.ts tests/ui/diagrams/pan-zoom.test.ts
git commit -m "feat: add zoom and pan math for the diagram preview"
```

---

### Task 3: Zoomable Kroki preview, docs and version

**Files:**
- Create: `src/ui/diagrams/ZoomableImage.svelte`, `tests/ui/diagrams/ZoomableImage.test.ts`
- Modify: `src/ui/diagrams/DiagramPreview.svelte`, `styles.css`, `README.md` (the **Diagrams** bullet), `docs/testing/phase-4-manual-checks.md`
- Modify (version): `package.json`, `package-lock.json`, `manifest.json`, `versions.json` if the script changes it
- Test: `tests/ui/diagrams/DiagramPreview.test.ts`

**Interfaces:**
- Consumes: everything Task 2 produces; `.ac-diagram-preview` as a full-height flex column (Task 1)
- Produces: `ZoomableImage.svelte` with props `{ src: string; alt: string }`:
  - `.ac-zoom` containing `.ac-zoom-view` (focusable, `tabindex="0"`) holding `img.ac-diagram-image` with `draggable="false"`, and beside the view the buttons `.ac-zoom-in`, `.ac-zoom-out`, `.ac-zoom-reset`, with `aria-label` "Zoom in", "Zoom out", "Reset zoom" and icons `zoom-in`, `zoom-out`, `rotate-ccw`
  - Fitted: no inline style on the image, the view scrolls. Zoomed: the view has `is-zoomed` and scroll offset 0; the image style is `width: <natural width × scale>px; transform: translate(<x>px, <y>px)`
  - Sizes are read at interaction time: the view's `clientWidth`/`clientHeight`, the image's `naturalWidth`/`naturalHeight`. The starting view when fitted is `{ scale: fitScale, x: -scrollLeft, y: -scrollTop }`

- [ ] **Step 1: Write the failing component tests**

```ts
// tests/ui/diagrams/ZoomableImage.test.ts  (jsdom; render from ../../support/svelte)
let resized: () => void = () => {};
beforeEach(() => vi.stubGlobal("ResizeObserver", class { constructor(callback: () => void) { resized = callback; } observe() {} disconnect() {} }));
afterEach(() => vi.unstubAllGlobals());

const define = (el: Element, values: Record<string, number>) => {
  for (const [key, value] of Object.entries(values)) Object.defineProperty(el, key, { value, writable: true, configurable: true });
};

function setup(natural = { width: 1000, height: 500 }) {
  const target = render(ZoomableImage, { src: "data:image/svg+xml;base64,AA==", alt: "Rendered diagram" });
  const view = target.querySelector<HTMLElement>(".ac-zoom-view")!;
  const img = target.querySelector<HTMLImageElement>("img.ac-diagram-image")!;
  define(view, { clientWidth: 500, clientHeight: 400, offsetWidth: 500, offsetHeight: 400, scrollTop: 0, scrollLeft: 0 });
  define(img, { naturalWidth: natural.width, naturalHeight: natural.height });
  const button = (name: string) => target.querySelector<HTMLButtonElement>(`.ac-zoom-${name}`)!;
  const send = (event: Event) => { view.dispatchEvent(event); flushSync(); return event; };
  const mouse = (type: string, clientX = 0, clientY = 0) => send(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true, cancelable: true }));
  const wheel = (init: WheelEventInit) => send(new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init }));
  const key = (name: string, init: KeyboardEventInit = {}) => send(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
  const style = () => [img.style.width, img.style.transform];
  return { view, img, button, mouse, wheel, key, style };
}

const FITTED = ["", ""];

describe("ZoomableImage", () => {
  it("starts fitted and zooms with the buttons, about the middle", () => {
    const { view, button, style } = setup();
    expect(style()).toEqual(FITTED);
    expect(button("out").disabled).toBe(true);
    expect(button("reset").disabled).toBe(true);
    click(button("in"));
    expect(style()).toEqual(["750px", "translate(-125px, 0px)"]);
    expect(view.classList.contains("is-zoomed")).toBe(true);
    click(button("reset"));
    expect(style()).toEqual(FITTED);
    for (let i = 0; i < 10 && !button("in").disabled; i++) click(button("in"));
    expect(style()[0]).toBe("3000px");
    expect(button("in").disabled).toBe(true);
  });

  it("toggles on double-click", () => {
    const { mouse, style } = setup();
    mouse("dblclick");
    expect(style()).toEqual(["1000px", "translate(0px, 0px)"]);
    mouse("dblclick");
    expect(style()).toEqual(FITTED);
  });

  it("zooms on Ctrl or Command scroll, never on a plain scroll", () => {
    const { wheel, style } = setup();
    expect(wheel({ deltaY: -100 }).defaultPrevented).toBe(false);
    expect(style()).toEqual(FITTED);
    expect(wheel({ deltaY: -100, ctrlKey: true }).defaultPrevented).toBe(true);
    expect(parseFloat(style()[0])).toBeGreaterThan(500);
    wheel({ deltaY: 100, metaKey: true });
    expect(style()).toEqual(FITTED);
  });

  it("drags only while zoomed, and not out of view", () => {
    const { mouse, style } = setup();
    mouse("pointerdown", 100, 100);
    mouse("pointermove", 60, 80);
    expect(style()).toEqual(FITTED);
    mouse("pointerup");
    mouse("dblclick");
    mouse("pointerdown", 100, 100);
    mouse("pointermove", 60, 80);
    expect(style()[1]).toBe("translate(-40px, -20px)");
    mouse("pointermove", -9999, -9999);
    expect(style()[1]).toBe("translate(-500px, -100px)");
    mouse("pointerup");
    mouse("pointermove", 500, 500);
    expect(style()[1]).toBe("translate(-500px, -100px)");
  });

  it("works from the keyboard, leaving shortcuts and fitted scrolling alone", () => {
    const { view, key, style } = setup();
    expect(view.getAttribute("tabindex")).toBe("0");
    expect(key("ArrowDown").defaultPrevented).toBe(false);
    expect(key("+", { metaKey: true }).defaultPrevented).toBe(false);
    expect(style()).toEqual(FITTED);
    key("+");
    expect(style()).toEqual(["750px", "translate(-125px, 0px)"]);
    key("ArrowRight");
    expect(style()[1]).toBe("translate(-165px, 0px)");
    key("0");
    expect(style()).toEqual(FITTED);
    key("=");
    key("-");
    expect(style()).toEqual(FITTED);
  });

  it("keeps the point under the pointer when a scrolled, tall diagram is zoomed", () => {
    const { view, mouse, style } = setup({ width: 500, height: 2000 });
    view.scrollTop = 100;
    mouse("dblclick");
    expect(style()).toEqual(["1000px", "translate(0px, -200px)"]);
    expect(view.scrollTop).toBe(0);
  });

  it("ignores zoom for an image with no natural size", () => {
    const { button, style } = setup({ width: 0, height: 0 });
    click(button("in"));
    expect(style()).toEqual(FITTED);
  });

  it("returns to fitted when the pane is resized, but not when only a scrollbar goes", () => {
    const { view, mouse, style } = setup();
    mouse("dblclick");
    define(view, { clientWidth: 515 });
    resized();
    flushSync();
    expect(style()[0]).toBe("1000px");
    define(view, { offsetWidth: 600 });
    resized();
    flushSync();
    expect(style()).toEqual(FITTED);
  });
});
```

And in `DiagramPreview.test.ts`:

```ts
it("starts each new Kroki render fitted", async () => {
  vi.useFakeTimers();
  const host = { app: new App(), plugin: { kroki: new KrokiClient(() => ({ enabled: true, url: "https://kroki.io" }), vi.fn(async () => ({ status: 200, text: "<svg/>", arrayBuffer: enc("<svg/>") }))), openSettings: vi.fn() }, setProject: vi.fn(), persist: vi.fn() };
  const target = document.body.appendChild(document.createElement("div"));
  const api = mount(PreviewHarness, { target, props: { host, type: "d2", source: "a -> b" } } as never) as { set(t: string, s: string): void };
  flushSync();
  await vi.advanceTimersByTimeAsync(700);
  await vi.waitFor(() => expect(target.querySelector(".ac-zoom img.ac-diagram-image")).not.toBeNull());
  const view = target.querySelector<HTMLElement>(".ac-zoom-view")!;
  const img = view.querySelector("img")!;
  for (const [el, key, value] of [[view, "clientWidth", 500], [view, "clientHeight", 400], [img, "naturalWidth", 1000], [img, "naturalHeight", 500]] as const) Object.defineProperty(el, key, { value, configurable: true });
  click(target.querySelector(".ac-zoom-in")!);
  expect(target.querySelector(".is-zoomed")).not.toBeNull();
  api.set("d2", "a -> c");
  flushSync();
  await vi.advanceTimersByTimeAsync(700);
  await vi.waitFor(() => expect(target.querySelector(".ac-zoom img")).not.toBeNull());
  expect(target.querySelector(".is-zoomed")).toBeNull();
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/diagrams/ZoomableImage.test.ts tests/ui/diagrams/DiagramPreview.test.ts`
Expected: FAIL, the component and `.ac-zoom` do not exist.

- [ ] **Step 3: Implement the component and use it for Kroki images**

Behavior the tests do not determine:
- Buttons and `+`/`=`/`-` zoom by `ZOOM_STEP` about the view's middle. Double-click zooms to `max(1, 2 × fitScale)` about the pointer.
- Wheel with Ctrl or Command: factor `2 ** (clamp(−deltaY, −24, 24) × 0.02)` about the pointer (relative to the view's `getBoundingClientRect`), always `preventDefault`.
- Keys with Ctrl, Command or Alt are ignored. Arrows move by `PAN_STEP` toward the arrow (ArrowRight shows more of the right side) and are handled only while zoomed.
- Dragging uses the primary button, captures the pointer where supported, and ends on `pointerup` or `pointercancel`.
- A `ResizeObserver` (where available) on the view resets to fitted when `offsetWidth` or `offsetHeight` differ from their values when zoom began.

In `styles.css`: `.ac-zoom` fills the preview and positions the controls at its top right; `.ac-zoom-view` fills it and scrolls; `.is-zoomed` hides overflow, shows a grab cursor and sets `touch-action: none`, and its image has no `max-width`, transforms from the top left and cannot be selected.

- [ ] **Step 4: Update the docs**

- `README.md`, in the **Diagrams** bullet, add: "The source editor and preview fill the window. Kroki previews zoom (buttons, double-click, ⌘/Ctrl-scroll) and drag to pan; Mermaid previews keep Obsidian's own zoom and pan."
- Manual checks, add item 11, **Full-height editor and preview.** In a tall and a short window, with a long source: the editor and preview fill the window and the source scrolls inside the editor. For a wide and a tall diagram of both Mermaid and Kroki: zoom, drag and reset work, and a zoomed Mermaid diagram uses the whole preview.

- [ ] **Step 5: Run everything**

Run: `npm run typecheck && npm test && npm run build`, then the Task 1 harness again.
Expected: all pass, C1–C6 included.

- [ ] **Step 6: Commit**

```bash
git add src/ui/diagrams tests/ui/diagrams styles.css README.md docs/testing/phase-4-manual-checks.md
git commit -m "feat: zoom and pan Kroki diagram previews"
```

- [ ] **Step 7: Bump the version**

```bash
npm version minor --no-git-tag-version
node version-bump.mjs
npm install
git add package.json package-lock.json manifest.json versions.json
git commit -m "chore: update version to 0.23.0"
```

Expected: `manifest.json` and `package.json` both read `0.23.0`.
