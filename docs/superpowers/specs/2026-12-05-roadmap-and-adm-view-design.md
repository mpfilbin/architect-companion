# Work packages, transitions, roadmap and the ADM view (ADM roadmap step 4)

Status: approved 2026-12-05, with the three choices under "Decisions".

## Goal

Turn the gaps from step 3 into planned work, and show where the project stands against the ADM. This is ADM phases E
and F (opportunities and solutions, migration planning), plus the optional view across all phases that the roadmap
spec promised. A solution architect uses it to say what gets built, in what order, and in which release. An enterprise
architect uses it to describe the transition architectures on the way to the target. Someone who only designs a new
system can ignore it: nothing existing changes.

## Approach

Three small concepts, in a new Roadmap module, and a separate ADM module that reads everything else.

- A **work package** is a piece of work that closes one or more gaps: "Move orders to their own database". It names
  the building blocks it changes, retires or creates, says how big and how risky it is, and where it stands.
- A **transition architecture** is a stage on the way from today to the target: "Q2 2027: orders split out". An
  ordered list. Each work package belongs to at most one. The baseline and the target are the two ends, which
  already exist, so they are not stored again.
- The **roadmap** is the view of both together: one column per transition, in order, holding its work packages, and
  an Unscheduled column for the rest.

Two releases, in this order, because the ADM view shows what the first one adds:

1. **Roadmap**, version 0.36.0.
2. **ADM view**, version 0.37.0.

## Data

One new file, `roadmap/roadmap.json`, so versions before this one never touch it (no `SCHEMA_VERSION` change). It
is read through a normalizer and written through `updateDoc`, like the other module files, so unknown data survives.

```
{ transitions: Transition[], workPackages: WorkPackage[] }
```

| Transition field | Notes |
| --- | --- |
| `id` | `TR-001`, numbered one past the highest |
| `name` | Required |
| `timing` | Free text, such as "Q2 2027" or "after the data migration" |
| `description` | What the architecture looks like at this stage |

The order of the list is the order of the stages.

| Work package field | Notes |
| --- | --- |
| `id` | `WP-001`, numbered one past the highest |
| `name` | Required |
| `description` | What is done, and why |
| `status` | `proposed` (default), `planned`, `in-progress`, `done`, `dropped` |
| `transitionId` | The stage it belongs to, or empty for Unscheduled |
| `blockIds` | Building blocks it closes the gap for |
| `dependsOn` | Other work packages that must finish first |
| `value`, `effort`, `risk` | `high`, `medium`, `low` or empty (not set). Entered, not calculated |
| `owner` | A person or team |
| `links` | The general links to decisions and requirements (`domain/links.ts`) |
| `notes` | Free text |

References are by id and may point at nothing: a deleted block, work package or transition is shown as missing and
raised under Needs attention, as stakeholder links are, instead of being edited out of other files. Deleting a
transition moves its work packages to Unscheduled.

## Screens

### Roadmap module (after Architecture)

Tabs **Roadmap** and **Work packages**.

- **Roadmap:** columns Baseline, then one per transition, then Target, with an Unscheduled column. Baseline and
  Target are labels carrying the style names from the Gap analysis tab, not editable containers. Each work package is
  a card with its name, status badge and the blocks it covers. Clicking a card opens the work package editor. Each
  transition header has Edit, move earlier, move later and Remove. **Add transition** and **Add work package** sit
  at the top. With no transitions, only Unscheduled shows, and the tab explains what a transition is.
- **Work packages:** a register listing every work package, filterable by status, with its transition, blocks and
  value, effort and risk, and a line saying how many gaps still have no work package.
- **Work package editor:** in the pane, like stakeholders. Name, Status, Transition (a choice), Description, the
  blocks it covers (toggles over blocks that are gaps, plus any it already holds), Depends on (toggles), Value, Effort,
  Risk, Owner, Links, Notes.
- **Transition dialog:** Name, Timing, Description.
- **Gap analysis tab (step 3):** gains a column "Work package", naming the work packages that cover each gap, so a gap
  with none is visible there.

### ADM module (after Overview)

A map of the project against the cycle. The existing cycle diagram, with a list under it, one row per phase, each
saying in a line what the project holds for it and opening the module that holds it. Nothing is stored.

| Phase | Shows | Opens |
| --- | --- | --- |
| Preliminary | principles | Principles |
| A · Vision | vision state, stakeholders | Vision |
| B · Business | not covered yet | none |
| C · Information | application and data blocks, and how many are gaps | Architecture |
| D · Technology | technology blocks, and how many are gaps | Architecture |
| E · Solutions | work packages, and gaps without one | Roadmap |
| F · Migration | transitions, and work packages done | Roadmap |
| G · Governance, H · Change | not covered yet | none |
| Requirements | requirements | Requirements |

Open risks tagged with a phase (the `admPhase` already on every risk) are counted on that phase's row and open the
Risks module. The Risks module keeps its own Process tab. "Not covered yet" rows say so in plain words and offer
nothing to click, since the plugin does not model those phases.

## The rest of the plugin

- **Needs attention** (all open the Roadmap module): "N gaps have no work package" (a block that is not Retained and
  is on no work package that is not Dropped), "N work packages are planned before one they depend on" (the
  dependency sits in a later transition, or in none while the package has one), "N work packages point at something
  that is gone" (a block, work package or transition).
- **Overview:** a Roadmap tile, "N work packages · N transitions", and the number done.
- **Report:** a "Roadmap" section after Architecture and before Quality: each transition in order with its timing,
  description and a table of its work packages (name, status, blocks, value, effort, risk), then Unscheduled. Left
  out when there are no work packages and no transitions.
- **Command:** "New work package" in the command palette.
- **Conventions:** every field has help text; saves keep unknown data; the editor uses the navigation guard.

## Out of scope

Dates and a calendar or Gantt view, cost in money, capacity and resourcing, a calculated priority or score,
dragging cards between columns (moving is done in the editor), business architecture (B), governance (G) and change
(H), and a Statement of Architecture Work. A work package covers building blocks only, as in step 3.

## Copying between projects

A copied work package takes a free id; links to blocks, work packages and transitions that were not copied with it
are dropped, as the roadmap already says. A transition is copied with its work packages or not at all.

## Testing

Domain tests for numbering, the normalizers (defaults, unknown values), gaps without a work package, ordering
problems, broken references, and the ADM rows' counts. Store tests for the writers: ids, trimming, deleting a
transition moving its packages, keeping unknown data, refusing on a newer format. Component tests for the roadmap
columns, the register, the editor and the ADM list. The report section and a manual checklist in `docs/testing/` for
each release.

## Delivery

Two pull requests: Roadmap (0.36.0), then the ADM view (0.37.0).

## Decisions

The three choices put to review were all taken as drafted (2026-12-05):

1. **Transitions are their own ordered list**, and a work package belongs to one, rather than a free "stage" label on
   each work package. This gives an enterprise architect a place to describe each transition architecture, and the
   columns an order, at the cost of one more thing to maintain. A solution architect can use a single transition or
   none.
2. **The ADM view is its own module**, after Overview, rather than a section of the Overview. It would not be
   structure (nothing is stored, and the other modules stay organised by the work), but the Overview has no tabs
   and is already full.
3. **Value, effort and risk on each work package**, as High, Medium or Low, entered by hand, so phase F's ordering
   by value, cost and risk has somewhere to live. There is no calculated score.
