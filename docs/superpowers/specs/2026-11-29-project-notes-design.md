# Project notes: design

Date: 2026-11-29. Status: approved design, awaiting spec review. Target version: 0.18.0 (feature).

## 1. Goal

An Architect Companion project can hold ordinary Obsidian Markdown notes (meeting notes, interviews, research, design reviews), refer to notes that live elsewhere in the vault, and include chosen notes in the exported architecture report, with their diagrams, sketches and images rendered in the PDF.

## 2. Scope

In scope:

- a `notes/` folder in the project, including subfolders, whose Markdown files are the project's notes;
- linking existing vault notes outside the project into it, without modifying them;
- a **Notes** module: list, search, read-only preview, open in Obsidian's editor, create from built-in templates, link, unlink, delete, and an "Include in report" toggle;
- a **Notes** section in the report: live embeds in the Markdown report; converted, escaped content in the PDF, with diagrams, diagram files, sketches and vault images rendered as pictures;
- the commands **New note** and **Link existing note**, and a **Notes** tile on the Overview.

Out of scope:

- linking notes to individual records (decisions, requirements, risks, characteristics);
- editing notes inside the workspace (Obsidian's editor does that);
- the user's own template folder, Templater, or note templates beyond the five built in;
- live links in the PDF (the PDF shows link text only);
- remote images or other network fetches for the report, beyond Kroki when it is enabled.

## 3. Storage

### 3.1 Project notes

- `notes/` joins `PROJECT_FOLDERS` (`src/storage/paths.ts`), so new projects get it. Existing projects get it on first create.
- Every `.md` file under `<project>/notes/`, at any depth, is a project note, except the index (§3.2) and files whose name starts with `.`.
- The standalone app has no notes concept. It is assumed to ignore unknown folders; this is not verified here.

### 3.2 The notes index

`<project>/notes/_index.md` holds two properties, each a list of wikilinks, and a fixed body:

```yaml
---
linked:
  - "[[Team meetings/2026-11-20 Platform sync]]"
report:
  - "[[Stakeholder interview — Finance]]"
  - "[[Team meetings/2026-11-20 Platform sync]]"
---
This file is managed by Architect Companion. It lists notes linked into this project and the notes included in its report.
```

- `linked`: notes outside the project folder that the project refers to.
- `report`: notes (project or linked) included in the report, in report order.
- Each entry is `[[<path>]]`, the note's full vault path without `.md`, so a note created later with the same name cannot take the link over. Entries are resolved with `metadataCache.getFirstLinkpathDest(linkpath, indexPath)`; an entry that does not resolve is **missing**.
- Obsidian rewrites property links when a note is renamed or moved, if its "Automatically update internal links" setting is on. When it is off, the entry becomes missing and the Notes module says so (§4.2). Nothing fails silently.
- The index is created on the first write. Writes go through `app.fileManager.processFrontMatter`, so YAML is never built by hand. Reads parse the file's frontmatter with `parseYaml`, as ADRs are read. An index whose frontmatter cannot be parsed is treated as empty lists, reported as a project problem (like other unreadable project files), and refused for writing until it is fixed, so it is never overwritten.
- The index lives in the project folder, so the existing change watcher (`ProjectStore.watch`) reloads the module when it changes, including when Obsidian rewrites a link.
- Notes outside the project are only ever read.

### 3.3 Domain code

`src/domain/notes.ts`, pure TypeScript with no Obsidian imports:

- the index shape, parsing `linked` and `report` from a frontmatter object, and the edits (add, remove, keep order, no duplicates);
- wikilink text to link path (`[[a|b]]` → `a`, `[[a#h]]` → `a`);
- note file names from typed titles: trim; remove `\ / : * ? " < > | # ^ [ ]`; collapse whitespace; reject empty ("Note name is required") and names starting with `.`; on a clash append ` 2`, ` 3`, …;
- the five templates (§4.4) as data;
- sorting (modified, newest first) and title search (case-insensitive substring).

`ProjectStore` gains the file operations: `listNotes`, `readNote`, `createNote`, `deleteNote`, `notesIndex`, `linkNote`, `unlinkNote`, `setInReport`, and the note count in the project summary.

## 4. The Notes module

### 4.1 Navigation and routing

- A **Notes** entry in `MODULES`, icon `notebook-pen`, after Sketches.
- The selected note's vault path is the route item, so the workspace view state restores it after a restart.

### 4.2 List

- Toolbar: **New note**, **Link existing note**, and a search box filtering by title.
- Two groups, each sorted by modified time, newest first:
  - **In this project**: project notes, each with its subfolder under `notes/` as a hint (none for the top level).
  - **Linked from the vault**: resolved `linked` entries with their vault folder as a hint, then missing entries with a **Missing** badge.
- An **In report** badge marks notes on the `report` list.
- Empty state: a short explanation with the two toolbar actions.

### 4.3 Preview

For the selected note:

- title, path, and an **Include in report** toggle (adds to or removes from `report`);
- **Open** (new tab), **Open to the right** (split), **Reveal in file explorer** (`src/ui/obsidian-actions.ts`);
- **Unlink** for a linked note (removes it from `linked` and `report`); **Delete** for a project note (confirms, then `app.fileManager.trashFile`, which follows Obsidian's trash setting, and removes it from `report`);
- the note rendered read-only with `MarkdownRenderer.render(app, markdown, el, notePath, component)`, owned by a `Component` that is unloaded when the preview changes or unmounts;
- re-rendering when that note is modified (a `vault.on("modify")` subscription for the note's path, because linked notes are outside the project watcher);
- clicks on internal links (`a.internal-link`) open the target with `app.workspace.openLinkText(href, notePath, newLeaf)`; external links behave as in reading view;
- a missing linked note shows "This note can no longer be found" with **Remove** (unlink).

### 4.4 New note

A dialog with **Name** and **Template**, each with field help (`note.name`, `note.template`).

| Template | Properties | Headings |
|---|---|---|
| Blank | none | `# <title>` |
| Meeting | `date`, `attendees: []` | Agenda, Notes, Decisions, Actions |
| Stakeholder interview | `date`, `stakeholder`, `role` | Context, Goals, Concerns, Quality expectations, Follow-ups |
| Research / spike | `date`, `question` | Question, Options considered, Findings, Recommendation |
| Design review | `date`, `reviewers: []`, `subject` | Scope, Findings, Risks raised, Decisions, Actions |

`date` is today (`YYYY-MM-DD`). The note is created at `notes/<name>.md`, selected in the module, and Create ignores repeat clicks while it is being written (as New diagram does). The **New note** command opens this dialog for the active project.

### 4.5 Link existing note

A `FuzzySuggestModal` over vault Markdown files, excluding the project folder (project notes and decisions are already part of the project) and notes already linked. Choosing one adds it to `linked` and selects it. The **Link existing note** command opens the picker for the active project.

### 4.6 Overview

A **Notes** count tile, counting project notes plus resolved linked notes, opening the Notes module.

## 5. The report

### 5.1 Notes section

After Diagrams, a **Notes** section lists each `report` entry in order under an `h3` with the note's title. A missing entry becomes a muted line, "Missing note: <name>", where the name is the last path segment of the entry's link (`[[Team/Old sync]]` gives "Missing note: Old sync"). When `report` is empty the section is omitted.

### 5.2 Markdown report

Each note is embedded as `![[<linktext>]]`, where `<linktext>` is generated relative to the report note's path. Obsidian renders the embed live, so the report shows the note's current text, its Mermaid, embeds and images.

### 5.3 PDF report

Each note's Markdown is converted by `src/domain/note-markdown.ts` (pure) into the report's block model and escaped like the rest of the report (C-14). No rendered DOM and no raw HTML reach the PDF. Frontmatter is stripped. The converter is line-based, not a full CommonMark parser; anything it does not recognise becomes paragraph text.

| In the note | In the PDF |
|---|---|
| Headings (any level) | A new `h4` block |
| Paragraphs | Paragraphs |
| Block quotes, callouts | Muted paragraphs (a callout's title kept as its first line) |
| Bullet and numbered lists | Lists; the `list` block gains `ordered` |
| Task list items | Lists, with ☐ or ☑ |
| Tables | Tables |
| Code blocks | Preformatted code |
| `**bold**`, `_italic_`, `~~strike~~`, `` `code` ``, `==highlight==` | Plain text, markers removed |
| `[[Note\|alias]]`, `[[Note]]`, `[text](url)` | Display text only |
| Raw HTML | Escaped text, never interpreted |
| `%% … %%` and `<!-- … -->` comments, trailing block IDs (`^abc123`) | Removed, as reading view hides them (code fences are left as written) |
| ` ```mermaid ` | Picture, rendered locally (`mermaidSvg`) |
| ` ``` ` + an app diagram type (`plantuml`, `c4plantuml`, `graphviz`, `dot`, `d2`, `structurizr`, `bpmn`, `ditaa`, `blockdiag`, `erd`) | Picture via Kroki when enabled; otherwise the code |
| `![[x.puml]]` etc. (any `DIAGRAM_EXTENSIONS` file except `.excalidraw`) | Picture by the same rules as Diagrams-module files |
| `![[x.tldr]]` | PNG picture from a hidden tldraw export (§5.4) |
| `![[x.excalidraw.md]]`, `![[x.excalidraw]]` | Picture via the Excalidraw adapter (C-16) when available; a `.excalidraw` file falls back to Kroki when enabled |
| `![[img.png]]`, `![](rel/img.jpg)` for png, jpg, jpeg, gif, webp, svg in the vault | Picture read from the vault (`vault.readBinary`) |
| Embedded notes (`![[Note]]`, `![[Note#Heading]]`), remote images, unknown embeds | Muted placeholder "Embedded: <name> (not included)" |

- Rendered pictures become `data:` URLs in the report's `<img>` elements. The print window's sandbox and its CSP (`img-src data:`) are unchanged (C-13). SVG used as an image cannot run script.
- A diagram that fails to render falls back to its source as code (as Diagrams-module diagrams do). An image, sketch or drawing that fails falls back to the placeholder. A new `picture` block (alt, data URL or null, placeholder text) carries images and sketches; diagrams keep using the `image` block with its source fallback.
- An image over 512 KB is a placeholder from the start: "Image too large for the PDF (over 512 KB): <name>".

### 5.4 Hidden tldraw export

To render `![[x.tldr]]`, the exporter mounts a tldraw editor with `mountSketch` into a detached, off-screen container attached to `document.body` (fixed position, outside the viewport, fixed size), applies the sketch's snapshot, exports it light, and unmounts in a `finally` block. A 10-second timeout, an invalid sketch or an empty canvas yields the placeholder. No React root or tldraw CSS may outlive the export (as `unmountAllSketches` guarantees today). Exports run one at a time.

There are two exports sharing that mount, queue and teardown: `renderSketchPng` (a light, opaque PNG, `exportPng(false, { darkMode: false, scale: 1, pixelRatio: SKETCH_PNG_PIXEL_RATIO })`, twice the drawing's size) for the PDF, and `renderSketchSvg` (`exportSvg({ darkMode: false })`) for the Markdown note. The PDF is rasterized because tldraw draws text as HTML in a `<foreignObject>` sized to fit it exactly: Chromium's print pipeline (`printToPDF`) lays that text out slightly wider, so a one-line label wraps and its last word is clipped. A PNG made by Obsidian's normal rendering can't reflow. Chromium lays an `<img>` out at its pixel size, so the PDF gives the picture `width`/`height` attributes of half the PNG's pixel size (read from its IHDR chunk, `pngPicture`): it prints at the drawing's size, crisp at 2x, and still shrinks to the page width. Excalidraw drawings stay SVG (their text is SVG `<text>`).

### 5.5 Size budget

The PDF loads as one data URL capped at `PDF_MAX_URL_CHARS` (2,000,000). When the HTML exceeds it, the export rebuilds in stages and stops at the first that fits:

1. note images, sketches and drawings, and the Sketches section's pictures (§5.6), become placeholders;
2. note diagrams fall back to their source;
3. Diagrams-module images fall back to their source (today's behaviour);
4. otherwise the export fails with the existing `PDF_TOO_LARGE` message.

### 5.6 Sketches section

Every sketch `ProjectStore.listSketches()` returns (tldraw `.tldr` files and Excalidraw drawings in `sketches/`) appears in a **Sketches** section after Diagrams and before Notes, one `h3` per sketch with its title, in `listSketches()` order. With no sketches the section is omitted. A sketch that can't be rendered shows "Sketch could not be rendered: <title>".

- **PDF:** a tldraw sketch is parsed (`parseSketch`) and rendered to PNG with the hidden tldraw export (§5.4); an Excalidraw drawing is exported with the adapter's `exportSvg` when the Excalidraw plugin can export. Each result becomes a `data:` URL picture (`image/png` for tldraw, `image/svg+xml` for Excalidraw). These pictures are dropped in the first size-budget stage (§5.5).
- **Markdown note:** Obsidian can't render a `.tldr` embed, so a tldraw sketch is rendered to SVG with the hidden export, written to `report-assets/<fileName>.svg` (the whole file name, as for diagram assets) and embedded as `![[<root>/report-assets/<fileName>.svg]]`. An Excalidraw drawing is embedded by its vault path; the Excalidraw plugin renders it in the note.
- `src/ui/report/export-report.ts` passes `renderSketchPng` to the PDF export (`tldrawPng`) and `renderSketchSvg` to the Markdown export (`tldrawSvg`); without one, tldraw sketches get the placeholder.

## 6. Security

Update `docs/security/threat-model.md`:

- **Preview rendering:** note content (including linked notes from anywhere in the vault) is rendered with Obsidian's own `MarkdownRenderer`, the same path as reading view; the plugin never assigns note content to `innerHTML` or `{@html}` (relates to E-1).
- **Report conversion:** note Markdown reaches the PDF only through the escaped block model (extends C-14); raw HTML is escaped text.
- **Vault reads into the PDF:** images are read from the vault only (no remote fetches), capped at 512 KB each, and embedded as `data:` URLs under the existing CSP.
- **Hidden tldraw mount:** the same bundled, network-free tldraw (C-15), mounted off-screen for export and always torn down.
- **Excalidraw adapter:** a new caller (report export) of the existing adapter's `exportSvg` (C-16); no new plugin API surface.
- **External notes are read-only:** the plugin writes only inside the project folder.

## 7. Testing

- `notes.ts`: index parsing and edits, wikilink parsing, file naming and clashes, templates, sorting and search.
- `note-markdown.ts`: every row of §5.3, including hostile input (raw HTML, `<script>`, unterminated fences, nested lists, very long lines), all escaped in the HTML output.
- `ProjectStore`: listing with subfolders and the index excluded, create from template, delete, link and unlink, report toggle, missing entries, the summary count.
- UI: the module's groups, search, badges, Missing state; preview actions and report toggle; New note dialog with field help and repeat-click guard; link picker exclusions; Overview tile; commands.
- Report: Markdown embeds and Missing lines; PDF blocks for each embed kind with rendering services faked; the size budget's stages; the 512 KB cap.
- Hidden tldraw export (SVG and PNG): mount, export, teardown, timeout, one shared queue; nothing left mounted.
- `docs/testing/notes-manual-checks.md`: link rewriting after a rename, preview fidelity (links, callouts, Mermaid, embeds), and a PDF with every embed kind.

## 8. Documentation

README: the Notes feature, `notes/` in the folder layout, the two commands, and the report's Notes section. Field help entries for the new dialog fields.

## 9. Delivery

One branch, `feat/project-notes`, in three stages, each leaving the app working and reviewable:

1. **Notes module:** §3 and §4 (storage, index, list, preview, New, Link, toggle, Overview, commands).
2. **Notes in the report:** §5.1, §5.2 and §5.3's text conversion, with every picture as a placeholder.
3. **Pictures in the PDF:** §5.3's rendered rows, §5.4 and §5.5.

Then the version bump to 0.18.0 as its own commit.
