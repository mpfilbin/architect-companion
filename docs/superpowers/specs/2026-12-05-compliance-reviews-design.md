# Compliance reviews (ADM roadmap step 6)

Status: drafted 2026-12-05. The subject, outcome and wiring were chosen by the user; the details below are mine, for review.

## Goal

Cover ADM phase G. An architect records that the work being delivered was checked against the architecture, what was
found, and, where it departs from the agreement, that someone accepted the departure and wrote it down as a decision.
A solution architect with no governance process never sees it: the module is simply empty.

## The module

A new **Governance** module (icon: gavel), placed after Roadmap. It is built for two tabs, Compliance reviews now and
Change requests in the next release (phase H). While it has one tab, no tab bar is shown, so the module opens straight
on the reviews list. The list, the editor, the "Add" button and the "New compliance review" command follow the
Principles module.

## A compliance review

A new file, `governance/reviews.json` (`{ "items": [] }`), so older versions never touch it and nothing needs a format
bump. Each review makes sense on its own and tolerates ids that point at nothing, ready for copying between projects.

| Field | Meaning |
| --- | --- |
| `id` | `REV-001`, numbered one past the highest |
| `name` | What was reviewed, such as "Payments split, release 1". Required |
| `status` | Planned, In progress, Done |
| `outcome` | Not assessed (default), Compliant, Compliant with a departure, Non-compliant |
| `date` | When the review was held, a calendar date (`YYYY-MM-DD`) chosen from a date picker that opens when the field is entered, optional |
| `reviewer` | Who reviewed, optional |
| `workPackageIds` | The work packages reviewed |
| `blockIds` | The building blocks reviewed |
| `findings` | What was found |
| `departure` | For a departure: what differs and why it is accepted |
| `links` | Decisions and requirements it was judged against or that record a departure |
| `notes` | Anything else |

Unknown status or outcome values read as Planned and Not assessed. The outcome is only asked for once the status is
Done, and a review that is done but still Not assessed is called out in the editor. Work packages and blocks are
offered all of them (a review may look at delivered work or a retained block), and an id that no longer exists is shown
as missing, as the roadmap does.

Principles are not a link kind yet, so a review names them in its findings; making them linkable is its own change.

## Elsewhere

- **ADM row G** reads "N reviews · N non-compliant" (plurals handled), is covered, and Open goes to Governance. The
  details panel follows. Row H stays "Not covered yet".
- **Health.** One new issue: done reviews that found a departure or non-compliance with no decision linked ("N reviews
  with a departure or non-compliance have no decision recorded"), opening Governance. A link to a decision that no
  longer exists joins the existing dangling-links check.
- **Report.** A "Compliance reviews" section after the Roadmap, one block per review, with status, outcome, date,
  reviewer, the work packages and blocks, findings, departure and the linked decisions.
- **Overview.** A Governance tile counting reviews (module total 12), and the project summary gains a review count.
- **Command.** "New compliance review".
- **Field help** for every field.

## Out of scope

Change requests (next release); a findings list with severities; principles as a link kind; reminders or due dates;
flagging done work that was never reviewed; reviews of risks or requirements.

## Testing

Domain: the blank review and numbering, normalizer defaults and unknown values, the summary line, the health rule.
Store: saving trims and renumbers a taken id, deleting, keeping unknown fields, refusing a newer format. UI: the list,
the editor (required name, outcome only when done, pickers, links, conflict banner, delete confirmation), the module
route, the ADM row and panel, the tile, the report section. A manual checklist is in `docs/testing/`.

## Delivery

One pull request, version 0.42.0 (a new feature). No format version change: the data is in a new file.

## Decisions

1. **A review covers work packages and building blocks** (chosen by the user, 2026-12-05).
2. **A status plus four outcomes**, with an explicit "compliant with a departure" (chosen by the user).
3. **ADM row, health and report** (chosen by the user).
4. **One review file, one new module**; the second tab arrives with phase H.
