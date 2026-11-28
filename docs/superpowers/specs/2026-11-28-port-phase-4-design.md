# Architect Companion port — Phase 4 design: Diagrams and Report

Date: 2026-11-28
Status: Approved 2026-11-28 (open-question recommendations accepted; see the Decisions section at the end).
Builds on: Phases 1–3. This phase relies on Phase 2's routing, item-editor conflict handling and serialized store saves.
Version: minor bump (0.4.x → 0.5.0).

## 1. Context and whole-port decisions

Two decisions were already settled for the whole port in Phase 1 §2:

- **Diagrams:** Mermaid renders locally with Obsidian's renderer. Other types (PlantUML, C4-PlantUML, Graphviz, D2, Structurizr, BPMN, Excalidraw, ditaa, blockdiag, ERD) render through **Kroki**, but only after the user enables it and sets a URL in settings. Kroki is **off by default**.
- **Report:** generated as a Markdown note in the project folder, plus a direct "Save as PDF" that uses Electron `printToPDF`.

This is the first phase that adds **outbound network access** (Kroki) and **Electron APIs** (the PDF export). `AGENTS.md` lists both as security-sensitive. §8 covers them.

Source of truth for behavior:

- `renderer/views/diagrams-view.tsx`
- `renderer/components/source-editor.tsx` (a textarea)
- `main/services/kroki.ts`
- `renderer/lib/report.ts`
- `main/services/report-pdf.ts`
- the Kroki section of `renderer/settings/settings-view.tsx`
- `DIAGRAM_TYPES` and `DIAGRAM_STARTERS` in the catalog (already ported)

## 2. Scope

In scope:

- the Diagrams module (list, new from starter, source editor with autosave, live preview, delete, export);
- Kroki settings;
- the report builder and the "Export report" action on Overview (Markdown note and PDF);
- commands "New diagram" and "Export architecture report".

Out of scope: rendering project diagrams inside ordinary notes, for example with a code-block processor (§11), and Sketches (Phase 5).

## 3. Diagrams: behavior

- **Files.** A diagram is a source file in `<project>/diagrams/` whose extension maps to a type, using the app's table: `.puml` plantuml, `.c4` c4plantuml, `.mmd` mermaid, `.dot` graphviz, `.d2`, `.dsl` structurizr, `.bpmn`, `.excalidraw`, `.ditaa`, `.diag` blockdiag, `.erd`. The file is the source of truth; no rendered cache is written.
- **List.** A collapsible side list of diagrams, newest modified first, showing the title (`titleFromFile`) and the type label.
- **New diagram.** A modal with Name (placeholder "Checkout flow") and Starter (`DIAGRAM_STARTERS`).
  - The file name is `slugify(name) + ext`. On a collision, `-2`, `-3`, … is appended.
  - The source is the starter's text. A trailing newline is ensured on save.
- **Editor.**
  - A monospace `<textarea>` (parity with `source-editor.tsx`), where Tab inserts two spaces.
  - Autosave 600 ms after the last edit, with Phase 2's conflict handling: if the file changes on disk while the source is dirty, the banner offers Reload or Keep editing.
  - The preview renders 700 ms after the last edit, with an error callout when rendering fails.
- **Delete.** A confirmation ("Delete this diagram?" / "The source file will be removed from the project folder."), then `fileManager.trashFile`.
- **Export.**
  - Formats: SVG and PNG. The app also offered JPEG and PDF through Kroki; see §11.
  - Destination: `<project>/diagrams/exports/<slug>.<ext>`, overwriting a previous export after a confirmation. The app used a native save dialog.
  - Written with `vault.createBinary` or `modifyBinary`.
- **Empty state.** "No diagram open". The description changes to "Mermaid renders here. Other diagram types render through Kroki, which is off; enable it in settings." when Kroki is disabled.

### 3.1 Rendering

| Type | Kroki off | Kroki on |
|---|---|---|
| mermaid | Local (Obsidian's bundled Mermaid) | Local. Mermaid never goes to Kroki. |
| all others | Not rendered: "Rendering <type> needs Kroki. Enable it in Settings → Architect Companion." with an "Open settings" button | `POST {krokiUrl}/{type}/svg` |

- **Local Mermaid preview.** The preview uses `MarkdownRenderer.render` on a fenced `mermaid` block, built with the app's `fence()` rule: one more backtick than the longest run in the source, so the source cannot close the fence early. The rendered note element is attached to a `Component` owned by the editor and unloaded on change or unmount. This matches how Mermaid looks in notes, follows the theme, and adds no HTML sink of our own.
- **Mermaid export.** `loadMermaid()` (Obsidian API), then `mermaid.render(id, source)` produces the SVG string, which is written to the file. PNG rasterizes that SVG: an `<img>` with a data URL is drawn on a canvas, then `canvas.toBlob("image/png")`, at 2× scale.
- **Kroki preview.**
  - The response SVG is shown **only** as `<img src="data:image/svg+xml;…">`, never inserted into the DOM. Scripts and external loads in that SVG are inert.
  - Requests go through Obsidian `requestUrl` (POST, `Content-Type: text/plain`, `Accept: image/svg+xml`) with a 20 s timeout using `Promise.race`.
  - Successful SVGs are kept in a 24-entry LRU cache keyed by `url|type|source`. An empty source is not sent.
  - Kroki PNG export uses `/{type}/png`.
- **Errors.** A non-2xx response shows the first 500 characters of the body, or "Kroki returned <status>". A timeout shows "Kroki did not respond within 20 seconds."

## 4. Kroki settings

Settings get a "Diagrams" section:

- **"Render non-Mermaid diagrams with Kroki"** toggle, default **off**. Its description: "Diagram source is sent to this server when you render or export. Mermaid always renders locally."
- **"Kroki server"** URL, default `https://kroki.io`. It is validated with the app's `normalizeKrokiUrl`, ported to `src/domain/kroki-url.ts`:
  - empty means the default;
  - only `http:` and `https:` are allowed;
  - the trailing slash is stripped.

  It keeps the app's error messages.
- **Actions:** "Reset to kroki.io" and "Test connection". The test renders `graph TD\nA-->B\n` as mermaid through Kroki and shows a Notice: "Kroki responded" or the error.
- **Persistence.** `data.json` gains `{ kroki: { enabled: boolean; url: string } }`. It is validated in `mergeSettings` (C-5): a non-boolean `enabled` becomes `false`, and an invalid URL falls back to the default with `enabled: false`.
- **No silent network access.**
  - Turning the toggle on shows a one-time confirmation naming the server.
  - No request goes out while the toggle is off, including "Test connection".
  - Enabling Kroki never automatically re-renders diagrams that are not open.

## 5. Report

`src/domain/report.ts` is a port of `renderer/lib/report.ts`, with `ProjectData` and `ProjectSummary` from `domain/types.ts`. `buildBlocks`, `toMarkdown` and `toHtml` are kept, and the block types and section order are unchanged:

1. Title
2. Needs attention
3. Architecture
4. Quality attributes, with trade-offs
5. Requirements
6. Risk register
7. Architecture decisions, with Referenced by
8. Diagrams

### 5.1 Export report

Overview gets an "Export report" button, and there is an "Export architecture report" command. Both open a modal with the format: **Markdown note** (default) or **PDF**.

**Markdown note:**

- Written to `<project>/Architecture report.md`. If the file exists, the user confirms first: "Replace the existing report?"
- **Diagrams:**
  - Mermaid diagrams are emitted as fenced `mermaid` blocks, which Obsidian renders natively.
  - Other diagrams, when Kroki is enabled and rendering succeeds, are saved as `<project>/report-assets/<slug>.svg` and embedded with `![[report-assets/<slug>.svg]]`.
  - Otherwise the source is emitted in a fenced code block, as the app does.
- **Front matter:** `generated: <ISO date>` and `cssclasses: [architect-report]`.
- After writing, the report note opens in a new tab.

**PDF:**

- `toHtml` produces a self-contained document.
- Diagram images are data URLs:
  - Mermaid from `mermaid.render`;
  - Kroki SVGs when enabled;
  - otherwise the source in a code block.
- The document is printed with `printToPDF` (A4, background, 0.5-inch margins, as the app) in a **hidden, sandboxed** `BrowserWindow`:

  ```
  webPreferences: { sandbox: true, javascript: false, contextIsolation: true, nodeIntegration: false }
  ```

  - It loads `data:text/html;base64,…`, so there is no temp file.
  - It waits for `did-finish-load` or 3 s, whichever comes first.
  - The window is destroyed in `finally`.
- The PDF is written to `<project>/Architecture report.pdf` with `vault.createBinary` or `modifyBinary`, after the same replace confirmation.
- **Electron access:** the window comes from `require("electron").remote` / `@electron/remote` as the Obsidian desktop exposes it. This must be verified first; see §11 Q1. If it's unavailable, the PDF option is hidden and the modal says "PDF export isn't available in this Obsidian version. Export the Markdown note and use Obsidian's Export to PDF."

## 6. Storage

`ProjectStore` adds:

```ts
listDiagrams(): DiagramInfo[];                              // via vault.getFiles(), like Phase 1 counts
readDiagram(fileName: string): Promise<DiagramDoc>;
createDiagram(title: string, type: string, source: string): Promise<DiagramDoc>;   // collision suffixing
saveDiagramSource(fileName: string, source: string): Promise<DiagramDoc>;
deleteDiagram(fileName: string): Promise<void>;
writeExport(relative: string, data: ArrayBuffer | string): Promise<TFile>;          // diagrams/exports/, report files
```

- **Paths.** Diagram file names are validated the way ADR names are: no separators, no leading dot, and an extension in the type table (`"Diagram file name is not valid"`).
- **Exports.** Export and report paths are fixed relative paths under the root, passed through `projectPath` (C-1).
- **Unchanged.** Diagram sources are plain text, so `saveDiagramSource` writes the whole file. The conflict banner is the protection against external edits.

## 7. UI files

- `src/ui/diagrams/`: `DiagramsModule.svelte`, `DiagramList.svelte`, `DiagramEditor.svelte`, `DiagramPreview.svelte` (local Mermaid or Kroki `<img>`), `NewDiagramModal.ts`, `ExportDiagramModal.ts`
- `src/ui/report/`: `ExportReportModal.ts`
- `src/services/`: `kroki.ts` (`requestUrl` client, LRU cache, test), `mermaid.ts` (render to SVG string), `pdf.ts` (sandboxed `printToPDF`), `rasterize.ts` (SVG → PNG)

`src/services/` is a new layer for side-effecting integrations. It may import `obsidian` and Electron. `domain/` still may not.

## 8. Security and threat model

These capabilities need explicit review, per `AGENTS.md`.

**Network (Kroki):**

- It is a new outbound request and host.
- Off by default; enabling it needs a confirmation, and the host is shown in settings.
- Diagram source is the only payload.
- Responses are rendered only as `<img>` data URLs.
- Size cap: responses over 5 MB are rejected.

**Electron `printToPDF`:**

- It is a new Electron API.
- The window is sandboxed with JavaScript disabled.
- The HTML is built only by `toHtml`, which escapes all user text (`esc()`) and embeds images only as data URLs.
- It loads no remote URLs. A `will-navigate` handler and `setWindowOpenHandler` deny everything.

**User text into Markdown (report note):**

- Project text becomes Markdown, so `[[links]]`, embeds and inline HTML in user text are interpreted when the note renders. Obsidian sanitizes HTML in notes.
- Table cells already escape `|`. Code is fenced with the `fence()` rule.
- Recorded as a reasoned risk: the report is the user's own content, rendered in their own vault.

**Other:**

- New vault writes: `diagrams/*` sources, `diagrams/exports/*`, `report-assets/*`, and the report `.md` and `.pdf`. All go through `projectPath`.
- The rasterize step loads a data-URL `<img>` into a canvas. It is same-origin and taint-free.

**Threat model updates:**

- §1.2 rows triggered: network, Electron API, file-system capability, and interpolation into Markdown and HTML.
- New controls:
  - C-12: Kroki opt-in, `<img>`-only rendering, size and time limits.
  - C-13: sandboxed PDF window.
  - C-14: report escaping.
- §11 review-log row.

## 9. Testing

- **Domain:**
  - `normalizeKrokiUrl` cases;
  - `report.ts` blocks for a fixture project, with Markdown and HTML snapshot tests;
  - the `fence()` rule;
  - HTML escaping of hostile text: `<script>`, `"`, `&`;
  - the diagram type ↔ extension table.
- **Services:**
  - the Kroki client with a stubbed `requestUrl`: request shape, error text, timeout, LRU eviction, the size cap, and that **no call is made when the setting is disabled**;
  - the PDF service with a stubbed BrowserWindow: the `webPreferences` values, a data URL load, and `destroy` in `finally` on error.
- **Store:** create with collision suffixing, name validation, save, delete, `writeExport` confinement.
- **UI:**
  - the Kroki-off message for PlantUML;
  - Mermaid preview calls `MarkdownRenderer.render` with a fence longer than the source's backtick runs;
  - autosave debounce;
  - the conflict banner;
  - export writes to `diagrams/exports/`;
  - the report modal hides PDF when Electron is unavailable;
  - the Markdown report replace confirmation.
- **Manual (real Obsidian):**
  - Mermaid theme match;
  - Kroki against kroki.io;
  - PDF output fidelity, with fonts and images;
  - `.excalidraw` interaction with the Excalidraw plugin (§11 Q3).

## 10. Deliberate differences from the app

1. Kroki is opt-in, and Mermaid renders locally.
2. Export goes into the vault (`diagrams/exports/`), not to a native save dialog. JPEG and PDF diagram export are dropped.
3. The report is a vault note and PDF in the project folder. The app's standalone HTML export is dropped, because the note replaces it.
4. A Kroki SVG is shown through `<img>`. The app did the same; that is kept deliberately.

## 11. Open questions

1. **Electron access for PDF.** Confirm how the current Obsidian desktop build exposes `BrowserWindow` to plugins (`@electron/remote`). If it's blocked or unreliable, should the fallback be:
   - (a) hiding PDF and pointing to Obsidian's "Export to PDF" on the report note; or
   - (b) running `workspace:export-pdf` on the generated note?

   Recommendation: (a). Running a core command with `executeCommandById` is itself a flagged capability and opens an interactive dialog.
2. **Export destination.** Should exports always go to `diagrams/exports/`, or should the user pick a vault folder (Phase 1's `FolderSuggestModal`)? Recommendation: a fixed folder first; a picker can come later.
3. **`.excalidraw` files.** The Excalidraw community plugin also claims `.excalidraw`. Should this module list them but offer "Open in Excalidraw" when that plugin is installed, instead of the text editor? Recommendation: yes. Editing Excalidraw JSON in a textarea is not useful.
4. **Diagrams in ordinary notes.** Should a fenced ` ```architect-diagram ` block that embeds a project diagram be added? Recommendation: defer to a later phase.
5. **Self-hosted Kroki behind HTTP auth.** Should the plugin support it? Recommendation: no (YAGNI); a URL is enough.

## 12. Decisions (2026-11-28)

The recommendations in §11 were accepted:

1. If Electron access is unavailable, the PDF option is hidden and the modal points to Obsidian's Export to PDF. Electron access is verified first.
2. Exports go to the fixed `diagrams/exports/` folder.
3. `.excalidraw` diagrams offer "Open in Excalidraw" when that plugin is installed.
4. Embedding diagrams in notes is deferred.
5. There is no Kroki authentication support.
