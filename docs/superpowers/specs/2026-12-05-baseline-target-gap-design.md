# Baseline, target and gap analysis (ADM roadmap step 3)

Status: draft, for review.

## Goal

Show where an architecture is today, where it should be, and what has to change, so the gaps can drive the work
packages of step 4. This is ADM phases C and D (information systems and technology architectures). A solution
architect uses it to plan a migration or an extension. An enterprise architect uses it to see the same thing grouped
by domain. Someone who only designs a new system should notice almost nothing.

## Approach

Keep one list of building blocks and give each a **state**. Baseline and target are two views of that list, and the
gap analysis is the part that differs between them. There is no second copy of the architecture to keep in step.

| State | In the baseline | In the target | A gap |
| --- | --- | --- | --- |
| Retained (default) | yes | yes | no |
| Changed | yes | yes | yes: it is modified |
| Retired | yes | no | yes: it is eliminated |
| New | no | yes | yes: it is to be built or bought |

This is TOGAF's gap analysis matrix: what is carried over, what is eliminated, and what is new. Every existing block
reads as Retained, so a project looks the same until someone classifies its blocks.

## Data

No new file. Each building block in `architecture/system.json` gains optional fields, which the groundwork release
already makes safe: `SCHEMA_VERSION` stays 1, and the defaults are what an older file means. `normalizeBlock` replaces
an unknown `state` or `domain` with the default.

| Field | Notes |
| --- | --- |
| `state` | `retained` (default), `changed`, `retired`, `new` |
| `domain` | `application`, `data`, `technology`, or empty (default): the part of the architecture the block belongs to |
| `change` | What happens to the block and why, in a sentence or two. Expected for every state but Retained |

The architecture document gains one optional field, `baselineStyleId`: the style the system has today. The existing
`primaryStyleId` stays the chosen style, which is the target.

## Screens

The Architecture module keeps its tabs and gains **Gap analysis**, giving Styles, Building blocks, Gap analysis and
Compare.

- **Building blocks:** each row shows its state and domain as badges. A filter offers All, Baseline and Target. The
  block dialog gains **State**, **Domain** and, unless the state is Retained, **What changes**. Editing stays in the
  dialog.
- **Gap analysis:** a header reading "Style today → target style", with a choice for the style today. Below it, a
  count of blocks in each state and one table of every block that is not Retained, grouped by domain. The columns are
  Block, Baseline, Target, Change (a badge) and What changes. A row opens the block's dialog. When every block is
  Retained, the tab explains how to mark the others.

## The rest of the plugin

- **Needs attention:** "N blocks change without saying how" (Changed, Retired or New with an empty `change`), and
  "N target blocks depend on a retired block". Both open the Gap analysis tab.
- **Overview:** the Architecture tile adds the number of gaps to its detail when there are any.
- **Report:** under Architecture, after the building blocks, a "Gap analysis" section, only when some block is not
  Retained. It has the style today and the target, the count in each state, and the table above.
- **Conventions:** every field has help text, and block saves keep unknown data.

## Out of scope

Separate baseline and target diagrams, or generating them; application and data catalogs and matrices; business
architecture (phase B); effort, cost and sequencing, which belong to the work packages of step 4; gaps that are not a
building block, such as skills or process; an in-pane block editor.

## Copying between projects

Blocks stay self-contained, and their state travels with them. Dependencies on blocks that were not copied are
dropped, as the roadmap already says.

## Testing

Domain tests for which blocks belong to the baseline and the target, the counts, the grouping by domain, normalizer
defaults, unknown values and the two health rules. Store tests that `upsertBlock` keeps the new fields and unknown
data. Component tests for the block dialog, the filter and the Gap analysis tab. The report section. A manual
checklist in `docs/testing/`.

## Delivery

One pull request, version 0.35.0.

## Open for review

1. **One list with a state per block**, as above, rather than separate baseline and target models. Separate models
   would suit an enterprise architect who wants a target drawn from scratch, but every block would then exist twice
   and have to be matched by hand to find the gaps.
2. **A domain on each block.** It lets an enterprise architect group by data, application and technology, and costs
   one dropdown. Without it the Gap analysis table is a single list.
3. **The style today.** It costs one field and a choice on the Gap analysis tab, and it lets a migration read as
   "from this style to that one". Without it the module cannot say where a system started.
