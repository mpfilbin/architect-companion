# Principles, vision and stakeholders (ADM roadmap step 2)

Status: approved 2026-12-05.

## Goal

Record the principles that guide a project (ADM Preliminary phase), and its vision, scope and stakeholders
(Phase A). Everything belongs to one project. A solution architect who uses none of it should notice little more
than two entries in the navigation.

## Delivery

| Part | Contents | Version |
| --- | --- | --- |
| 2a | Principles, and the general link between items | 0.33.0 |
| 2b | Vision and scope, and stakeholders | 0.34.0 |

Each part is its own pull request.

## Navigation

Two new modules after Overview: **Vision** (tabs **Vision and scope** and **Stakeholders**) and **Principles**.
That makes eleven; grouping the navigation stays deferred.

## Data

All in new files, which older versions never touch, so `SCHEMA_VERSION` stays at 1. A file is created on its first
save. All three are written through `updateDoc` and keep unknown data.

### `principles/principles.json`

| Field | Notes |
| --- | --- |
| `id` | `PRN-001`, one past the highest |
| `name` | Required |
| `category` | General (default), Business, Data, Application, Technology |
| `statement` | Required. The rule, in a sentence or two |
| `rationale` | Why it holds |
| `implications` | What following it costs or requires |
| `status` | Proposed (default), Accepted, Retired |
| `owner` | |
| `links` | Decisions that apply the principle |
| `notes` | |

### `stakeholders/stakeholders.json`

| Field | Notes |
| --- | --- |
| `id` | `STK-001` |
| `name` | Required. A person or a group |
| `role` | |
| `concerns` | What they care about |
| `influence`, `interest` | High, Medium (default), Low |
| `links` | Requirements and quality characteristics that answer their concerns |
| `notes` | |

The Stakeholders tab has a register and an influence and interest grid that filters it, as the risk heat maps do.

### `vision/vision.json`

One document: `vision` (text), `drivers`, `goals`, `inScope` and `outOfScope` (each a list of short entries, added one at a time and edited in place), `status` (Draft or Approved), `approvedBy`,
`approvedOn`.

## Links

New items hold `links: { kind, id }[]`, where `kind` is `decision`, `requirement` or `quality`. One resolver in
`traceability.ts` turns a link into a title and a destination, or reports it as broken; one field component edits
them. Existing `adrIds` and `linkedCharacteristics` stay as they are, so older versions keep reading them. A
`quality` link holds the item id, as `linkedCharacteristics` does. A decision lists the principles that link to it
under "Referenced by".

## The rest of the plugin

- **Overview:** a tile for each new module. "Needs attention" only speaks about items that exist: an accepted
  principle with no rationale or implications, a high-influence stakeholder with no concerns, and broken links.
- **Report:** Vision and scope, Stakeholders and Principles sections after "Needs attention", each only when it has
  content.
- **Commands:** New principle (2a), New stakeholder (2b).
- **Conventions:** every field has help text; editors use `ItemEditor` and the navigation guard.

## Out of scope

A starter catalog of principles, sharing between projects, an approval workflow beyond the status fields, and the
ADM view.

## Testing

Domain tests for ids, normalizers, link resolution, health and report sections; store tests for each writer,
including unknown data; component tests for each module; a manual checklist in `docs/testing/` for each part.
