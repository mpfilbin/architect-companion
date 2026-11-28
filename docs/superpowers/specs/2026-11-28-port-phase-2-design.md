# Architect Companion port — Phase 2 design: Requirements, Quality Attributes, Risks

Date: 2026-11-28
Status: Approved 2026-11-28 (open-question recommendations accepted; see the Decisions section at the end).
Builds on: `2026-11-28-port-phase-1-design.md`. Its whole-port decisions (§2) apply.
Version: minor bump (0.2.x → 0.3.0).

## 1. Context

Phase 1 delivered the domain layer for every module, the vault-backed `ProjectStore`, the workspace view, Overview and Decisions. The data types, normalizers, risk matrix (`domain/risks.ts`), requirement checks (`domain/checks.ts`), characteristic and tension catalog (`domain/catalog.ts`) and traceability are already ported and tested. Phase 2 adds the three JSON-backed modules that use them.

Source of truth for behavior: the app's `renderer/views/requirements-view.tsx`, `quality-view.tsx`, `risks-view.tsx` and `components/adr-links-field.tsx`.

## 2. Scope

In scope:

- **Shared foundation**, which Phases 3–5 also use:
  - safe item-level saves for module JSON files (§4);
  - generalized module routing (§5.1);
  - the `AdrLinksField` component (§5.2);
  - "New …" commands (§5.6).
- **Requirements module**: Register, Elicit and Qualify tabs, plus the requirement editor.
- **Quality Attributes module**: characteristic list, add-from-catalog, characteristic editor with a quality scenario, the driving-characteristic limit warning, and trade-offs with "Record as decision".
- **Risks module**: Register, Heat map and Process tabs, plus the risk editor with initial and residual ratings and warnings.
- **Links and health**: these modules' "Referenced by" entries in the Decisions editor and their Overview health links become clickable.

Out of scope: Architecture (Phase 3), Diagrams and Report (Phase 4), Sketches (Phase 5).

## 3. Behavior parity with the app

Each module keeps the app's fields, labels, helper text, ID formats and validation. In particular:

- **Requirement IDs** are `REQ-NNN`, `CON-NNN` (both constraint types) or `ASM-NNN` (assumption). The number is one more than the highest number across **all** prefixes, so ids look like REQ-001, CON-002 and so on. This is the app's rule (`blankRequirement`) and is kept as-is.
  - A new requirement's default priority is `must`, or `should` for assumptions.
  - Status is `captured`.
  - The statement is required: Save stays disabled until it has text.
  - On save, a `captured` requirement with no `qualifyRequirement` issues is promoted to `qualified`.
  - The editor shows the first qualify issue as a warning callout.
  - "Linked characteristic" is a single select over the project's quality items, stored as a one-element `linkedCharacteristics` array, or an empty array for None.
- **Elicit tab**: the `ELICITATION` question groups from `domain/catalog.ts`. "Capture" opens a new requirement of that group's type, with the question in Notes.
- **Qualify tab**: `qualifyAll` results. Each flagged requirement shows its issues and an Edit button. When nothing is flagged it shows the green message "Nothing flagged. Statements have a source, and quality items have a measure."
- **Quality items**:
  - **Adding:** characteristics are added only from `CHARACTERISTICS` entries not already in the project. A new item gets a random UUID id, `priority: "medium"` and `driving: false`, and copies `name`, `category` and `definition` from the catalog.
  - **Editing:** the editor covers priority, the driving toggle, the five scenario fields with the app's tooltips and placeholders, linked decisions and notes. Delete is a destructive action.
  - **List:** the subtitle is "N driving", or "Choose up to three drivers". More than three driving items shows the app's orange warning.
- **Trade-offs**:
  - The module shows every `TENSIONS` entry where at least one side is in the project. When only one side is present it adds "One side is not in this project yet."
  - Each trade-off has a "How will you lean…" text, a linked decision picked by ADR **file name** (the app stores `adrFileName`), and "Record as decision".
  - "Record as decision" creates a proposed ADR:
    - title `Trade-off: <left> and <right>`;
    - tag `trade-off`;
    - Context is the tension note and Decision is the lean text.
  - It then links the new ADR and opens it in Decisions.
- **Risks**:
  - **New risk:** ids are `RSK-NNN` (`blankRisk`). The name is required.
  - **Editor:** initial effect and frequency, mitigation, residual effect and frequency, owner, status, category, ADM phase, linked decisions and notes, with the app's descriptions on the choice options. The editor shows `warningsFor` warnings: residual lower than initial with no mitigation, and an open risk whose residual class is unacceptable.
  - **Register:** sorted with `sortedRisks`. When any open risk has an unacceptable residual class, a red callout is shown with the app's text. The subtitle is "N unacceptable", "N open" or "No risks yet".
  - **Heat map:** Initial and Residual 4×5 grids (effect × frequency) of open-risk counts, coloured by `impactMeta`. Clicking a cell switches to the Register filtered to that stage and cell, with a "Showing … Clear" bar.
  - **Process tab:** the `PROCESS_STEPS`, the classification explanation and `CLASSIFICATIONS`, plus the TOGAF trademark note, verbatim from the app.

Where this spec and the app differ, it is deliberate and listed in §9.

## 4. Storage: item-level saves

**Problem.** The app loads a module document once and writes the **whole** document back on every change. In Obsidian that would silently overwrite edits made in the meantime, for example by git sync, another device, or editing the JSON by hand.

**Design.** `ProjectStore` gets one generic read-modify-write primitive and thin per-module wrappers:

```ts
/** Re-reads the file inside vault.process, applies `mutate` to the parsed+normalized doc, writes it back. */
private async updateDoc<T>(relative: string, normalize: (v: unknown) => T, mutate: (doc: T) => T): Promise<T>;

upsertRequirement(item: Requirement): Promise<Requirement>;   // replace by id, or append
deleteRequirement(id: string): Promise<void>;
upsertQualityItem(item: QualityItem): Promise<QualityItem>;
deleteQualityItem(id: string): Promise<void>;
upsertTradeoff(note: TradeoffNote): Promise<TradeoffNote>;   // keyed by (leftId, rightId), as in the app
upsertRisk(risk: ArchitectureRisk): Promise<ArchitectureRisk>;
deleteRisk(id: string): Promise<void>;
```

**Rules:**

- The mutation runs on the content **inside** `vault.process`, so it starts from what is on disk at write time. Items edited by someone else are kept, and only the edited item changes.
- If the file is unreadable (Phase 1's `unreadable` set), or the content inside `process` fails to parse, the save throws `"<file> could not be read; fix or remove it before saving"` and the file is left unchanged.
- An upsert of an id that was deleted on disk in the meantime appends it again. That is acceptable, because the user explicitly saved it.
- A missing file is created with the normalized empty document and the mutation applied.
- Output is `JSON.stringify(doc, null, 2) + "\n"`, and every save calls `touchMeta`.
- **Saves are serialized per store.** A promise chain queues all mutating `ProjectStore` methods, including Phase 1's `saveAdr` and `deleteAdr`. This fixes the Phase 1 deferred finding where two overlapping saves could pick the same ADR number. It covers writes from one workspace tab; two tabs on the same project are a separate case (see §10).

## 5. UI

### 5.1 Routing

- `ModuleId` becomes `"overview" | "requirements" | "quality" | "risks" | "decisions"`. In `modules.ts`, Requirements, Quality and Risks are enabled.
- View state becomes `{ projectPath, module, item: string | null, tab: string | null }`, where `item` is the open item id or ADR file name (`""` for a new item). `parseViewState` still accepts the Phase 1 key `adr` and maps it to `item`, so saved layouts keep working. `tab` remembers the active tab.
- `WorkspaceHost.persist(module, item, tab?)` replaces `persist(module, adr)`.
- Each module follows the Decisions pattern: list, then an editor that replaces the list, with "← All …" to return. The editor is keyed by item, as Phase 1's editor is with `{#key}`.

### 5.2 Shared components (`src/ui/components/`)

- **`AdrLinksField.svelte`**: a port of `adr-links-field.tsx`. It lists linked ADRs as id, title and status badge, shows missing ids as "(missing decision)", has an unlink button per row, and a "Link a decision…" select. The select reads "No decisions yet" or "All decisions are linked" when appropriate.
- **`Tabs.svelte`**: a simple accessible tab strip (`role="tablist"`).
- **`ChoiceField.svelte`**: a labelled `<select>` that takes options with an optional detail line.
- **Editor conflict handling**: the Decisions editor's conflict handling (`editor-model.ts` `syncFromDisk`, the banner, `saving` guard) is generalized as `ItemEditorState<T>` (compare by value, replace or conflict, gone) and reused by all three editors.

### 5.3 Requirements

`src/ui/requirements/`:

- `RequirementsModule.svelte` (tabs)
- `RequirementList.svelte` (table: ID, Statement, Type, Priority, Status)
- `ElicitTab.svelte`
- `QualifyTab.svelte`
- `RequirementEditor.svelte`

The labels for types, priorities and statuses come from a `requirementLabels.ts` that copies the app's `TYPES`, `PRIORITIES` and `STATUSES`.

### 5.4 Quality

`src/ui/quality/`:

- `QualityModule.svelte` (list, driving warning, trade-offs)
- `AddCharacteristicModal.ts` (Obsidian `Modal` with a characteristic dropdown)
- `QualityEditor.svelte`
- `TradeoffCard.svelte`

**Trade-off text saving:**

- The lean text saves when it changes, with a 600 ms debounce. The app saved on every keystroke.
- A pending save is flushed when the component unmounts.

### 5.5 Risks

`src/ui/risks/`:

- `RisksModule.svelte` (tabs)
- `RiskRegister.svelte`
- `HeatMap.svelte`
- `ProcessTab.svelte`
- `RiskEditor.svelte`

Heat-map cells are buttons with the app's `aria-label`. The impact colours come from Obsidian's `--color-*` variables through the `ac-impact-*` classes.

### 5.6 Commands

These commands act on the active workspace tab. If none is active, they show the Notice "Open an Architect Companion project first".

- "New requirement"
- "New risk"
- "New decision"
- "Add quality characteristic"

They mirror the app's menu `new:*` actions.

### 5.7 Cross-module links

- **Decisions "Referenced by":** each entry now navigates to its module and item. Trade-offs go to the Quality module.
- **Overview "Needs attention":** issues with targets `/requirements`, `/quality`, `/risks` and `/decisions` are clickable. `/architecture` stays plain until Phase 3.
- **Overview tiles:** Requirements, Quality and Risks are enabled.

## 6. Error handling

- Validation messages:
  - "Requirement statement is required". The app disabled Save instead of showing a message; we do both.
  - "Risk name is required".
- Store errors appear in a `Notice`, as in Phase 1. A failed save keeps the editor open with its edits.
- A failed delete keeps the editor open. This fixes the Phase 1 deferred finding: `ProjectState.run` returns `{ ok: true, value } | { ok: false }`, so a void operation's success can be told apart from a failure.
- External change while the editor is dirty: the same banner and choices as Decisions.

## 7. Security and threat model

Phase 2 adds:

- **New write paths:** the three module JSON files, written through `updateDoc` only.
- **New regexes over user text:** none. The app's checks are already in `domain/checks.ts`, covered by C-6.
- **Text rendering:** user text is rendered only through Svelte text bindings.

Threat-model update: add a control **C-11 "Item-level read-modify-write"**, and an invariant test that a concurrent on-disk edit to another item survives a save.

## 8. Testing

- **Store:**
  - each upsert and delete, against the in-memory vault;
  - another item edited on disk survives an upsert;
  - an unparseable file is refused;
  - a missing file is created;
  - serialized saves: two concurrent `saveAdr` calls produce two different ids.
- **Domain:**
  - the requirement id and default rules: prefix, numbering shared across prefixes, default priority by type;
  - qualify-on-save promotion.

  These move into `domain/requirements.ts` as `blankRequirement` and `promoteIfQualified`.
- **UI** (jsdom), for each module:
  - list rendering and empty state;
  - editor create, edit and delete;
  - the required-field guard;
  - the conflict banner;
  - tabs: Elicit "Capture" pre-fills notes, the Qualify list, heat-map cell → filtered register → Clear, the driving > 3 warning, trade-off "Record as decision" creates and links an ADR.
- **Routing:** `parseViewState` maps the legacy `adr` key, and new modules round-trip.
- **Fake vault:** extend it so `process` exposes the race. A test hook changes the file between `cachedRead` and `process`, which proves the item-level merge.

## 9. Deliberate differences from the app

1. Item-level read-modify-write instead of whole-document overwrite (§4).
2. Trade-off text saves with a debounce, not on every keystroke.
3. Editors replace the list in the module pane instead of opening dialogs, matching Phase 1's Decisions.
4. The required-field rule also shows a message, not only a disabled Save.

## 10. Open questions

1. **Two workspace tabs on the same project** each get their own `ProjectStore`, so the per-store save queue doesn't cover writes between them. Should stores be shared per project root through a plugin-level registry? Recommendation: yes, a small `Map<root, ProjectStore>` on the plugin with reference counting.
2. **Requirement numbering across prefixes.** Keep the app's shared counter (REQ-001, CON-002), or number each prefix separately? Recommendation: keep it, for parity with existing project files.
3. **Should trade-off notes link decisions by ADR id like everything else?** The app uses `adrFileName`. Recommendation: keep `adrFileName` for file compatibility, and show the id in the UI.

## 11. Decisions (2026-11-28)

The recommendations in §10 were accepted:

1. Stores are shared per project root through a plugin-level registry with reference counting.
2. Requirement numbering stays shared across prefixes, as in the app.
3. Trade-off notes keep `adrFileName`, and the UI shows the ADR id.
