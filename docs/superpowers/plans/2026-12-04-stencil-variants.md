# Picture and Editable Variants of a Stencil Group Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import a library as both pictures and editable shapes into one group, and switch the group between the two versions.

**Architecture:** Each library item is stored as two items sharing a `pair` id (a picture and a shapes item). The group file records the chosen `view`. A pure rule decides which items a group shows. `StencilStore` keeps pairs in step on rename and delete, and gains `setView`. The import dialog gains **Both**, and the panel gains the switch.

**Tech Stack:** TypeScript, Svelte 5, Vitest with jsdom (`obsidian` is aliased to `tests/support/obsidian.ts`).

**Spec:** `docs/superpowers/specs/2026-12-04-stencil-variants-design.md`. It builds on the stencils and editable-import code (PR #19, branch `feat/edit-stencils`).

## Global Constraints

- No network request. `src/domain/` imports nothing from `obsidian`, `svelte`, the DOM or tldraw. `StencilStore` stays the only writer of the stencil folder, serialized and re-reading before it changes a file.
- Stencil items stay `kind: "picture"` or `kind: "shapes"`. Optional `pair`: a string of 1 to 64 characters from letters, digits, `-` and `_`. Optional group `view`: `"pictures"` or `"shapes"`.
- An item is **paired** only when exactly one item of the other kind has the same `pair` id. Any other `pair` value makes the item behave as unpaired.
- A group's visible stencils are its unpaired items plus, for each pair, the item of the kind the group's `view` names (default `"pictures"`). A group with no pair shows no switch and ignores `view`.
- File `version` is 2 when any item has a `pair` or the group has a `view`, otherwise 1. The reader accepts 1 and 2 and drops invalid `pair` or `view` values, keeping the item.
- Renaming or deleting a stencil acts on both items of its pair. A new name must not be used by another stencil in the group (a pair counts once). A repeated name gets "(2)", "(3)", once per pair.
- Importing a library whose group name exists still replaces the whole group after asking. **Both** and **Editable shapes** are offered only when the sketch editor is ready.
- A library item built one way only is stored as a single unpaired stencil. A library with nothing drawable either way is refused and writes nothing.
- Limits and the 2 MB per stencil are unchanged. Styles use Obsidian CSS variables only, every class prefixed `ac-`.
- Version goes 0.25.0 → 0.26.0 as its own `chore: update version to 0.26.0` commit. Work on `feat/stencil-variants`. Do not push. Every commit message ends with the session's attribution trailer.

## Review Focus

- A stencil that vanishes from both views: dangling or duplicate `pair` ids, a hand-edited or invalid `view` (Tasks 1, 6).
- Rename or delete of a pair: both items change together, a name clash is refused, and a dangling pair id affects only its own item (Task 2).
- **Both** when one side builds nothing, or the editor goes away mid-import: single unpaired stencils, no half-written pair, and a refusal only when neither side has anything (Tasks 4, 5).
- Switching the view while the panel is open elsewhere, or after a hand edit of the file: the panel follows and never shows a stale view (Task 6).
- A version 2 file: never silently rewritten as version 1, and groups without pairs stay version 1 (Task 1).

---

### Task 1: Pairs and views in the stencil format

**Files:**
- Modify: `src/domain/stencils.ts`
- Test: `tests/domain/stencils.test.ts`

**Interfaces:**
- Produces:

```ts
export type StencilView = "pictures" | "shapes";
// StencilItem (both kinds) gains `pair?: string`; StencilGroup gains `view?: StencilView`.
export function isValidPairId(value: unknown): value is string;
/** The other version of `item`, when it is paired; undefined otherwise. */
export function counterpartOf(items: StencilItem[], item: StencilItem): StencilItem | undefined;
/** The stencils a group shows: unpaired items, plus each pair's item of the group's view (default pictures). */
export function visibleItems(group: StencilGroup): StencilItem[];
export function hasPairs(group: StencilGroup): boolean;
export interface GroupListing { group: StencilGroup; items: StencilItem[]; paired: boolean; view: StencilView }
/** `searchGroups` renamed and extended: the groups with their visible stencils whose names contain `query` (trimmed, case-insensitive). Empty groups drop out only while searching. */
export function listGroups(groups: StencilGroup[], query: string): GroupListing[];
```
- `searchGroups` is removed (its only caller is the panel, updated in Task 6; until then the panel imports `listGroups`' predecessor, so this task also updates that one import and call minimally: see Step 3).

- [ ] **Step 1: Write the failing tests** (add to `tests/domain/stencils.test.ts`, inside its `describe`; replace the old `searchGroups` test with the `listGroups` one below)

```ts
const validContent = { shapes: [], bindings: [], rootShapeIds: [], assets: [], schema: { schemaVersion: 2, sequences: {} } };
const pic = (id: string, name: string, pair?: string) => ({ id, name, kind: "picture" as const, svg: "<svg/>", width: 10, height: 10, ...(pair ? { pair } : {}) });
const shp = (id: string, name: string, pair?: string) => ({ id, name, kind: "shapes" as const, content: validContent, thumbnail: "data:image/png;base64,AA==", width: 10, height: 10, ...(pair ? { pair } : {}) });

it("round-trips pairs and a view, writing version 2 only when needed", () => {
  const group = { name: "G", view: "shapes" as const, items: [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")] };
  const text = serializeGroup(group);
  expect(JSON.parse(text).version).toBe(2);
  expect(parseGroup(text)).toEqual(group);
  const plain = serializeGroup({ name: "G", items: [pic("a", "A")] });
  expect(JSON.parse(plain).version).toBe(1);
  expect(JSON.parse(plain)).not.toHaveProperty("view");
  expect(JSON.parse(serializeGroup({ name: "G", view: "pictures", items: [pic("a", "A")] })).version).toBe(2);
});
it("reads version 1 and 2, and drops invalid pair and view values but keeps the items", () => {
  const file = (version: number, extra: object, items: object[]) => JSON.stringify({ format: STENCIL_FORMAT, version, name: "G", ...extra, items });
  expect(parseGroup(file(1, {}, [pic("a", "A")]))!.items).toHaveLength(1);
  const messy = parseGroup(file(2, { view: "both" }, [{ ...pic("a", "A"), pair: 5 }, { ...pic("b", "B"), pair: "bad id!" }, { ...pic("c", "C"), pair: "x".repeat(65) }]))!;
  expect(messy.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
  expect(messy.items.every((i) => i.pair === undefined)).toBe(true);
  expect(messy.view).toBeUndefined();
  expect(parseGroup(file(3, {}, []))).toBeNull();
});
it("checks pair ids", () => {
  for (const ok of ["p0", "a-b_C9", "x".repeat(64)]) expect(isValidPairId(ok), ok).toBe(true);
  for (const bad of ["", "x".repeat(65), "a b", "é", 5, null, undefined]) expect(isValidPairId(bad), String(bad)).toBe(false);
});
it("treats an item as paired only when exactly one item of the other kind shares its pair id", () => {
  const items = [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")];
  expect(counterpartOf(items, items[0])).toBe(items[1]);
  expect(counterpartOf(items, items[1])).toBe(items[0]);
  expect(counterpartOf(items, items[2])).toBeUndefined();
  const lone = [pic("a", "A", "p0")];
  expect(counterpartOf(lone, lone[0])).toBeUndefined();
  const twice = [pic("a", "A", "p0"), pic("c", "C", "p0"), shp("b", "A", "p0")];
  expect(twice.map((item) => counterpartOf(twice, item))).toEqual([undefined, undefined, undefined]);
});
it("shows unpaired items always, and each pair's item of the view, defaulting to pictures", () => {
  const items = [pic("a", "A", "p0"), shp("b", "A", "p0"), pic("c", "C")];
  const ids = (view?: "pictures" | "shapes") => visibleItems({ name: "G", items, ...(view ? { view } : {}) }).map((i) => i.id);
  expect(ids()).toEqual(["a", "c"]);
  expect(ids("pictures")).toEqual(["a", "c"]);
  expect(ids("shapes")).toEqual(["b", "c"]);
  // a dangling or duplicate pair id never hides a stencil
  const broken = [pic("a", "A", "p0"), pic("c", "C", "p0"), shp("b", "A", "p0"), shp("d", "D", "p9")];
  expect(visibleItems({ name: "G", view: "shapes", items: broken }).map((i) => i.id)).toEqual(["a", "c", "b", "d"]);
  expect(hasPairs({ name: "G", items })).toBe(true);
  expect(hasPairs({ name: "G", items: broken })).toBe(false);
  expect(hasPairs({ name: "G", items: [pic("a", "A")] })).toBe(false);
});
it("lists groups with their visible stencils, searching names across groups", () => {
  const groups = [
    { name: "b", items: [pic("1", "Queue")] },
    { name: MY_STENCILS, items: [pic("2", "Queue app")] },
    { name: "Flow", view: "shapes" as const, items: [pic("3", "Condition", "p0"), shp("4", "Condition", "p0"), pic("5", "Solo")] },
  ];
  expect(listGroups(groups, " QUEUE ").map((l) => [l.group.name, l.items.length])).toEqual([["b", 1], [MY_STENCILS, 1]]);
  const all = listGroups(groups, "");
  expect(all.map((l) => [l.group.name, l.items.map((i) => i.id), l.paired, l.view])).toEqual([["b", ["1"], false, "pictures"], [MY_STENCILS, ["2"], false, "pictures"], ["Flow", ["4", "5"], true, "shapes"]]);
  expect(listGroups(groups, "cond").map((l) => l.items.map((i) => i.kind))).toEqual([["shapes"]]); // only the visible version matches
  expect(listGroups([{ name: "Empty", items: [] }], "")).toHaveLength(1);
  expect(listGroups([{ name: "Empty", items: [] }], "x")).toHaveLength(0);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/domain/stencils.test.ts`
Expected: FAIL, the new exports do not exist.

- [ ] **Step 3: Implement the interfaces**

`parseGroup` accepts `version` 1 or 2; items keep a `pair` only if `isValidPairId`, and the group keeps `view` only if it is `"pictures"` or `"shapes"`. `serializeGroup` writes version 2 when any item has `pair` or the group has `view`, and leaves absent fields out. `counterpartOf` finds items with the same `pair` id: it returns the one of the other kind only when exactly one other-kind item and no other same-kind item share the id. Replace `searchGroups` with `listGroups`, and update `StencilPanel.svelte`'s import and its single call so it still compiles and behaves as before for groups without pairs (`listGroups(groups ?? [], query).map((entry) => entry.group)` is enough until Task 6).

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS, no type errors (the whole suite, since the panel changed).

- [ ] **Step 5: Commit**

```bash
git add src/domain/stencils.ts src/ui/sketches/StencilPanel.svelte tests/domain/stencils.test.ts
git commit -m "feat: pair stencil versions in the file format and decide which a group shows"
```

---

### Task 2: The store keeps pairs together

**Files:**
- Modify: `src/storage/StencilStore.ts`
- Test: `tests/storage/StencilStore.test.ts`

**Interfaces:**
- Consumes: `StencilView`, `isValidPairId`, `counterpartOf` (Task 1)
- Produces:

```ts
// NewStencil gains `pair?: string`.
importGroup(name: string, items: NewStencil[], options?: { view?: StencilView }): Promise<StencilGroup>;
setView(groupName: string, view: StencilView): Promise<void>;   // throws "Group not found"
// renameItem and deleteItem act on both items of a pair (via counterpartOf); addItems and build number a repeated name once per pair.
```

- [ ] **Step 1: Write the failing tests** (add to `tests/storage/StencilStore.test.ts`; reuse `picture`, `store`, `env`)

```ts
const validContent = { shapes: [], bindings: [], rootShapeIds: [], assets: [], schema: { schemaVersion: 2, sequences: {} } };
const pair = (name: string, id: string) => [
  { name, kind: "picture" as const, svg: "<svg/>", width: 10, height: 10, pair: id },
  { name, kind: "shapes" as const, content: validContent, thumbnail: "data:image/png;base64,AA==", width: 10, height: 10, pair: id },
];

it("stores both versions of a pair under one name, with the view, as a version 2 file", async () => {
  await store.importGroup("Flow", [...pair("Condition", "p0"), picture("Solo")], { view: "shapes" });
  const [group] = await store.groups();
  expect(group.view).toBe("shapes");
  expect(group.items.map((i) => [i.name, i.kind, i.pair])).toEqual([["Condition", "picture", "p0"], ["Condition", "shapes", "p0"], ["Solo", "picture", undefined]]);
  expect(JSON.parse(env.vault.text("Stencils/flow.stencils.json")!).version).toBe(2);
});
it("keeps a group without pairs at version 1", async () => {
  await store.importGroup("Icons", [picture("A")]);
  expect(JSON.parse(env.vault.text("Stencils/icons.stencils.json")!).version).toBe(1);
});
it("numbers a repeated name once for the pair", async () => {
  await store.importGroup("Flow", pair("Condition", "p0"));
  const added = await store.addItems("Flow", pair("Condition", "p1"));
  expect(added.map((i) => i.name)).toEqual(["Condition (2)", "Condition (2)"]);
});
it("refuses an invalid pair id and writes nothing", async () => {
  await expect(store.importGroup("Flow", [{ ...picture("A"), pair: "bad id!" }])).rejects.toThrow("could not be saved");
  expect(env.vault.getFiles()).toHaveLength(0);
});
it("renames both versions of a pair, refusing a name another stencil uses", async () => {
  await store.importGroup("Flow", [...pair("Condition", "p0"), picture("Solo")]);
  const [group] = await store.groups();
  await store.renameItem("Flow", group.items[0].id, " Decision ");
  expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Decision", "Decision", "Solo"]);
  await expect(store.renameItem("Flow", group.items[1].id, "Solo")).rejects.toThrow("already");
  await store.renameItem("Flow", group.items[1].id, "Decision"); // its own pair's name is not a clash
});
it("deletes both versions of a pair", async () => {
  await store.importGroup("Flow", [...pair("Condition", "p0"), picture("Solo")]);
  const [group] = await store.groups();
  await store.deleteItem("Flow", group.items[1].id);
  expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Solo"]);
});
it("changes only the one item when its pair id dangles", async () => {
  const text = serializeGroup({ name: "Flow", items: [{ id: "a", name: "A", kind: "picture", svg: "<svg/>", width: 1, height: 1, pair: "p0" }, { id: "b", name: "B", kind: "picture", svg: "<svg/>", width: 1, height: 1 }] });
  await env.vault.seed("Stencils/flow.stencils.json", text);
  await store.renameItem("Flow", "a", "Renamed");
  await store.deleteItem("Flow", "a");
  expect((await store.groups())[0].items.map((i) => i.id)).toEqual(["b"]);
});
it("sets the view, serialized with other saves, and refuses an unknown group", async () => {
  await store.importGroup("Flow", pair("Condition", "p0"));
  await Promise.all([store.setView("Flow", "shapes"), store.addItems("Flow", [picture("Late")])]);
  const [group] = await store.groups();
  expect(group.view).toBe("shapes");
  expect(group.items.map((i) => i.name)).toEqual(["Condition", "Condition", "Late"]);
  await expect(store.setView("Nope", "shapes")).rejects.toThrow("not found");
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/storage/StencilStore.test.ts`
Expected: the new tests FAIL; the earlier ones still pass.

- [ ] **Step 3: Implement**

`build` validates `pair` with `isValidPairId` (invalid throws "That stencil could not be saved"), carries it onto the stored item, and computes each name once per pair id within a batch (the second item of a pair reuses the first's name). `importGroup` stores `view` when given. `renameItem` renames the item and its `counterpartOf`, and treats a name as clashing only with items outside that pair; `deleteItem` removes the item and its counterpart. `setView` goes through `mutate` and sets `view`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/storage/StencilStore.ts tests/storage/StencilStore.test.ts
git commit -m "feat: keep both versions of a stencil together in the store and remember a group's view"
```

---

### Task 3: Library position on converted items

**Files:**
- Modify: `src/domain/excalidraw-library.ts`, `src/domain/excalidraw-shapes.ts`
- Test: `tests/domain/excalidraw-library.test.ts`, `tests/domain/excalidraw-shapes.test.ts`

**Interfaces:**
- Produces: `index: number` (the item's 0-based position in the library file) on `LibraryItem`, `LibraryPicture` and `EditableItem`. `readLibraryItems`, `drawLibraryItem`, `convertExcalidrawLibrary` and `convertLibraryToShapes` fill it; nothing else about them changes.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/domain/excalidraw-library.test.ts
it("keeps each item's position in the library, through skips", () => {
  const text = v2([rect()], [rect(), rect(), rect()], [rect()]);
  const limits = { ...LIBRARY_LIMITS, shapesPerItem: 2 };
  expect(readLibraryItems(text, limits).items.map((i) => i.index)).toEqual([0, 2]);
  expect(convertExcalidrawLibrary(text, limits).pictures.map((p) => [p.name, p.index])).toEqual([["Item 1", 0], ["Item 3", 2]]);
});
// tests/domain/excalidraw-shapes.test.ts
it("keeps each editable item's position in the library, through skips", () => {
  const text = lib([rect()], [{ ...rect(), type: "image" }], [rect({ type: "diamond" })]);
  expect(convertLibraryToShapes(text).items.map((i) => [i.name, i.index])).toEqual([["Item 1", 0], ["Item 3", 2]]);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/domain`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**

`readLibraryItems` records the `forEach` index on each kept item; `drawLibraryItem` copies `item.index` onto the picture; `convertLibraryToShapes` copies it onto each `EditableItem`.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/domain tests/domain
git commit -m "feat: keep each library item's position on converted items"
```

---

### Task 4: Importing both versions

**Files:**
- Modify: `src/services/stencil-import.ts`
- Test: `tests/services/stencil-import.test.ts`

**Interfaces:**
- Consumes: `index` (Task 3), `NewStencil` with `pair` (Task 2), `readLibraryItems`, `convertExcalidrawLibrary`, `importLibraryShapes`, `ContentBuilder`
- Produces:

```ts
export type Indexed<T> = T & { index: number };
// importLibraryText and importLibraryShapes now return items typed Indexed<NewPicture> / Indexed<NewShapes>.
export function importLibraryBoth(text: string, builder: ContentBuilder): { items: (NewPicture | NewShapes)[]; stencils: number; total: number; skipped: number };
```
- `items` are ordered by library position; an item built both ways gives a picture then a shapes item with the same `pair` id `p<index>` and the same name; an item built one way gives one item with no `pair`. `stencils` counts library items imported at all, `total` all usable library items, `skipped = total - stencils`. It throws "This library has nothing that can be drawn" only when neither side has anything.

- [ ] **Step 1: Write the failing tests** (reuse the file's `el`, `libText`, `threeItems` (two drawable items and an image-only one) and `validContent`)

```ts
it("makes a pair for each item built both ways, keyed by library position", () => {
  const island = { buildStencilContent: vi.fn(() => validContent) };
  const result = importLibraryBoth(threeItems, island);
  expect(result.items.map((i) => [i.name, i.kind, "pair" in i ? i.pair : undefined])).toEqual([
    ["Item 1", "picture", "p0"], ["Item 1", "shapes", "p0"], ["Item 2", "picture", "p1"], ["Item 2", "shapes", "p1"],
  ]);
  expect([result.stencils, result.total, result.skipped]).toEqual([2, 3, 1]);
});
it("stores an item built one way only as a single, unpaired stencil", () => {
  const island = { buildStencilContent: vi.fn(() => validContent) };
  island.buildStencilContent.mockReturnValueOnce(null as never);
  const result = importLibraryBoth(threeItems, island);
  expect(result.items.map((i) => [i.name, i.kind, "pair" in i ? i.pair : undefined])).toEqual([
    ["Item 1", "picture", undefined], ["Item 2", "picture", "p1"], ["Item 2", "shapes", "p1"],
  ]);
  expect(result.stencils).toBe(2);
});
it("keeps going when one side builds nothing, and refuses only when neither does", () => {
  const none = { buildStencilContent: () => null };
  expect(importLibraryBoth(threeItems, none).items.map((i) => i.kind)).toEqual(["picture", "picture"]);
  expect(() => importLibraryBoth(libText([el({ type: "image" })]), none)).toThrow("nothing that can be drawn");
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/services/stencil-import.test.ts`
Expected: FAIL, `importLibraryBoth` does not exist.

- [ ] **Step 3: Implement**

`importLibraryText` and `importLibraryShapes` carry `index` onto their items. `importLibraryBoth` runs both (a thrown "nothing that can be drawn" on one side means that side is empty), builds the `p<index>` pairs where an index appears on both sides, and counts with the library's own `readLibraryItems` totals.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/services/stencil-import.ts tests/services/stencil-import.test.ts
git commit -m "feat: import a library as pictures and editable shapes, paired by position"
```

---

### Task 5: The Both choice

**Files:**
- Modify: `src/ui/sketches/ImportModeModal.ts`, `src/ui/sketches/StencilPanel.svelte`
- Test: `tests/ui/sketches/ImportModeModal.test.ts`, `tests/ui/sketches/StencilPanel.test.ts`

**Interfaces:**
- Consumes: `importLibraryBoth` (Task 4), `importGroup(..., { view })` (Task 2)
- Produces: `ImportMode` becomes `"pictures" | "shapes" | "both"`. The dialog's **Import as** dropdown lists `pictures` ("Pictures (exact look)"), `shapes` ("Editable shapes"), `both` ("Both (switch between them)"); the suggestion still preselects `pictures` or `shapes`. When `shapesAvailable` is false only Pictures is listed, as now.
- The import: for **Both**, `importLibraryBoth`, then `store.importGroup(group, items, { view: suggestion.mode })`. The notice: `Imported N stencils into G (pictures and editable shapes)`, or `Imported N of T stencils into G (pictures and editable shapes); K skipped`.

- [ ] **Step 1: Write the failing tests**

```ts
// ImportModeModal.test.ts: update the first test's expected options and add the not-ready case
expect([...settingNamed("Import as").dropdowns[0].options]).toEqual([["pictures", "Pictures (exact look)"], ["shapes", "Editable shapes"], ["both", "Both (switch between them)"]]);
it("resolves Both when chosen", async () => {
  const choosing = chooseImportMode(new App() as never, { suggestion, shapesAvailable: true });
  settingNamed("Import as").dropdowns[0].change("both");
  await settingNamed("Import").buttons[0].click();
  expect(await choosing).toBe("both");
});
```

```ts
// StencilPanel.test.ts: extend the importAs helper's parameter type to "pictures" | "shapes" | "both", then add
it("imports both versions as one group, paired, with the suggested view", async () => {
  const { target, store, island } = await setup({ groups: {} });
  picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
  click(button(target, ".ac-stencil-import"));
  await importAs("both");
  await vi.waitFor(() => expect(notices).toContain("Imported 1 stencil into Decision flow control (pictures and editable shapes)"));
  const [group] = await store.groups();
  expect(group.view).toBe("shapes"); // the suggestion for a diagram library
  expect(group.items.map((i) => [i.kind, i.pair])).toEqual([["picture", "p0"], ["shapes", "p0"]]);
  expect(island.buildStencilContent).toHaveBeenCalled();
});
it("stops with a notice, writing nothing, if the editor stops being ready after choosing Both", async () => {
  const { target, env, island } = await setup({ groups: {} });
  island.isReady.mockReturnValueOnce(true).mockReturnValue(false);
  picked.mockResolvedValue([diagramLibraryFile("Decision flow control.excalidrawlib")]);
  click(button(target, ".ac-stencil-import"));
  await importAs("both");
  await vi.waitFor(() => expect(notices.some((n) => n.includes("not ready"))).toBe(true));
  expect(env.vault.getFiles()).toHaveLength(0);
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/sketches`
Expected: the new and changed tests FAIL.

- [ ] **Step 3: Implement**

Add `both` to `ImportMode` and the dropdown (listed only when `shapesAvailable`). In `importLibrary`, treat `both` like `shapes` for the readiness check, call `importLibraryBoth`, pass `{ view: suggestion.mode }` to `importGroup` (keep the suggestion in a local variable), and format the Both notice as above. Pictures and Editable shapes behave exactly as before.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/ui/sketches tests/ui/sketches
git commit -m "feat: offer Both when importing a library"
```

---

### Task 6: The switch in the panel

**Files:**
- Modify: `src/ui/sketches/StencilPanel.svelte`, `styles.css`
- Test: `tests/ui/sketches/StencilPanel.test.ts`

**Interfaces:**
- Consumes: `listGroups`, `GroupListing` (Task 1), `store.setView` (Task 2)
- Produces: the panel lists `listGroups(groups, query)`. A group whose listing has `paired: true` shows two buttons in its header, `.ac-stencil-view-pictures` ("Pictures") and `.ac-stencil-view-shapes` ("Editable"), the active one with `aria-pressed="true"`, each with `aria-label` "Show pictures in <group>" or "Show editable shapes in <group>". The group's count is the number of visible stencils. Clicking a button calls `store.setView(group.name, view)` then refreshes. Groups without pairs show no buttons.

- [ ] **Step 1: Write the failing tests** (a group seeded with `store.importGroup("Flow", [...pair("Condition","p0"), picture("Solo")], { view: "pictures" })` through the file's `setup`, using its `shapes`/`picture` helpers for the items, and the `pair` shape from Task 2)

```ts
it("shows the switch only for a group with pairs, and lists the version of the chosen view", async () => {
  const { target } = await setup({ groups: { "My stencils": [picture("Lambda")] } });
  expect(target.querySelector(".ac-stencil-view-pictures")).toBeNull();
  const flow = await setupFlow(); // a group "Flow": a Condition pair and a Solo picture, view pictures
  expect(names(flow.target)).toEqual(["Condition", "Solo"]);
  expect(groupEl(flow.target, "Flow").querySelector(".ac-stencil-view-pictures")!.getAttribute("aria-pressed")).toBe("true");
  expect(groupEl(flow.target, "Flow").textContent).toContain("2");
});
it("switches the view, saving it with the group, and places the version it shows", async () => {
  const { target, store, island } = await setupFlow();
  click(item(target, "Condition"));
  expect(island.placePicture).toHaveBeenCalledTimes(1);
  click(groupEl(target, "Flow").querySelector<HTMLButtonElement>(".ac-stencil-view-shapes")!);
  await vi.waitFor(async () => expect((await store.groups())[0].view).toBe("shapes"));
  await vi.waitFor(() => expect(groupEl(target, "Flow").querySelector(".ac-stencil-view-shapes")!.getAttribute("aria-pressed")).toBe("true"));
  expect(names(target)).toEqual(["Condition", "Solo"]);
  click(item(target, "Condition"));
  expect(island.placeShapes).toHaveBeenCalledTimes(1);
});
it("searches only the visible version, and renames and deletes both", async () => {
  const { target, store } = await setupFlow();
  type(target, "condition");
  expect(names(target)).toEqual(["Condition"]);
  type(target, "");
  click(action(target, "Rename Condition"));
  settingNamed("Name").texts[0].change("Decision");
  await settingNamed("Rename").buttons[0].click();
  await vi.waitFor(async () => expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Decision", "Decision", "Solo"]));
  click(action(target, "Delete Decision"));
  await vi.waitFor(async () => expect((await store.groups())[0].items.map((i) => i.name)).toEqual(["Solo"]));
});
it("follows a view change made outside the panel", async () => {
  const { env, store, target } = await setupFlow();
  vi.useFakeTimers();
  await store.setView("Flow", "shapes"); // as if from another tab
  await vi.advanceTimersByTimeAsync(300);
  await vi.waitFor(() => expect(groupEl(target, "Flow").querySelector(".ac-stencil-view-shapes")!.getAttribute("aria-pressed")).toBe("true"));
  expect(env.vault.getFiles().length).toBeGreaterThan(0);
});
it("never hides a stencil whose pair id dangles, and ignores a bad view", async () => {
  const { env, target } = await setupWithFile(serializeGroup({ name: "Odd", view: "shapes", items: [{ id: "a", name: "Lonely", kind: "picture", svg: "<svg/>", width: 1, height: 1, pair: "p0" }] }));
  expect(names(target)).toEqual(["Lonely"]);
  expect(groupEl(target, "Odd").querySelector(".ac-stencil-view-pictures")).toBeNull();
  expect(env.vault.getFiles()).toHaveLength(1);
});
```

(`setupFlow` and `setupWithFile` are small helpers beside `setup` in the test file: the first seeds the Flow group through the store as above and mounts the panel; the second seeds a raw group file and mounts the panel.)

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/sketches/StencilPanel.test.ts`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**

Replace the panel's `visible` derivation with `listGroups`, and render from each listing's `group` and `items` (the group name, rename and delete use `listing.group`; the open/closed rule and the count use `listing.items.length`). Add the two header buttons for paired listings. In `styles.css`, style them as a small segmented control with the active one highlighted, using Obsidian variables.

- [ ] **Step 4: Run to verify they pass**

Run: `npx vitest run && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/ui/sketches styles.css tests/ui/sketches
git commit -m "feat: switch a stencil group between its picture and editable versions"
```

---

### Task 7: Threat model, docs and version

**Files:**
- Modify: `docs/security/threat-model.md`, `README.md`, `docs/testing/stencils-manual-checks.md`
- Modify (version): `package.json`, `package-lock.json`, `manifest.json`, `versions.json` if the script changes it

- [ ] **Step 1: Update the threat model**

Extend **C-18**: the stencil file gained two validated fields (`pair`, a 1 to 64 character id of letters, digits, `-` and `_`; `view`, one of two values), invalid values are dropped when read, the format `version` is 2 only for groups that use them so an older plugin version ignores such a file rather than rewriting it, and pairs are kept together by the store inside its serialized, re-reading write. Add an invariant row for the pair and view reading (`tests/domain/stencils.test.ts` "reads version 1 and 2, and drops invalid pair and view values but keeps the items") and one for pairs never hiding a stencil (`"shows unpaired items always, and each pair's item of the view, defaulting to pictures"`). Add a section 11 review-log row dated today: no new capability; two validated fields on the stencil file.

- [ ] **Step 2: Update the README and manual checks**

- README, in the **Stencils** paragraph: **Import as** has a third choice, **Both**, which keeps the picture and the editable version of every item together; the group then has a **Pictures | Editable** switch that decides what the panel shows and what a click or drag places, remembered with the group; renaming or deleting a stencil changes both versions; importing the library again replaces the group.
- `docs/testing/stencils-manual-checks.md`, add: (16) Import Decision flow control as **Both**: the group shows a Pictures | Editable switch and starts on Editable. (17) Place from each view: the picture is an image, the editable one is real shapes you can retype. (18) Rename a stencil: both versions take the new name. Delete one: both go. (19) Import the same library again: it asks before replacing the group. (20) A group made of saved selections or SVG files shows no switch.

- [ ] **Step 3: Run everything**

Run: `npm run typecheck && npm test && npm run build`
Expected: all pass.

- [ ] **Step 4: Commit**

```bash
git add docs README.md
git commit -m "docs: record stencil variants in the threat model, README and manual checks"
```

- [ ] **Step 5: Bump the version**

```bash
npm version minor --no-git-tag-version
node version-bump.mjs
npm install
git add package.json package-lock.json manifest.json versions.json
git commit -m "chore: update version to 0.26.0"
```

Expected: `manifest.json` and `package.json` both read `0.26.0`.
