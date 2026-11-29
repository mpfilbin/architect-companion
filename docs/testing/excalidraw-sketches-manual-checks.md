# Excalidraw sketches: manual checks

Run in real Obsidian (desktop) with the Excalidraw plugin installed and enabled.

Obsidian version: ____________ Excalidraw version: ____________

- [ ] **1. Create.** Sketches → New → Editor: Excalidraw, Name "Context map" → Create. `sketches/context-map.excalidraw.md` appears and opens in Excalidraw in a new tab. The Sketches view selects it. The `sketches/` folder is created if missing, and the Architect Companion tab is not replaced.
- [ ] **2. List.** The list shows "Context Map" with an Excalidraw badge, next to tldraw sketches.
- [ ] **3. Open.** Selecting it shows "This sketch is edited in Excalidraw." Open in Excalidraw opens the drawing.
- [ ] **4. Export.** Draw something, then export SVG, PNG (white background) and PNG (transparent). The files appear in `sketches/exports/` and open correctly.
- [ ] **5. Delete.** Delete removes the file (to the system trash or Obsidian's .trash) and returns to the list.
- [ ] **6. Unavailable.** Disable Excalidraw, refocus the window, and open an Excalidraw sketch: the orange "Install or enable…" message shows, with no Open or Export button. Delete still works. New sketch has no Editor choice.
- [ ] **7. Network on export.** Watch DevTools → Network during SVG and PNG export (images and fonts). Record any requests Excalidraw makes: ____________
- [ ] **8. tldraw unchanged.** Creating, editing and exporting a tldraw sketch still works as before.
- [ ] **9. Delete while open.** Delete a sketch while it is open in Excalidraw: the tab closes or empties and the file does not come back.
- [ ] **10. Compatibility mode.** With Excalidraw's compatibility mode on, Create still produces a drawing that opens.
