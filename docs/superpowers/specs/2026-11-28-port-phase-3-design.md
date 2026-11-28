# Architect Companion port — Phase 3 design: Architecture

Date: 2026-11-28
Status: Approved 2026-11-28 (open-question recommendations accepted; see the Decisions section at the end).
Builds on: Phase 1 (`2026-11-28-port-phase-1-design.md`) and Phase 2 (`2026-11-28-port-phase-2-design.md`). This phase relies on Phase 2's item-level saves, routing, `Tabs`/`ChoiceField` components and `ProjectState.run` result type.
Version: minor bump (0.3.x → 0.4.0).

## 1. Context

The Architecture module is where a project picks its primary architectural style and records its building blocks. It also compares styles against the project's prioritized quality characteristics.

The catalog is already ported to `src/domain/catalog.ts` and tested. It contains:

- `STYLES`, with per-characteristic ratings, topology, partitioning, cost tier, when-to-use text, pitfalls and block kinds;
- `TOPOLOGIES`;
- `INTEGRATION_PATTERNS` and `effectiveRatings`.

Source of truth for behavior: the app's `renderer/views/architecture-view.tsx`.

## 2. Scope

In scope: the Styles, Building blocks and Compare tabs, choosing the primary style, the microservices integration pattern, the rationale field, "Record as decision", and enabling Architecture everywhere it is still disabled. That covers the navigation, the Overview tile and the `/architecture` health link.

Out of scope: editing the style catalog. It stays static data, as in the app.

## 3. Behavior parity with the app

### 3.1 Styles tab

- **Style list:** grouped by topology, monolithic first, as the app's `ORDERED_STYLES` does. Each entry shows its name and summary, plus a "Primary" badge on the project's current primary style. The first style is selected by default.
- **Selected style detail:**
  - Buttons: "Use this style" (disabled and labelled "Primary style" when it is already primary) and "Record as decision".
  - Badges: topology; "Domain" or "Technical" partitioning; cost as `costLabel(costTier)` (`$`…`$$$$$`).
  - Text: summary, "Use it when", and the pitfalls list.
  - Microservices only: an "Integration pattern" select (Not chosen / Orchestration / Choreography). It shows the chosen pattern's `effect` text and the note "Fit profile scores below reflect this choice."
  - A rating profile: one row per characteristic with a 5-dot rating (green for 4 and above, yellow for 3, red for 2 and below) and the characteristic's definition as a tooltip.
  - The provenance note: "Based on Mark Richards' Architecture Styles Worksheet (v2.0)…", or "Estimated…" when `fromWorksheet` is false. The text is verbatim from the app.
  - "Why this style": the rationale textarea, with the app's placeholder.
- **"Record as decision"** creates a proposed ADR:
  - title `Adopt <style>`, tag `style`;
  - Context: `<summary>\n\nUse it when: <when>`;
  - Decision: the rationale, or `Use <style> as the primary architectural style.`;
  - Consequences: the pitfalls as a bullet list;
  - Alternatives: every other style as `- <name>: <summary>`.

  It then opens that ADR in Decisions.

### 3.2 Building blocks tab

- **"Add block"** opens a modal with Name, Kind and Responsibility.
  - The Kind options are the selected style's `blockKinds`, or `["Component"]`.
  - New blocks get a random UUID id, empty `technology` and an empty `dependsOn`.
- **List:** name, then `kind · responsibility`, with a Remove action.
- **Empty state:** "No building blocks yet", with the app's description.

### 3.3 Compare tab

- **Drivers:** quality items that are `driving` or `priority === "high"`. When there are none, show the orange callout "Mark driving or high-priority characteristics to score styles against this project."
- **Table:**
  - Columns: Style (with "· primary"), Topology, Cost, Fit, then one column per driver for the first four drivers.
  - Fit is `scoreStyle`: a weighted average of `effectiveRatings` over the drivers. The weight is high = 3, medium = 2, low = 1, plus 2 if driving. Characteristics the style doesn't rate are skipped, and the score is "—" when no driver is rated.
  - Rows are sorted by descending score.
- **Footnote:** the app's explanation of Fit.

`scoreStyle` moves into `src/domain/scoring.ts`, a pure function with unit tests that pin it against hand-computed values.

### 3.4 Subtitle

The module subtitle is the primary style's name, or "No primary style".

## 4. Storage

`ProjectStore` gains these methods, all built on Phase 2's `updateDoc` over `architecture/system.json`:

```ts
setPrimaryStyle(styleId: string): Promise<ArchitectureDoc>;
setIntegrationPattern(value: string): Promise<ArchitectureDoc>;     // "" clears
setRationale(text: string): Promise<ArchitectureDoc>;
upsertBlock(block: BuildingBlock): Promise<BuildingBlock>;
removeBlock(id: string): Promise<void>;
```

- **Field-level saves.** Each method changes only its own field or block, so an external edit to another field is kept.
- **Debounce.** The rationale and integration-pattern edits are debounced at 600 ms and flushed when the component unmounts. The app saved on every keystroke.
- **Primary style values.** `setPrimaryStyle` accepts only ids present in `STYLES`, or `""`. Unknown ids throw "Choose a style from the catalog".
- **Legacy value.** The legacy "orchestration" style is already migrated by `normalizeArchitecture`. On the next save that changes the architecture file, it is written back as `microservices` plus pattern `orchestration`. This is app behavior, recorded here so it isn't treated as a surprise rewrite.

## 5. UI

`src/ui/architecture/`:

- `ArchitectureModule.svelte` (tabs and subtitle)
- `StyleList.svelte`
- `StyleDetail.svelte`
- `RatingDots.svelte`
- `BlocksTab.svelte`
- `AddBlockModal.ts` (Obsidian `Modal`)
- `CompareTab.svelte`

Routing: `ModuleId` gains `"architecture"`, and view state `tab` remembers the active tab. The selected style is not persisted, so it starts on the primary style, or the first style if none is set.

Command: "Record architecture style as decision" acts on the active workspace's selected style and is disabled when none is selected. This is optional parity; the app has no menu item for it.

## 6. Error handling

- Store errors appear in a `Notice`, and the editor keeps its state.
- A block name is required: "Block name is required".

## 7. Security and threat model

There are no new capabilities beyond writing `architecture/system.json` through `updateDoc`, which control C-11 already covers. Style ids are checked against the catalog before they are written (§4). The threat model needs only a review-log row.

## 8. Testing

- **Domain:** `scoreStyle`:
  - weighting;
  - skipped characteristics;
  - the `null` result;
  - the integration-pattern adjustment through `effectiveRatings`, clamped to 1–5.
- **Store:**
  - each setter and block upsert/remove;
  - another field edited on disk survives;
  - unknown style ids are rejected.
- **UI:**
  - style list grouping and the primary badge;
  - "Use this style" updates the file and the badge;
  - the integration pattern appears only for microservices;
  - "Record as decision" creates the ADR with the exact fields above and navigates to it;
  - adding and removing blocks;
  - Compare sorting and the "—" cells;
  - the Overview tile and the `/architecture` health link now navigate.

## 9. Open questions

1. **Building-block editing.** The app can only add and remove blocks. Its data model also has `technology` and `dependsOn`, but no UI to edit them. Should this phase add an edit form for all four fields? Recommendation: add editing, as a small step beyond parity; otherwise fixing a block's name means removing and re-adding it.
2. **Building blocks as notes?** Blocks could link to notes, for example a component note per service. Recommendation: not now. Keep the app's JSON model.
3. **Compare column limit.** The app shows only the first four drivers as columns. Keep it, or scroll horizontally to show all of them? Recommendation: keep four, matching the app; the Fit score already uses every driver.

## 10. Decisions (2026-11-28)

The recommendations in §9 were accepted:

1. Building blocks get an edit form for name, kind, responsibility, technology and `dependsOn`.
2. Building blocks stay in the app's JSON model.
3. The Compare table shows the first four drivers as columns.
