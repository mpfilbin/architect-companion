# Opaque Mermaid PNG export: design

## Intent

Exported Mermaid PNGs are transparent only. Shown on a dark background, their near-black lines wash out. Export needs an opaque version, and it should be the default.

## Goals, non-goals, anti-goals

- **Goal:** a Mermaid diagram can be exported as an opaque (white) PNG or a transparent PNG.
- **Goal:** the opaque PNG is the default: it takes the plain `Name.png` file name and is preselected when the Export dialog opens.
- **Non-goals:** SVG export, other diagram types (Kroki), sketches, the PDF and note reports, a choice of background color, a saved preference.
- **Anti-goal:** exports moving anywhere other than `diagrams/exports/`.

## Constraints

- Obsidian's Mermaid colors come from theme variables that fall back to dark-on-light outside the app (read from the 1.16.0 bundle), so a white fill suits the export whatever theme is active.
- Both PNG versions of a diagram must be able to exist side by side.

## Approaches

- **A. Match sketches (picked):** separate opaque and transparent PNG entries in the format list, saved as `Name.png` and `Name.transparent.png`. Both can be kept. An existing `Name.png` becomes opaque the next time it is exported over.
- **B. Add an opaque entry:** `Name.png` stays transparent, opaque saves as `Name.opaque.png`. Nothing existing changes, but plain PNG would mean something different for diagrams and sketches.
- **C. Background toggle:** one `Name.png` for either setting. Fewer files, but only one version can be kept.

## Design

The Export dialog for a Mermaid diagram, in this order:

| Choice | Background | File in `diagrams/exports/` |
|---|---|---|
| PNG (image), preselected | white | `Name.png` |
| PNG (transparent) | none | `Name.transparent.png` |
| SVG (vector) | none, as today | `Name.svg` |

- Other diagram types keep today's dialog: SVG (preselected) and PNG, with the background Kroki gives them.
- The existing "Replace the existing export?" confirmation applies to whichever file name the choice produces.
- The format help text says which PNG has a white background.
- White means `#ffffff`, painted under the diagram when the PNG is drawn. Colors set in the diagram source are left alone.

## Verification

- Automated tests: each choice's file name and background, the preselected entry, and the unchanged dialog for other types.
- Manual, in Obsidian: export both PNGs and view them on a dark background.

## Release

New feature, so a minor bump: 0.21.0 to 0.22.0.

## Left to the builder

Internal format identifiers, how the background is passed to the rasterizer, and any README wording.
