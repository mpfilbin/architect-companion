# Business architecture (ADM roadmap step 5)

Status: drafted 2026-12-05. The model was chosen by the user (a fourth domain on building blocks); the details below are
mine, for review.

## Goal

Cover ADM phase B. An enterprise architect describes the business as it is and as it should be, capabilities, processes,
organization and roles, and sees the gaps between them, the same way phases C and D already work. A solution
architect who only designs a system should notice almost nothing.

## Approach

Business items are **building blocks with the domain Business**. Everything that exists for application, data and
technology blocks applies unchanged:

- a **state** (Retained, Changed, Retired, New) places the block in the baseline and the target, and makes it a gap
  when it is not Retained;
- **What changes** says how and why;
- it appears in the Gap analysis tab, the Baseline and Target filters, work packages (which can cover its gaps), the
  health rules, the report and the Overview;
- **Depends on** links it to other blocks, so a process can depend on a capability, or an application on a process.

## Changes to what exists

- **Domains.** `BlockDomain` gains `business`. The domains read Business, Application, Data, Technology (TOGAF's order B,
  C, D); the Gap analysis tab and the report group in that order, then blocks with no domain.
- **Kinds.** A Business block's kind is chosen from five business kinds: *Business capability*, *Business process*,
  *Business service*, *Organization unit*, *Role*. The other domains keep the style's kinds and the common kinds.
- **Block dialog.** The Domain choice moves above Kind, and Kind follows it:
  - choosing Business lists the business kinds, and if the kind was one of the others it becomes *Business capability*;
  - choosing another domain from Business goes back to the style's first kind;
  - **Technology** is not asked for a Business block (the value, if any, is kept untouched).
- **ADM view.** Row B stops saying "Not covered yet": it reads "N business blocks · N gaps", with **Open** going to
  Architecture, Building blocks. The details panel and the rows follow. The note about blocks with no domain now says
  they are "in none of B, C or D". B's cycle-diagram node and guidance are unchanged.
- **Field help** for Domain and Kind mention business; Technology says it does not apply to business blocks.

## Format version

A new value in an existing field is something older versions would misread: on save they replace an unknown
domain with "none" (`domain/preserve.ts` cannot protect a changed choice). So the project format version rises:

- `SCHEMA_VERSION` (the newest format this version reads and writes) becomes **2**. A project with a higher number
  still opens read-only, as before.
- **A project is stamped 2 only when it uses a Business block**, in the same operation that saves the block and
  before it is written, so a failed stamp stops the save. New projects and every other project stay at 1, so
  older versions keep editing them. Nothing is stamped back down.
- Older plugin versions (0.32.1 and later) open a project stamped 2 read-only, with the existing "newer format"
  warning. Versions before 0.32.1 ignore the number; update every device before using Business blocks.

## Out of scope

Capability maps, value streams and organization charts as pictures (draw them in Diagrams or Sketches); business
catalogs and matrices; a hierarchy of capabilities (use Depends on); editable business kinds; linking stakeholders or
requirements to business blocks; changing existing blocks' domains for the user.

## Testing

Domain: the domain list and its order, the business kinds, grouping, the ADM row and its line. The normalizer accepts
`business` and still drops unknown domains. Store: a Business block stamps the project 2 before it is written, a failed
stamp writes nothing, other saves leave the version alone, a version already above 2 stays read-only, new projects are
1. Dialog: Domain above Kind, Kind following Domain in both directions, Technology hidden for business. Gap tab and
report: business first. ADM module: row B, its Open button and the details panel. A manual checklist in
`docs/testing/`.

## Delivery

One pull request, version 0.41.0 (a new feature).

## Decisions

1. **A fourth domain on building blocks**, not a separate Business module (chosen by the user, 2026-12-05).
2. **The format version is stamped lazily**, when a Business block is first saved, so projects that never use phase B
   stay editable in older versions.
3. **Domain above Kind in the dialog**, since the domain decides which kinds are offered.
