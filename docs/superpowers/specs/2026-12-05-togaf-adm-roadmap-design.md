# TOGAF ADM: roadmap and groundwork

## Goal

Cover more of the TOGAF Architecture Development Method, for both enterprise architects and application or solution
architects. Navigation stays organised by what the architect is working on. The ADM becomes an optional view across
it, not the structure of the project, because risks, requirements and decisions recur in every phase.

## Scope

Phases rated High or Medium value, in this order. Each step gets its own design spec before it is built.

| Step | Work | ADM phase |
| --- | --- | --- |
| 1 | Groundwork: keep unknown data on save, refuse newer formats, share the ADM material | – |
| 2 | Principles; stakeholders and concerns, scope and vision | Preliminary, A |
| 3 | Baseline and target architecture, with gap analysis | C, D |
| 4 | An optional ADM view; then work packages, transition architectures and a roadmap | E, F |

Deferred at first (rated Low to Medium or lower), and picked up afterwards (see "Phases B, G and H" below):
business architecture (B), compliance reviews (G), change requests (H).

## Decisions

- **Principles and stakeholders belong to a project** (2026-12-05), like everything else. Sharing them across
  projects is left to the copy feature below.

## Later: copy between projects

Copying chosen information from one project to another is wanted after these steps, with its own spec. So that
later steps do not make it harder:

- Each item should make sense on its own, and tolerate links that point at nothing.
- A copied item gets a free id in the target project, and links to items not copied with it are dropped.
- Quality characteristics are matched across projects by `catalogId`; their item ids are per project.

## Open questions

- **Links between items.** Each relationship (`adrIds`, `linkedCharacteristics`) is wired by hand in
  `traceability.ts` and the editors. Step 2 adds several, so design a general reference with it.
- **Later:** group the module navigation as it grows, and split `ProjectStore.ts` by document type.

## Step 1: groundwork

### Unknown data survives a save

The normalizers build documents from known fields, so a save used to delete anything else in a structured file.
`keepUnknownFields` (`domain/preserve.ts`) now merges the file being replaced into the document being written, for
`architect.json` and the four module files:

- Known fields come from the new document. Object keys only the file has are kept, at every depth.
- List entries are matched by `id`. A deleted entry takes its unknown fields with it.
- The file wins for unknown fields, so a form that built its item afresh, or from an older load, cannot drop them.
- Fields the plugin removed on purpose are listed in `RETIRED_FIELDS` and still dropped (`rationale` in
  `architecture/system.json`). Add to it whenever a stored field is removed.

### Newer formats are read-only

If `architect.json` has a `schemaVersion` above `SCHEMA_VERSION`, the project opens with a warning, and saving
structured documents, project details and decisions is refused. Diagrams, sketches and notes are ordinary files
and can still be edited.

### Rules for adding data in later steps

- Prefer a new file: older versions never touch it.
- A new optional field in an existing file is safe from this release on.
- A change that older versions would misread (a new value in an existing choice, a changed type or meaning) must
  raise `SCHEMA_VERSION`. Preservation cannot protect it: an unknown choice is replaced by the default on save.

**Limit:** plugin versions before 0.32.1, and probably the standalone app, still drop unknown fields and ignore
`schemaVersion`. Anyone syncing a vault should update every device before later steps add fields to existing files.

### ADM material

The phase list and per-phase guide are in `domain/adm.ts`, and the cycle diagram in `ui/components/AdmCycle.svelte`.
The advice on risk work in each phase stays with the risk domain (`ADM_RISK_WORK`).

## Testing

`tests/domain/preserve.test.ts` covers the merge. `tests/storage/ProjectStore.test.ts` covers every structured
writer keeping unknown data, and every refused write on a newer format.

## Phases B, G and H

Picked up on 2026-12-05, once steps 1 to 4 and the ADM view had shipped. Three releases, in cycle order, each with its
own spec, build, checklist and pull request, and the next one starts only after the user has checked the last:

| Step | Work | ADM phase | Version |
| --- | --- | --- | --- |
| 5 | Business architecture as a fourth domain on building blocks | B | 0.41.0 |
| 6 | Governance module, tab one: compliance reviews (see `2026-12-05-compliance-reviews-design.md`) | G | 0.42.0 |
| 7 | Governance module, tab two: change requests (see `2026-12-05-change-requests-design.md`) | H | 0.43.0 |

Decisions (2026-12-05):

- **B is a fourth `business` domain on the existing building blocks**, not a separate module, so business gaps reuse the
  state, change text, gap analysis, work-package links and ADM row. It raises the project format version (step 5's
  spec says how, and why it is stamped only when used).
- **G and H share one new Governance module**, with one tab each: Compliance reviews and Change requests.
- Steps 6 and 7 are specified when they start, not now. Their outline: a review records a work package or block
  checked against the architecture, with an outcome, findings and any accepted departure (linked to a decision); a
  change request records a source, an assessment (a small adjustment, an incremental change or a new architecture),
  a status, and links to the work, requirements and decisions it affects.

