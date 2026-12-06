# Diagram and sketch folder rename, and list icons: manual checks

Build and install into a test vault, reload the plugin and open a project that has diagrams and sketches in a few nested folders (make some with **New folder**).

- [ ] **1. Icons.** In **Diagrams**, each diagram has a flow icon before its title and each folder a folder icon (open when expanded, closed when collapsed). In **Sketches**, each sketch has a pen icon. The icons are readable in the light and dark themes and line up with the title text.
- [ ] **2. Rename button.** Each folder row has a pencil button, at the right of the **+** button. It says "Rename <folder>" on hover, and for a nested folder shows the whole path.
- [ ] **3. Rename.** Press it. The dialog is titled "Rename <folder>", the name box holds the current name selected, and typing replaces it. Press **Rename** (or Enter): the folder shows the new name with the same contents, subfolders included. In Obsidian's file explorer the folder has the new name too.
- [ ] **4. Nested folder.** Rename an inner folder: only its own name changes, and its parent is as before.
- [ ] **5. Open item.** Open a diagram inside a folder, make an edit without waiting, then rename that folder. The diagram stays open with the edit, and its place in the list follows the new name. Do the same with a sketch.
- [ ] **6. Another item open.** With a diagram open outside the folder, rename a folder: the open diagram is not disturbed.
- [ ] **7. Collapsed folders.** Collapse a folder, rename it: it stays collapsed under the new name.
- [ ] **8. Not allowed.** The name box turns red, and Rename does nothing useful, for a blank name, `a/b`, `.hidden`, `trailing.` and, at the top level, `exports`. A name another folder or file in that place already has (any case) shows "… already exists there" and the dialog stays open with nothing moved. Leaving the name unchanged closes the dialog and changes nothing.
- [ ] **9. Links.** A note that links to a diagram or sketch in the folder still resolves after the rename (Obsidian updates the link).
- [ ] **10. Exports.** Exports made earlier stay under the old folder name in `exports/`; new exports use the new one.
