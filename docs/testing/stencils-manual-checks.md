# Stencils: manual checks

Run in real Obsidian (desktop), with a vault that has a tldraw sketch. Libraries can be downloaded from the Excalidraw libraries site.

Obsidian version: ____________ Plugin version: ____________

- [ ] **1. Import real libraries.** Open a sketch, then Stencils → Import library… for a large AWS library (hundreds of items), a GCP library with unnamed items, and an older version 1 library. Each becomes its own group named after the file, the unnamed items are "Item 1", "Item 2" and so on, and the notice reports how many were imported or skipped.
- [ ] **2. Fidelity.** Place several icons from each and compare them with excalidraw.com: colors and fills are kept; the hand-drawn wobble is gone.
- [ ] **3. Place.** Click a stencil: it appears in the middle of the view, selected, at most 160 units wide. Drag one: it lands where you drop it. One undo removes it, and Ctrl/Cmd+Z works straight after a click-place without clicking the canvas first. Draw an arrow to a placed picture: it attaches.
- [ ] **4. SVG files.** Add SVG files, including one with no width, height or viewBox. They go into the group you name ("SVG icons" by default) and place at a sensible size. An SVG with `viewBox="0 0 1e999 10"` is added and stays in the panel after a refresh. A file that is not SVG is skipped and reported.
- [ ] **5. Save your own.** Select several shapes, Save selection…, name it, and leave the group as "My stencils". Do this once with a selection that contains a placed cloud icon (an image) and once with plain shapes. Click-place each in another sketch and edit its parts: they are ordinary shapes.
- [ ] **6. A drawing keeps its stencils.** Copy a project that uses stencils into another vault that has no `Stencils` folder: its sketches show every placed stencil.
- [ ] **7. Manage.** Rename and delete a stencil and a group (the group asks first). Renaming to a name already used is refused. Import the same library again: it asks before replacing the group.
- [ ] **8. Outside changes.** With the panel open, change a file in the stencil folder from outside Obsidian (or a sync): the panel follows without reopening the sketch.
- [ ] **9. Folder setting.** Settings → Sketches → Stencil folder: a valid path is saved; `../x` or an absolute path is refused with a message and the old value stays.
- [ ] **10. In the editor.** The **Stencils** button is the first button in the bottom toolbar: a shapes icon with a "Stencils" tooltip, set off by a divider. The sketch header has only Export and Delete. The icon turns blue (with no solid fill) while the panel is open, and the selected tool stays highlighted. Pressing 1 still selects the select tool. The panel opens on the left and covers neither the menu, the zoom control nor the toolbar. In the light and dark themes it matches tldraw's own panels. The rename and delete icons appear on hover and their dialogs work. At the foot of the panel are three icon buttons (import library, add SVG files, save selection), each naming itself in a tooltip; Save selection is dimmed until something is selected.
- [ ] **11. Network.** With the DevTools Network panel open, importing, placing, dragging and saving make no requests.
- [ ] **12. Editable import.** With the Decision flow control library, Import library… suggests **Editable shapes**; import it. Place a diamond: retype "Condition", drag an arrow's end (it stays attached to what it was attached to), move a shape and watch attached arrows follow, change a color, then **Save selection** the result.
- [ ] **13. Thumbnails.** The thumbnails of an editable group show the same colors and fills as the shapes you place from them (a white box with a colored outline stays near-white inside; a colored background stays that color).
- [ ] **14. Pictures unchanged.** Import a cloud icon library as **Pictures**: it behaves exactly as before (exact colors, one picture per item).
- [ ] **15. Keys, focus mode and narrow panes.** Typing in the search box changes no tool, and Escape leaves you in the box. Scrolling the panel does not pan or zoom the canvas. Dropping a stencil back on the panel places nothing. Focus mode (Ctrl/Cmd+.) hides the button and the panel, and leaving it brings both back. In a narrow split pane the Stencils button stays in the toolbar (more tools move into its overflow menu), and the panel covers neither the toolbar nor the actions bar above it.
- [ ] **16. Both.** Import the Decision flow control library with **Import as: Both**. The group has a **Pictures | Editable** switch and starts on Editable (the suggestion).
- [ ] **17. Place from each view.** Place a diamond from each view: the picture is an image, the editable one is real shapes you can retype. Switch, close and reopen the sketch: the group keeps its view.
- [ ] **18. Rename and delete.** Rename a stencil: both versions take the new name. Delete one: both go.
- [ ] **19. Import again.** Import the same library again: it asks before replacing the group.
- [ ] **20. No pairs, no switch.** A group made of saved selections or SVG files shows no switch.
