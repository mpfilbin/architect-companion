# Architect Companion

Architect Companion is an Obsidian plugin for software architects. It gives each architecture project a workspace in your vault for the work that is hard to keep straight in scattered documents: choosing an architecture, weighing competing qualities against each other, recording why you decided what you did, and keeping track of what could go wrong.

Everything is stored as ordinary Markdown and JSON files in your vault. You can search it, link to it, version it and keep working with it outside the plugin.

- **See where you are in the ADM.** One view lists each TOGAF phase with what the project holds for it, and opens the module where you do that work.
- **Capture the vision and the stakeholders.** Record why the work exists and what it covers, then list who has a stake in it and how much influence and interest each has.
- **Plan a change.** Mark each building block as retained, changed, retired or new, say how it changes, and see the gaps between the architecture today and the target, grouped by application, data and technology.
- **Plan the way there.** Group the work that closes the gaps into work packages, place them in transitions (the stages between today and the target), and see them on a roadmap.
- **Set guiding principles.** Write down the rules that should guide a project, why each holds and what it asks of you, and link the decisions that apply them.
- **Make trade-off decisions.** Pick the quality characteristics that drive your system, such as scalability, availability or testability, and write a measurable scenario for each. The plugin lists the known tensions between the characteristics you chose, like scalability against simplicity, and asks how you will lean and what you are giving up. You can compare architecture styles against your driving characteristics, then turn a trade-off into a recorded decision in one step.
- **Identify key risks.** Keep a TOGAF-style risk register. Rate each risk before and after mitigation by effect and frequency, see both on heat maps, and filter the register from them. A guided process helps you write risks that are specific and owned.
- **Manage architecture decisions.** Record decisions as ADRs (Context, Decision, Consequences, Alternatives), with automatic numbering, statuses, and superseding. They are ordinary Markdown notes, and each one shows the requirements, characteristics and risks that refer to it.
- **Capture and qualify requirements.** Elicit requirements with question prompts, and check them for vague wording, missing sources and missing measures. Link each one to the characteristic it serves and the decisions that satisfy it.
- **See what needs attention.** The overview flags unacceptable risks, driving characteristics with no measure or decision, broken decision links, vague requirements and stale proposals.
- **Show your thinking.** Draw diagrams (Mermaid, PlantUML, C4 and more) and freeform sketches, keep project notes, and export the whole project as an architecture report, as a note or a PDF.

Desktop-only. The plugin's own code makes no network requests unless you turn on Kroki rendering. The Notes preview loads remote images or embeds that a note itself contains, as reading view does (see [Network use](#network-use)).

## Screenshots

The screenshots use a sample project, "Payment Platform".

![The project overview, with a Needs attention list, a tile for each module and recent decisions](docs/screenshots/overview.png)

**Overview**: what needs attention, a tile for every module and recent decisions.

![The Architecture module, showing the Microservices style with its diagram, integration pattern and fit profile](docs/screenshots/architecture.png)

**Architecture**: pick a primary style from the catalog and see its diagram, when to use it, what to watch for and its fit profile.

![The decision editor for an ADR, with title, status, date, context, decision and consequences](docs/screenshots/decision-editor.png)

**Decisions**: a structured editor for ADRs, which are stored as ordinary Markdown notes.

![The quality attributes list with three driving characteristics and the trade-offs between them](docs/screenshots/quality-attributes.png)

**Quality attributes**: mark driving characteristics and resolve the trade-offs between them.

![The requirement editor, with a statement, type, priority, status, a linked characteristic and linked decisions](docs/screenshots/requirement-editor.png)

**Requirements**: link each requirement to a quality characteristic and the decisions that satisfy it.

![The risk heat maps, showing initial and residual risk by effect and frequency](docs/screenshots/risks-heat-map.png)

**Risks**: initial and residual heat maps that filter the register.

![The risk editor, with guidance, description, owner, status and the initial assessment](docs/screenshots/risk-editor.png)

**Risk editor**: rate a risk before and after mitigation.

![The diagrams module, with PlantUML source on the left and the rendered diagram on the right](docs/screenshots/diagrams.png)

**Diagrams**: edit the source and see the rendered diagram next to it.

![A tldraw sketch of a producer, a queue and a consumer](docs/screenshots/sketches.png)

**Sketches**: freeform drawings with tldraw.

![The Notes module, previewing a design review note](docs/screenshots/notes.png)

**Notes**: project notes and linked vault notes, previewed as in reading view.

![The exported architecture report as a PDF in Obsidian](docs/screenshots/report-pdf.png)

**Report**: export the whole project as a note or a PDF.

## Features

A **project** is any vault folder containing an `architect.json` file, in the same format as the standalone Architect Companion app, so existing project folders can be copied into a vault and opened directly. Saving keeps fields in those files that the plugin does not recognise, and a project saved in a newer format than your version understands opens with a warning and refuses changes to its details, decisions, requirements, risks, quality attributes and architecture.

- **Workspace view**: one tab per project, with the module navigation on the left. It reopens on the same project and module after a restart.
- **Projects**: create a new project, turn an existing folder into one, or open any project found in the vault. Recent projects are remembered.
- **Overview**: project details, a "Needs attention" list (unacceptable risks, missing style, unmeasured driving characteristics, broken decision links, vague requirements, stale proposals), counts for every module and recent decisions.
- **ADM**: a map of the project against the TOGAF cycle. The cycle diagram, with a row under it for each phase saying what the project holds for it (principles, the vision and stakeholders, building blocks and gaps by domain, work packages, transitions, requirements) and a button that opens the module that holds it. Open risks are counted on the phase they are tagged with. Business architecture (B) reads the business blocks, implementation governance (G) reads the compliance reviews, and change management (H) reads the change requests, so every phase now has something behind it. Nothing is stored in this view. Click a phase in the diagram (Preliminary, A to H, or Requirements Management at the centre; or press Enter or Space on it) to read what it is for, its key activities and what it produces, next to what the project holds for it. Click it again, or press **Close**, to put it away.
- **Vision**: two tabs. *Vision and scope* holds the vision, and lists of drivers, goals, and what is in and out of scope, each added one entry at a time, and whether it is approved (by whom, and when). The tab reads as numbered lists, with an Edit button that opens the form. *Stakeholders* is a register with an influence and interest grid that filters it. Each stakeholder has a role, concerns and links to the requirements and quality characteristics that answer them. A high-influence stakeholder with no concerns, and a link to something that no longer exists, are listed under "Needs attention". The report has sections for the vision and for the stakeholders.
- **Principles**: a register of the project's guiding principles, each with a category (general, business, data, application or technology), a statement, rationale, implications, status, owner and the decisions that apply it. An accepted principle with no rationale or implications is listed under "Needs attention", and principles have their own section in the report. A linked decision lists them under "Referenced by".
- **Decisions (ADRs)**: list with status filter and search; a structured editor (title, status, date, supersedes, tags, Context, Decision, Consequences, Alternatives, Compliance, Notes); automatic numbering; superseding marks the older decision; "Open as note" and "Reveal in file explorer". ADRs are ordinary Markdown notes in `decisions/`. Editing them as notes is fine: extra sections and properties are kept when the form saves, and the form notices external edits.
- **Requirements**: a register (ID, statement, type, MoSCoW priority, status), an **Elicit** tab with question prompts that capture a draft, and a **Qualify** tab that flags vague wording, missing sources and missing measures. A requirement that passes the checks is marked qualified when saved.
- **Quality attributes**: an **Attributes** tab to add characteristics by typing to search a catalog of 48 (reliability, extensibility, portability, auditability and more), rank them by dragging (or Alt+Up and Alt+Down on a row's handle), set priority, mark up to three as driving, write a measurable quality scenario, and link decisions. A **Trade-offs** tab lists the known tensions between your characteristics, with your lean and a "Record as decision" shortcut. Each trade-off collapses to its "x vs y" heading, and the plugin remembers which ones you collapsed.
- **Roadmap**: two tabs. *Roadmap* shows the journey from the baseline to the target: a progress bar of the work packages done, then the baseline (its architecture style, how many building blocks it has today and how many change or retire), a column for each transition (a stage on the way to the target, such as "Q2 2027: orders split out") in order with its own progress and its work packages, then the target (its style, its blocks and how many are new), joined by arrows; a transition's top edge turns the accent colour once a work package is in progress or done and green when it is done. The unscheduled work packages are below. **How the architecture changes** then shows each building block that changes at every stage, grouped by domain: in place or not there until the transition whose work package changes, retires or adds it, then its target state. A change is outlined while planned and filled once its work packages are done (hover for which ones), and a gap with no scheduled work package says **Not scheduled** in the target column. Retained blocks are hidden until **Show retained blocks** is ticked. Transitions can be edited, moved earlier or later, and removed (their work packages become unscheduled). *Work packages* lists every work package with its status, transition, building blocks, value, effort and risk, filterable by status, and says how many gaps still have no work package. A work package has a status (proposed, planned, in progress, done or dropped), the building blocks it covers, the packages it depends on, links to decisions and requirements, an owner and notes. The Gap analysis tab names the work packages that cover each gap.
- **Governance**: two tabs. *Compliance reviews* (ADM phase G): each review names the work packages and building blocks that were checked, a status (planned, in progress or done), and, once done, an outcome: compliant, compliant with a departure, or non-compliant. It also holds the findings, who reviewed and when, what differs for a departure, and the decisions and requirements it links to. The Overview flags a done review that found a departure or non-compliance but links no decision, and the report has a *Compliance reviews* section after the roadmap. Reviews are kept in `governance/reviews.json`; older versions never read that file. *Change requests* (ADM phase H) records requests to change the architecture once it is in place: a status (raised, assessed, approved, rejected or implemented), an assessment in TOGAF's terms (simplification, incremental or re-architecting, which needs a new ADM cycle), who raised it and when, the description and impact, and the reviews, work packages, building blocks, decisions and requirements it relates to. The Overview flags an approved re-architecting request that has not been carried out, and the report has a *Change requests* section after the compliance reviews. Requests are kept in `governance/change-requests.json`, also unread by older versions.
- **Risks**: a TOGAF-style register with initial and residual effect and frequency, impact and classification, **heat maps** that filter the register, and a **Process** guide.
- **Architecture**: choose a primary style from the catalog, record it as a decision, map building blocks, and compare styles against your driving quality characteristics. Each building block has a state (retained, changed, retired or new), a domain (business, application, data or technology) and a note on what changes. A *business* block is a capability, process, service, organization unit or role (ADM phase B) and has its own kinds. The first time one is saved, the project's format number rises to 2, so versions of the plugin before 0.41.0 open the project read-only; a project that never uses a business block stays at 1. The *Building blocks* tab can show all blocks, those in the baseline (today) or those in the target, and a **What are building blocks?** button opens a short explanation of what a building block is and how baseline, target and each state relate. The *Gap analysis* tab sets the style you have today beside the target style and lists every block that is not retained, grouped by domain.
- **Diagrams**: New diagrams start from a syntax you pick, with one of its starter examples or a blank file. Mermaid renders locally; other types (PlantUML, C4, Graphviz, D2, …) render through Kroki only after you enable it in settings. A menu bar under the diagram's title has three menus: **Diagram** (**Export…**, **Copy image**, **Copy SVG** and **Delete diagram…**) **View** (the editor's place), and **Tools** (**Validate** and **Format**); Left and Right move between them. **View** puts the source editor **beside** the diagram (the default) or **below** it; the choice is remembered for every diagram. Drag the divider between the source and the diagram to give either more room (or focus it and use the arrow keys, Home and End; double-click puts it back in the middle). Each layout remembers its own size, and the diagram is scaled to fill whatever room it has, larger or smaller; a Kroki preview resets to fitted when you resize, and can still be zoomed and panned. Export SVG or PNG into `diagrams/exports/`. **Copy image** puts the diagram on the clipboard as a PNG on white, to paste into chat, mail or slides; **Copy SVG** copies its SVG markup as text. Both are also on a right-click on the drawn diagram. Mermaid PNGs have a white background by default; choose **PNG (transparent)** for none, saved as `.transparent.png`. The source editor and preview fill the window. Kroki previews zoom (buttons, double-click, ⌘/Ctrl-scroll) and drag to pan; Mermaid previews keep Obsidian's own zoom and pan. The source editor uses Obsidian's CodeMirror with syntax highlighting that follows your theme; Tab inserts two spaces, or indents the selected lines, and Shift-Tab unindents the current or selected lines. ⌘/Ctrl-F opens find and replace in the source. ⌘/Ctrl-/ comments the current or selected lines out, or back in, with the diagram type's own comment marker (`%%` for Mermaid, `'` for PlantUML, and so on). Brackets and double quotes close themselves as you type. As you type a word, a list offers the names the source already uses (participants, aliases, node ids) and the diagram type's keywords; Enter or a click takes one, Escape closes the list, and Ctrl-Space asks for it (not in comments or quoted text). The line the cursor is on is highlighted. Arrows in the gutter fold a block: from a bracket that opens at a line's end to the one that closes it, or else the more indented lines under a line. When a diagram does not render, its last good picture stays, faded, under the error, instead of the preview going blank. When the error says which line is wrong (Mermaid, PlantUML, C4, Graphviz, D2 and the *diag types do), that line is underlined in red with its number marked, and **Go to line N** beside the error puts the cursor there; **Validate** does the same. A Mermaid source is checked before it is drawn, so a broken one keeps the last drawing rather than Obsidian's error box. **Tools → Validate** checks the source and changes nothing. Mermaid is checked locally; other types are checked by your Kroki server, so with Kroki off they are not validated (BPMN and Excalidraw still get an XML or JSON check). **Tools → Format** lays the source out with consistent indentation (undo with ⌘/Ctrl-Z); it works offline and on source that is not valid yet; where the source is valid and Kroki (or Mermaid's local check) can say so, a layout that would break it is skipped and Format says so. A success message clears itself after a few seconds; warnings and errors stay until you edit the source. Format only changes whitespace (JSON is re-serialized), keeps text where it matters (notes, labels, block strings), and leaves ditaa, mind maps and other indentation-based diagrams as they are.
- **Sketches**: freeform drawings with tldraw, saved as `.tldr` files in the project folder; **Export…** (SVG or PNG into `sketches/exports/`) and **Delete sketch…** are at the top of tldraw's menu (the menu button at the top left of the canvas). Drawings made with the Obsidian Excalidraw plugin are no longer listed or exported here (support ended in 0.30.0); the files stay where they are and still open in that plugin.
- **Folders**: group diagrams, sketches and notes in folders. **New folder** (the folder button above either list) makes one, at the top level or inside another; right-click a folder and choose **New folder…** to make one inside it; a folder's **+** button creates a diagram or sketch in it; drag an item onto a folder to move it, or onto **Move to top level** to take it out. They are ordinary vault folders under `diagrams/` and `sketches/`, so folders made in Obsidian's file explorer appear too. A folder's **pencil** button renames it: everything in it comes along, and a diagram or sketch open inside it stays open. The lists look like a file explorer: one compact line per folder, diagram or sketch (a diagram's type shows beside its title), every other file shaded, a few pixels between entries, nested folders under a guide line, and each folder's **+** and pencil buttons appearing when you hover it or tab to it. Folders show a folder icon, diagrams a flow icon, sketches a pen icon and notes a document icon. Exports made earlier stay under the folder's old name. Exports mirror the folders, for example `diagrams/exports/Payments/`. Right-click a diagram, a sketch or a folder for a menu with **Rename…** and **Delete**. Renaming a diagram or sketch changes its file name (from the name you give), keeping its folder and type; deleting a folder deletes every diagram or sketch inside it, at any depth, after asking (the files go where your Obsidian "Deleted files" setting sends them).
- **Notes**: Markdown notes kept in the project's `notes/` folder (any depth), created from templates (Blank, Meeting, Stakeholder interview, Research / spike, Design review) in folders you make there (the Notes list works like the Diagrams and Sketches lists: new notes and folders, drag to move, right-click to **Rename…** or **Delete**; renaming or moving a note keeps it in the report), and existing vault notes linked into the project without changing them. Notes preview here and open in Obsidian's editor. Right-click a note and choose **Include in report** to add it to the report: a green check on its icon in the list says it is in (right-click again for **Remove from report**). Linked notes are tracked as wikilinks in `notes/_index.md`, so Obsidian keeps them current when notes are renamed or moved (with "Automatically update internal links" on).
- **Report**: export the architecture report as a note in the project folder, or as a PDF. Diagrams and sketches are chosen the same way: right-click one in its list and choose **Include in report** or **Remove from report**; a green check on its icon marks the ones that are in. A project that has never made a choice has everything in, as before; after the first choice, a new diagram or sketch is out until you include it. The included sketches appear in a Sketches section after Diagrams: the PDF renders each sketch as a PNG, so its text prints exactly as drawn; the Markdown note embeds each one as an SVG written to `report-assets/`. Notes included in the report appear in a Notes section: embedded live in the Markdown report; in the PDF, converted to text with their Mermaid and other diagram blocks, embedded diagram files, sketches and vault images (up to 512 KB) rendered as pictures.
- **Stencils**: in a sketch, the **Stencils** button (the shapes icon at the start of the editor's toolbar) opens a panel, floating over the left of the canvas, of reusable pieces from one library shared by every project. Import an Excalidraw library (`.excalidrawlib`) as a group, add SVG files, or select shapes in a sketch and save them as a stencil of your own. Click a stencil to place it in the middle of the view, or drag it where you want it. A placed stencil is copied into the sketch, so moving a project keeps its drawings complete; changing a stencil later does not change drawings that already use it. When you import an Excalidraw library you choose **Import as**: **Pictures (exact look)** keeps each icon's colors, redrawn cleanly without Excalidraw's hand-drawn wobble, and suits cloud icons and logos; **Editable shapes** turns the items into real tldraw shapes, so you can retype labels, move shapes and drag arrows that stay attached, and suits diagram sets such as decision flows. tldraw has only 13 colors, so editable shapes use the nearest one to each library color, and you can recolor them. The dialog suggests one based on what is in the library. **Both** keeps the picture and the editable version of every item together: the group then has a **Pictures | Editable** switch that decides what the panel shows and what a click or drag places, remembered with the group. Renaming or deleting a stencil changes both versions. A group made of saved selections or SVG files has no switch. Importing a library again replaces its group. The library lives in a vault folder (default `Stencils`), one file per group.
- **Layers**: tldraw has no layers of its own, so a sketch's layers are kept with the drawing, in the `.tldr` file. A new sketch has one, the **Base layer**. The **Layers** button (the stacked-layers icon beside Stencils) opens a panel over the left of the canvas that lists the layers as they draw, the top one first. Each row has an eye to show or hide the layer, an arrow that opens a list of the shapes on it, its name (click it to draw on that layer, double-click or use the pencil to rename it, Enter to accept and Escape to cancel; a blank name is refused), how many shapes it holds, **Move selection here**, up and down arrows, and a delete button. **Add layer** puts a new one above the one you are drawing on and starts renaming it. The list names each shape by its text, or an image by its picture, or else by its kind (Rectangle, Arrow, Sticky note and so on), top first; a group or frame is one entry. Click a shape there to select it: the canvas moves to it if it is out of view, without changing the zoom. Shapes you have selected are highlighted in the list. A hidden layer's shapes are listed but cannot be selected until it is shown. To move selected shapes without opening the panel, right-click them and choose **Move to layer**: it lists the layers top first, greys out the one they are already on, and marks hidden ones. It appears once the sketch has more than one layer, and leaves locked shapes where they are. Shapes you draw, paste or place go on the layer you are drawing on. A higher layer always draws above a lower one, and Bring to front and Send to back work within a shape's layer. A hidden layer's shapes are not drawn, cannot be selected, and are left out of exports and the report. Deleting a layer asks first and removes its shapes with it, in one undo step. The Base layer can be renamed, hidden and moved, but not deleted. Only top-level shapes carry a layer: what is inside a group or frame goes with it. Earlier plugin versions show every layer, but keep the layers when they save.
- **Exporting outside the vault**: the **Export** dialogs for diagrams, sketches and the report have a **Save to** choice. **Project folder** (the default) saves into the project's exports folder, as before. **Choose a location…** opens your computer's Save dialog and saves only there, leaving the vault untouched; cancelling the dialog keeps the export dialog open. A Markdown report saved this way is one self-contained file: every diagram and sketch is embedded in it as an image, the report's notes are included as text, and it has no Obsidian-only syntax, so it opens anywhere. It can be large when drawings are large. The choice appears only on desktop Obsidian builds that can open the system dialog.
- **Dialogs**: pressing Enter in a field of a dialog presses its main button (Save, Add, Create, Export, Import). Enter still starts a new line in a text area, still activates a focused button, and never confirms a delete or discard.
- **Required fields**: a field that must be filled in, such as a name, a statement or a title, has a red border while it is empty and loses it as soon as it has a value. Some fields are required only in certain cases: a building block's What changes unless it is retained, a vision's Approved by once it is approved, and a review's Outcome once it is done (and its Departure when the outcome is a departure). Save stays off until they are filled in. A field that must also be of a certain kind, such as a folder name, a note name, a stencil name or group, the Kroki server address or the stencil folder, is red until its value is acceptable. This applies in every editor and dialog, and to the layer name box in sketches. The Save button stays disabled until they are filled in.
- **Field help**: every form field and dialog field has a bold label and a (?) icon; hover it, or focus it with Tab, to see what the field collects. The wording lives in `src/ui/field-help.ts`.
- Decisions show where they are referenced, and each reference opens the requirement, characteristic or risk.

Moving to another screen within the workspace while an editor has unsaved changes asks before discarding them. Closing the Obsidian tab or using Obsidian's back and forward navigation does not ask.

### Commands

| Command | What it does |
| --- | --- |
| Open workspace | Shows the Architect Companion tab (or opens one on the welcome screen). |
| Open project… | Picks a project in this vault and opens it. |
| New stakeholder | Opens a blank stakeholder editor in the active project. |
| New work package | Opens a blank work package editor in the active project. |
| New principle | Opens a blank principle editor in the active project. |
| New compliance review | Opens a blank compliance review editor in the active project. |
| New change request | Opens a blank change request editor in the active project. |
| New requirement | Opens a blank requirement editor in the active project. |
| New risk | Opens a blank risk editor in the active project. |
| New decision | Opens a blank decision editor in the active project. |
| Add quality characteristic | Opens the searchable catalog picker for the active project. |
| New diagram | Opens the new diagram dialog in the active project. |
| New sketch | Opens the new sketch dialog in the active project. |
| New note | Opens the new note dialog in the active project. |
| Link existing note | Picks a vault note to link into the active project. |
| Export architecture report | Exports the report for the active project as a note or a PDF. |

Right-clicking a folder in the file explorer offers **Open as Architect project** or **Make Architect project…**.

### Project folder layout

```
<Project>/
  architect.json
  architecture/system.json
  vision/vision.json
  stakeholders/stakeholders.json
  principles/principles.json
  decisions/0001-<slug>.md
  quality/characteristics.json
  requirements/requirements.json
  risks/risks.json
  roadmap/roadmap.json
  governance/reviews.json
  governance/change-requests.json
  diagrams/
  sketches/
  notes/
```

## Settings

| Setting | What it does |
| --- | --- |
| Recent projects → Clear | Forgets the recent projects list (does not touch any files). |
| Diagrams → Render non-Mermaid diagrams with Kroki | Off by default. Turning it on asks you to confirm the server host. |
| Diagrams → Kroki server | The Kroki URL (default `https://kroki.io`). Changing it while Kroki is on asks you to confirm the new host. Also has Reset and Test connection. |
| Sketches → tldraw license key | Your own tldraw license key, needed for sketches. Used by the sketch editor and by the PDF report's hidden sketch renderer, and applied the next time a sketch opens. It is stored as plain text in the plugin's `data.json` in your vault, so it is copied wherever your vault syncs. Without a valid key tldraw hides the sketch canvas a few seconds after it opens. |
| Sketches → Stencil folder | Where the stencil library lives, relative to your vault root (default `Stencils`). One `.stencils.json` file per group. Changing it moves nothing: stencils in the previous folder stay there and stop appearing in the panel. |

![The plugin's settings in Obsidian: recent projects, the Kroki diagram settings and the tldraw license key](docs/screenshots/settings.png)

## Network use

Kroki is off by default. When you enable it (and confirm the server's address), diagram source is sent to the configured Kroki server when you render a diagram, export a diagram, or export the report. The diagram preview renders as you type, so source you are still writing is sent too. The confirmation is remembered on this device only: a vault whose settings arrive with Kroki already switched on keeps it off until you turn it on here. Mermaid diagrams never leave your machine. Apart from Kroki, the plugin's own code sends nothing out of the vault.

The Notes preview renders a note the way Obsidian's reading view does, so remote images, iframes or other embeds written in the note (for example `![](https://…)`) are loaded when you preview it. This applies to project notes and linked notes, and happens whenever the preview shows or refreshes a note. The PDF report never loads remote content: remote images in report notes become placeholders.

## Third-party code

The plugin bundles React and [tldraw](https://tldraw.dev) (used by Sketches). React is MIT-licensed; tldraw has its own licence, and the plugin includes no key. To use tldraw sketches in Obsidian you need [your own licence key](https://tldraw.dev/community/license) that covers it (a hobby, trial or commercial licence); paste it under **Settings → Architect Companion → Sketches**. Without one the canvas is hidden after a few seconds; the sketch files are not removed. A watermarked (such as hobby), trial or tracked key, or a missing or invalid one, makes tldraw send one request to `cdn.tldraw.com` when a sketch editor starts, with the tldraw version, the licence type and id, and Obsidian's internal page address (not your vault's name or any sketch content). Sketches saved by this version cannot be opened by version 0.28.0 or earlier. Apart from that licence request, tldraw sketches make no network requests: tldraw's fonts, icons and translations are bundled into `main.js`, embeds are turned off, and images, videos and bookmark previews are shown only when they are stored inside the sketch file (a remote image in a `.tldr` file is not loaded). Remote links, images and embeds in a `.tldr` file made elsewhere are removed from it the next time you edit it in the plugin.

## Installation (from source)

```bash
npm install
./scripts/install.sh ~/path/to/vault        # macOS / Linux
.\scripts\install.ps1 C:\path\to\vault      # Windows
```

Then in Obsidian: **Settings → Community plugins**, reload, and enable **Architect Companion**. Remove it again with `scripts/uninstall.sh` / `scripts/uninstall.ps1`.

## Development

Uses the Node version in `.nvmrc` (24).

| Command | What it does |
| --- | --- |
| `npm run dev` | Rebuilds `main.js` on change, and `styles.css` when a file in `src/styles/` changes |
| `npm run build` | Type-checks, compiles `styles.css` from the SCSS in `src/styles/`, builds a minified production `main.js`, then runs the bundle guard (`scripts/check-bundle.mjs`) |
| `npm run typecheck` | Type-checks only |
| `npm test` | Runs the Vitest suite |
| `npm run test:coverage` | Runs tests with a coverage report |
| `npm run test:e2e` | Runs the end-to-end tests: the built plugin in a second, isolated Obsidian, driven through its UI. Local only; see `docs/testing/e2e.md` |
| `npm run release -- <major\|minor\|patch>` | Bumps the version everywhere and commits |

Stack: TypeScript, Svelte 5, React 19 and tldraw (Sketches only), Sass, esbuild, Vitest (jsdom).

Styles are SCSS under `src/styles/`: `styles.scss` loads small partials grouped as `base`, `layout`, `components` and `modules`, and `abstracts` holds the shared variables and mixins. Every file starts with a comment that says what it styles. `styles.css` is compiled from them (it is not committed), so edit the partials, never `styles.css`. See `AGENTS.md` for contribution, versioning and release rules.

## License

MIT. See `LICENSE.md`.
