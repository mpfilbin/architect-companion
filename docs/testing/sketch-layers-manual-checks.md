# Sketch layers: manual checks

Build and install into a test vault, reload the plugin and open a project. Use a sketch with a few shapes already in it (one made before layers is best) and a second, new one.

- [ ] **1. Button.** The editor's toolbar starts with Stencils, then **Layers** (a stack of three layers), then the usual tools. No tool has moved into the overflow menu at a normal width. Hover shows "Layers"; the icon turns blue while the panel is open.
- [ ] **2. Base layer.** In a new sketch, the panel lists one layer, **Base layer**, highlighted as the one you are drawing on, with a count of 0 and no delete button. Both arrows are greyed out.
- [ ] **3. Old sketches.** Open a sketch made before layers: the panel shows the Base layer with a count of every shape in it, and opening the sketch alone does not mark it as changed.
- [ ] **4. Add.** **Add layer** adds "Layer 2" above the highlighted layer, highlights it, and puts its name in an edit box with the name selected. Typing replaces it; Enter accepts. Adding again gives "Layer 3".
- [ ] **5. Drawing.** Draw a rectangle: the count of the highlighted layer goes up by one. Click another layer's name to draw on it instead. Paste and duplicate a shape, and place a stencil: each lands on the highlighted layer (a duplicate stays on its original's layer).
- [ ] **6. Stacking.** With two layers, draw a shape on the upper one, then click the lower one and draw an overlapping shape: the lower layer's shape stays *under* the upper one even though it was drawn later. Bring to front and Send to back move a shape only within its own layer.
- [ ] **7. Move layer.** The up and down arrows reorder layers, and the drawing reorders with them. They are greyed out at the ends.
- [ ] **8. Hide.** The eye hides a layer: its shapes disappear and its row dims. Select all, then delete, leaves the hidden shapes alone. Click the eye again and they come back. Hide the Base layer too.
- [ ] **9. Rename.** Double-click a name, or use the pencil: the box opens with the current name. Enter accepts, Escape cancels, clicking away accepts. A blank name keeps the old one. Two layers may share a name. The Base layer can be renamed.
- [ ] **10. Move selection.** Select a shape: **Move selection here** (the arrow into a tray) lights up on every row. Click it on another layer: the counts change and the shape moves above or below others to match. With nothing selected, the buttons are greyed out.
- [ ] **11. Delete.** The bin asks "Delete NAME and its N shapes?" in the row. **Cancel** changes nothing. **Delete** removes the layer and its shapes, and the Base layer becomes the one you draw on. An empty layer asks without the shape count. Undo brings back the layer *and* its shapes, on that layer. Redo removes them again.
- [ ] **12. Undo.** Add, rename, hide, move and move selection each undo in one step.
- [ ] **13. Save.** Close and reopen the sketch: the layers, their names, order and hidden state, and every shape's layer are as you left them. The drawing does not jump while it loads. The highlighted layer returns to the Base layer.
- [ ] **14. Export.** Hide a layer, then export SVG and PNG: the hidden layer's shapes are missing. Hide every layer: the export refuses or is empty, without an error. The Sketches section of a report leaves out hidden shapes too.
- [ ] **15. Panels together.** Open Stencils and Layers at once: Layers sits to the right of Stencils, and neither covers tldraw's menu, its style panel on the right, or the toolbar. The "Back to content" button moves clear of them.
- [ ] **16. Focus mode.** Turn focus mode on (Ctrl or Cmd + .): the panel hides, and comes back when you turn it off.
- [ ] **17. Keyboard.** Escape in the name box cancels the edit and does not leave the panel or clear your selection. Tab reaches every button, each with a spoken name.
- [ ] **18. Appearance.** Check the panel in the light and dark themes and in a narrow pane (it narrows rather than covering the toolbar).
