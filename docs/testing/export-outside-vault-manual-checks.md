# Export outside the vault: manual checks

Build and install into a test vault, reload the plugin and open a project with a Mermaid diagram, a PlantUML or other Kroki diagram (with Kroki enabled), a sketch with something drawn on it (use a hidden layer too), and a note marked for the report. Make a scratch folder outside the vault, such as `~/Desktop/export-test`.

- [ ] **1. Save to.** The export dialogs for a diagram, a sketch and the report each show **Save to**, set to **Project folder**, with a (?) help icon. The other entry is **Choose a location…**.
- [ ] **2. Project folder is unchanged.** With **Project folder**, each export lands in the project's exports folder as before, asks before replacing an existing export, and a report note opens in a tab.
- [ ] **3. Diagram.** Choose **Choose a location…** and press **Export**. The system Save dialog opens offering the same name as the vault export (for example `Flow.mmd.svg`) and the matching file type. Save into the scratch folder: a notice says "Saved to …", the dialog closes, and the file opens correctly in a browser or image viewer. Nothing new appears in the project's `diagrams/exports/` folder.
- [ ] **4. Sketch.** The same for SVG, PNG and PNG (transparent). The hidden layer's shapes are missing from the saved file. An empty sketch says "Draw something before exporting." and opens no Save dialog.
- [ ] **5. Report PDF.** Save the PDF into the scratch folder: it opens, and matches the one exported to the vault. No `Architecture report.pdf` is created in the project.
- [ ] **6. Report Markdown.** Save the Markdown report into the scratch folder, then open it in a viewer that knows nothing about Obsidian (VS Code preview, a browser Markdown viewer or GitHub): the diagrams and the sketch show as pictures, the note's content is included as text, there is no front matter and no `![[…]]`. No `Architecture report.md` or `report-assets/` files are created or changed in the vault, and no tab opens.
- [ ] **7. Cancel.** Press **Cancel** in the system Save dialog: nothing is written, no message appears, and the export dialog stays open so you can pick another format or location.
- [ ] **8. Replace.** Save over an existing file in the scratch folder: the system dialog asks before replacing it, and the plugin asks nothing more.
- [ ] **9. Failure.** Pick a read-only folder (or a full disk): a notice starts "Could not save the file:" with the reason, and the export dialog stays open.
- [ ] **10. Large report.** A report with several large sketches still saves as one Markdown file, in reasonable time.
- [ ] **11. No lingering vault copies.** After all the above, a search of the vault for the scratch exports' names finds only the ones from check 2.
