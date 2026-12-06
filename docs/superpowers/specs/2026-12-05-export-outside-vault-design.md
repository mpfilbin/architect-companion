# Export outside the vault

Status: approved 2026-12-05, with the two choices under "Decisions". The rest is my own call, set out below so it can be
reviewed.

## Goal

Diagrams, sketches and the architecture report can only be exported into the project's folder in the vault today. Let
the user save any of them anywhere on their computer instead, to hand to someone who does not have the vault.

## Approach

Each export dialog gains a **Save to** choice with two entries:

- **Project folder** (the default): exactly what happens today.
- **Choose a location…**: the system Save dialog opens when the user presses **Export**; the file is written to the
  path they pick there, and **nothing is written into the vault**.

The plugin never takes a typed path and has no new setting. It writes one file, to the one path the operating system's
Save dialog returned, in response to the click. The dialog also asks about overwriting, so the plugin's own "Replace
the existing export?" step is skipped for this choice.

The choice is offered only where it can work: desktop Obsidian with Electron's dialog and Node's `fs` reachable, the
same way the PDF window is reached (`window.require`, resolved lazily, `null` when absent). Otherwise the dialog looks
exactly as it does now.

## What each export does

| Export | Formats | File name offered | Outside the vault |
| --- | --- | --- | --- |
| Diagram | the formats it has today (SVG, PNG, Mermaid's transparent PNG and so on) | the same as the vault export, such as `Context.svg` | the same bytes as the vault export |
| Sketch | SVG, PNG, PNG (transparent) | `board.svg`, `board.png`, `board.transparent.png` | the same bytes. Hidden layers are left out, as in every export |
| Report, PDF | PDF | `Architecture report.pdf` | the same PDF, written to the chosen path |
| Report, Markdown | Markdown | `Architecture report.md` | **one self-contained file**, described next |

An export that fails, or produces nothing (an empty sketch), reports it as today and writes nothing. Cancelling the Save
dialog leaves the export dialog open and writes nothing.

## The portable Markdown report

The report note uses Obsidian's `![[…]]` embeds, which show as plain text elsewhere. The portable file is built from
the same report, with these differences:

- Every diagram and sketch is a standard `![title](data:image/svg+xml;base64,…)` image, so the one file carries its
  pictures. Mermaid diagrams are rendered to SVG as in the PDF; Kroki diagrams only when Kroki is enabled, as today; a
  diagram that cannot be rendered stays as its fenced source.
- The report's notes are included as content, converted as in the PDF, rather than as a `![[note]]` link to a vault
  note, which would mean nothing outside Obsidian.
- There is no front matter, which only Obsidian uses.
- The rest of the report is unchanged. No files are written to `report-assets/` or anywhere else in the vault, and the
  note is not opened in a tab.

There is no size limit: a report with large drawings makes a large file.

## The rest of the plugin

- **Field help:** the new field has help text (`export.destination`).
- **Threat model:** this is a new capability (a Node/Electron API outside `pdf.ts`), so it gets a control, **C-19 Save
  outside the vault**, in `docs/security/threat-model.md`; the "Electron only in `src/services/pdf.ts`" rule in
  `AGENTS.md` becomes "only in `pdf.ts` and `save-outside.ts`". The PoC registry is re-run and a row added to section 11.
- **Notifications:** a successful save says "Saved to <path>".

## Out of scope

A default or remembered export folder; saving to the vault and outside it in one step; revealing or opening the saved
file (that would add a shell call); exporting stencils, notes or other modules; several files, a folder or a zip
(including the report with an assets folder); mobile (the plugin is desktop only).

## Testing

Service tests with a fake Electron dialog and fake `fs`: the options passed to the dialog, a saved file's bytes for text
and binary data, a cancel, a write failure, and nothing found to resolve. Dialog tests: **Save to** only when saving
outside is available, and what each dialog hands back. Flow tests for the three exports: outside means no vault write,
no replace prompt, no tab opened, and a cancel keeps the dialog open. Portable report tests: no `![[`, images as data
URIs, Mermaid and sketches inlined, notes as content. A manual checklist in `docs/testing/`.

## Delivery

One pull request, version 0.39.0 (a new feature).

## Decisions

The two choices put to review (2026-12-05):

1. **Where:** a **Save to** choice in each export dialog, asked each time, using the system Save dialog. Not a setting
   with a typed folder.
2. **Markdown:** one self-contained file with the pictures inlined, not a folder with an assets directory.
