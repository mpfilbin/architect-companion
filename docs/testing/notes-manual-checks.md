# Project notes: manual checks

Run these in a real vault after `./scripts/install.sh <vault>`. Automated tests fake Obsidian's renderer, link rewriting and the PDF window, so they cannot cover reading-view fidelity, renames or the printed PDF.

Obsidian version: ____________ Excalidraw version (check 7): ____________

- [ ] **1. New note.** Notes → New note → "Platform sync", Meeting. The note appears under "In this project" with Agenda, Notes, Decisions, Actions, and opens in the preview.
- [ ] **2. Preview fidelity.** Add a callout, a Mermaid block, a wikilink and an embedded image to the note. The preview shows them as reading view does; clicking the wikilink opens its target.
- [ ] **3. Preview swap.** The preview renders off-document and then swaps in. Select another note and back, and edit the note several times quickly: the Mermaid diagram, callout and embedded image appear complete each time, with no blank or doubled content and no leftover of the previous note.
- [ ] **4. Live preview.** Edit the note in its own tab; the preview updates.
- [ ] **5. Link existing note.** Link a note from another folder. It appears under "Linked from the vault"; its file is unchanged.
- [ ] **6. Rename tracking.** With Settings → Files and links → "Automatically update internal links" on, rename the linked note. It stays linked. Turn the setting off and rename again: it shows as Missing, and Remove clears it.
- [ ] **7. Report (Markdown).** Mark two notes "Include in report" and export the report as a note. The Notes section embeds both, live.
- [ ] **8. Report (PDF).** In one included note, add: a Mermaid block, a PlantUML block (with Kroki on), `![[<a diagram file>]]`, `![[<a .tldr sketch>]]`, `![[<an Excalidraw drawing>]]` (with the Excalidraw plugin), a PNG under 512 KB, a PNG over 512 KB, and `![[Another note]]`. Export as PDF: the first six render as pictures; the large PNG and the embedded note show placeholders ("Image too large for the PDF (over 512 KB): …" and "Embedded: Another note (not included)"). After the export, no off-screen sketch is left in the page (DevTools, Elements: no `.ac-offscreen-sketch`).
- [ ] **9. Broken sketch in the PDF.** In an included note, embed an empty `.tldr` file and one containing invalid JSON. Export as PDF: the export finishes promptly (well under the 10 s sketch timeout) and each shows a placeholder ("Embedded: <name> (not included)").
- [ ] **10. Size limit.** Include several large sketches; the PDF still exports, with sketches replaced by placeholders before diagrams lose their pictures.
- [ ] **11. Delete and unlink.** Delete a project note (it goes to the trash per Obsidian's setting) and unlink a linked note (its file stays).
- [ ] **12. Remote image.** Add `![](https://obsidian.md/images/banner.png)` (or any reachable remote image) to a project note. The preview loads and shows it, as reading view does (expected: C-17 reasoned risk). Include the note in the report and export as PDF: the image shows a placeholder ("Embedded: banner.png (not included)"), and DevTools, Network shows no request for it during the export.
- [ ] **13. Sketch theme after a PDF export.** Switch Obsidian to a dark theme and open a tldraw sketch in the Sketches module. In another tab, export a PDF whose report notes embed a `.tldr` sketch. The sketch in the PDF is drawn light; the open Sketches editor stays dark, also after switching back to it and after reopening the sketch.
