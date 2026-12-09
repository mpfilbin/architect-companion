# Rename and delete from the lists: manual checks

Use a project with a few diagrams and sketches, a folder with items in it and a folder inside that one.

- [ ] **1. Item menu.** Right-click a diagram: a menu opens at the pointer with **Rename…** and **Delete diagram…** (in the warning colour, with a pencil and a trash icon). Right-click a sketch: the same, with **Delete sketch…**. Right-clicking does not open the item. Left-click still opens it.
- [ ] **2. Rename.** Choose **Rename…**: a dialog opens on the current name, selected. Type a new name and press Enter or **Rename**: the list shows the new name, the file in the vault has the new name (lower-case, dashes), and it stays in the same folder with the same type. A blank name is marked red.
- [ ] **3. Rename unchanged.** Open **Rename…** on a diagram whose file name was not made by the plugin (for example `My Flow.mmd`) and press **Rename** without editing: nothing changes, the file keeps its name, and an open editor is not closed.
- [ ] **3b. Rename taken.** Rename to a name another item in that folder already has (same type): a notice says so, the dialog stays open and nothing changes.
- [ ] **4. Rename the open item.** Open a diagram, type a change, then rename it from the list: the editor reopens on the renamed file with your change, and nothing is lost. The same for a sketch.
- [ ] **5. Delete.** Choose **Delete diagram…** or **Delete sketch…**: a question names the item. Cancel keeps it; **Delete** removes it from the list and sends the file where Obsidian's "Deleted files" setting says.
- [ ] **6. Delete the open item.** Delete the item that is open in the editor: the editor closes and the empty state shows; the file does not come back.
- [ ] **7. Folder menu.** Right-click a folder (its name, or its buttons): a menu with **New folder…**, **Rename…** and **Delete folder…**. **Rename…** works as the pencil button does.
- [ ] **8. Delete a folder.** Choose **Delete folder…**: the question says how many diagrams (or sketches) go with it, including those in folders inside it. **Delete** removes the folder and everything under it; other folders and the other module are untouched. A folder with nothing in it says it is empty.
- [ ] **9. Delete the folder of the open item.** Open an item inside a folder, then delete that folder (or its parent): the editor closes. Delete a folder the open item is not in: the editor stays open.
- [ ] **10. Closed folders.** Close a folder, delete it, then create a folder with the same name: the new one is open.
- [ ] **11. Keyboard.** Focus a list row and press the context-menu key (or Shift+F10): the same menu opens.
- [ ] **12. New folder inside a folder.** In Diagrams, Sketches and Notes, right-click a folder (also one nested inside another) and choose **New folder…**: the dialog's **Inside** is already that folder, and can still be changed. Create it: it appears inside the folder, which opens if it was closed. Name it "exports" inside a folder: that is allowed (it is only reserved at the top level). The **New folder** button above the list still starts at **Top level**.
