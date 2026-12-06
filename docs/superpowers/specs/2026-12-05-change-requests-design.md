# Change requests (ADM roadmap step 7)

Status: drafted 2026-12-05. The assessment, the lifecycle and the links were chosen by the user; the details below are
mine, for review.

## Goal

Cover ADM phase H. Once the architecture is in place, an architect records requests to change it, what each one
affects, how big the change is, whether it was approved, and above all which ones are large enough to need a new ADM
cycle. A solution architect with no change process sees an empty tab.

## The module

The Governance module (0.42.0) gains its second tab, **Change requests**, beside **Compliance reviews**. The tab bar
now shows. The module opens on Compliance reviews as before, and the add button, the list and the editor follow the
tab. The route's tab is `reviews` or `changes`.

## A change request

A new file, `governance/change-requests.json` (`{ "items": [] }`), so older versions never touch it and nothing needs a
format bump. Each request makes sense on its own and tolerates ids that point at nothing, ready for copying between
projects.

| Field | Meaning |
| --- | --- |
| `id` | `CHG-001`, numbered one past the highest |
| `name` | The change asked for, such as "Add a second payment provider". Required |
| `status` | Raised, Assessed, Approved, Rejected, Implemented |
| `assessment` | Not assessed (default), Simplification, Incremental, Re-architecting |
| `source` | Who or what raised it, in the user's words, optional |
| `raisedOn` | When it was raised, a calendar date picked from a date picker, optional |
| `description` | What is asked for and why |
| `impact` | What it affects and the cost of doing it, or of not doing it |
| `reviewIds` | The compliance reviews whose findings prompted it |
| `workPackageIds` | The work packages it affects or will be delivered by |
| `blockIds` | The building blocks it affects |
| `links` | Decisions and requirements it touches or produces |
| `notes` | Anything else, including why it was rejected |

Unknown status or assessment values read as Raised and Not assessed. The assessment follows TOGAF phase H:
**Simplification** is a small change inside the current architecture; **Incremental** needs work (a work package) but
no new cycle; **Re-architecting** needs a new ADM cycle. A request that is Assessed or later but still Not assessed
is called out in the editor. Work packages, blocks and reviews are offered in full, and an id that no longer exists is
shown as missing, as for reviews.

## Elsewhere

- **ADM row H** reads "N change requests · N open", where open means Raised, Assessed or Approved (not yet rejected or
  implemented). It is covered, and Open goes to Governance, Change requests. The details panel follows. Every ADM phase
  is now covered, so no row says "Not covered yet".
- **Health.** One new issue: approved re-architecting requests that are not implemented yet ("N approved change
  requests need a new architecture cycle"), opening the Change requests tab. A link to a decision that no longer
  exists joins the existing dangling-links check.
- **Report.** A "Change requests" section after Compliance reviews, one block per request.
- **Overview.** The Governance tile counts reviews and change requests together, and the project summary gains a
  change-request count.
- **Command.** "New change request".
- **Field help** for every field.
- **Date field.** The date picker introduced for reviews becomes one shared component used by both editors.

## Out of scope

Starting a new ADM cycle from a request (the project holds one cycle); due dates or reminders; a findings-style list
of impacts; approval signatures; changing the status of work packages from a request; linking a request to a risk.

## Testing

Domain: the blank request and numbering, normalizer defaults and unknown values, open counts, the health rule. Store:
saving trims and renumbers, deleting, unknown fields, refusing a newer format, and a second file beside reviews.
UI: the tab bar and routing between tabs, the list, the editor (required name, pickers, links, date field, conflict
banner, delete confirmation), the ADM row and panel, the tile, and the report section. A manual checklist is in
`docs/testing/`.

## Delivery

One pull request, version 0.43.0 (a new feature). No format version change: the data is in a new file.

## Decisions

1. **TOGAF's three change types** for the assessment (chosen by the user, 2026-12-05).
2. **Raised, Assessed, Approved, Rejected, Implemented** as the lifecycle (chosen by the user).
3. **Links to reviews, work packages, blocks, decisions and requirements** (chosen by the user).
4. **A second file, and a second tab**, so reviews and requests stay independent.
