# ADM phase details

Status: drafted 2026-12-05 for a small change; the choices are listed under "Decisions".

## Goal

The ADM module draws the TOGAF cycle but it is only a picture. Let the user click a phase in it and read what the
phase is for, what is done in it (its key activities), what it produces, and where the project stands against it.

## Behaviour

- Every phase in the diagram is clickable: Preliminary, A to H, and Requirements Management at the centre. A phase
  can be chosen with the mouse, or with Tab and Enter or Space.
- The chosen phase is highlighted in the diagram and a **details panel** shows, in this order:
  - the phase's name and one-line summary;
  - **What it is for**, the existing purpose text;
  - **Key activities**, a short list of what is done in the phase;
  - **What it produces**, the existing outputs text;
  - **In this project**, the same line the phase's row shows below (counts, gaps, and so on), the open risks tagged with
    the phase, and the same **Open** button when the plugin has a module for it. B, G and H say they are not covered
    yet and have no button.
- Nothing is chosen when the module opens; the panel then says "Select a phase in the diagram to see what it is for and
  what is done in it." Choosing the chosen phase again, or the panel's **Close** button, clears it.
- On a wide pane the panel sits beside the diagram; on a narrow one it goes below it. The list of rows underneath stays
  as it is.
- The same diagram in the Risks module's Process tab is unchanged: it stays a picture.

## Content

Key activities are written for this app in plain words, from the usual TOGAF steps, four to seven for each phase. They
live beside the existing purpose and outputs in `ADM_GUIDE` (`src/domain/adm.ts`), so the Risks module's Process tab,
which lists the same guide, has them available too. Nothing is stored and nothing in a project changes.

## Out of scope

Editing the text; a phase's inputs, techniques or deliverable templates; marking an activity done; linking an activity
to a module; clicking a row to choose a phase.

## Testing

Domain: every phase has activities, and they are plain, non-empty text. Component: the diagram stays inert without a
handler; with one, each phase is a labelled button that reports its id and responds to Enter and Space, and the chosen
one is marked. Module: the empty prompt, each phase's panel content, the project line, risks and Open button for
covered phases, no button for B, G and H, toggling and Close. A manual checklist in `docs/testing/`.

## Delivery

One pull request, version 0.40.0 (a new feature).

## Decisions

Made without review, for the reviewer to question:

1. The details appear in a panel beside or below the diagram, not a dialog, so the diagram stays visible and the
   project's own numbers sit next to the guidance.
2. Requirements Management and Preliminary are clickable too, so every phase in the ADM module has details.
3. The rows underneath stay, as the at-a-glance summary of all ten phases.
