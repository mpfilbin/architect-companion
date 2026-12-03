# Phase 4 manual checks

Run these in real Obsidian (desktop) before merging. Automated tests cannot cover Electron, real rendering or the network panel.

Obsidian version: ____________

- [ ] **1. Electron availability.** Open the Export report modal. Does it offer PDF? If yes, `resolveBrowserWindow()` found `BrowserWindow`. If it offers only the note, record that PDF is unavailable on this Obsidian version.
- [ ] **2. PDF output.** Export a PDF. Check A4 pages, fonts, tables and diagram images. Confirm no window flashes on screen.
- [ ] **3. Mermaid preview.** Open a Mermaid diagram. Confirm the preview matches the theme in light and dark.
- [ ] **4. Kroki.**
  - [ ] Off: a PlantUML diagram shows the "needs Kroki" message ("Rendering PlantUML needs Kroki. Enable it in Settings → Architect Companion.").
  - [ ] Enabling shows the host confirmation naming the host.
  - [ ] "Test connection" with kroki.io works.
  - [ ] PlantUML renders.
  - [ ] In the DevTools Network panel, there are no requests while Kroki is off.
  - [ ] With a PlantUML preview open and Kroki off, click "Open settings", turn Kroki on, and return to the workspace: the preview updates and renders without reopening the diagram.
- [ ] **5. Export.** Export SVG and PNG, for both a Mermaid diagram and a Kroki diagram. Files appear in `diagrams/exports/`, named after the whole file name (e.g. `context.puml.svg`). Export the Mermaid diagram as both `PNG (image)` and `PNG (transparent)`; on a dark background the first is white and readable, and the second shows the background through.
- [ ] **6. `.excalidraw`.** With the Excalidraw plugin installed, "Open in Excalidraw" opens the file there.
- [ ] **7. Report note.** Export the report as a note. Check the front matter, that Mermaid renders, that Kroki SVG embeds resolve, and the replace confirmation when exporting again.
- [ ] **8. Disk conflict.** Open a diagram in the editor and type a change. Edit the same file externally (another editor or a sync). The "This diagram changed on disk while you were editing." banner appears. Leave the editor without resolving it and confirm the notice "Your last edits to <title> weren't saved because the file changed on disk."
- [ ] **9. Large PDF.** Export a report with many or large diagrams as PDF. It either works (diagrams may fall back to source) or shows "This report is too large to export as PDF. Export the Markdown note instead."
- [ ] **10. Dark mode exports.** In dark mode, export a Mermaid diagram as SVG and PNG, and export the report as PDF. Check that diagram text has enough contrast on a white background.
- [ ] **11. Full-height editor and preview.** In a tall and a short window, with a long source: the editor and preview fill the window and the source scrolls inside the editor. For a wide and a tall diagram of both Mermaid and Kroki: zoom, drag and reset work, and a zoomed Mermaid diagram uses the whole preview.
