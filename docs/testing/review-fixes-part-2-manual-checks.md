# Whole-project review fixes, part 2: manual checks

Covers behaviour that jsdom cannot show. Install the build into a dev vault first.

## Case-insensitive file systems (macOS, Windows)

- [ ] **1. Project over an existing folder of another case.** In the vault, have a folder `Projects/Payments`. Use **New project** to create a project named `payments` in `Projects`. It is refused ("already exists"), and nothing is written into `Payments`.
- [ ] **2. Diagram and sketch next to one of another case.** In the Diagrams folder of a project, rename a file by hand to `Flow.mmd`, then create a diagram named `flow`. It becomes `flow-2.mmd`; `Flow.mmd` is untouched.
- [ ] **3. Rename onto another case.** Rename a diagram to a name that differs from another diagram only in case: it is refused. Renaming a diagram to the same name with different capitals (`alpha` to `Alpha`) is allowed.

## Moving without dragging

- [ ] **4. Move to... from the keyboard.** In Diagrams, Sketches and Notes, with at least one folder: focus an item and press the context-menu key (or Shift+F10 on Windows, Ctrl+click on macOS). The menu has **Move to...**; choose it, pick a folder with the keyboard, press Enter. The item moves and the folder opens.
- [ ] **5. No folders, no entry.** With no folders in the module, the menu has only Rename and Delete.

## Sketches

- [ ] **6. Export failure.** Export a very large sketch as PNG (many shapes, or a huge pasted image). If tldraw cannot render it, a notice says so and the dialog stays open; nothing is written.
- [ ] **7. Reload before the canvas is ready.** Open a sketch, and immediately change its `.tldr` file from outside (sync client or another editor). The canvas ends up showing the new file, not the old drawing.
- [ ] **8. Dragging stays smooth.** In a sketch with a large pasted screenshot, drag a shape around: it follows the pointer without stutter, and the change is saved about a second after you stop.

## Shell

- [ ] **9. Tab title.** In Edit details, rename the project. The tab's title (and the tab list) shows the new name within a second.
- [ ] **10. Closing with unsaved edits.** Start editing a risk, change a field without saving, close the tab. A notice says the unsaved edits were discarded.
- [ ] **11. Commands find the workspace.** Open the workspace, then click on an ordinary note so it has the focus. Run **New risk** from the command palette: the workspace tab comes to the front on the Risks module. Right-click a project folder and choose **Open as Architect project** twice: no second workspace tab appears.
- [ ] **12. Tabs by keyboard.** On a module with tabs (for example Risks), Tab into the tab row (only the selected tab is a stop), press Left and Right, Home and End: the selection and focus move, wrapping at the ends. With a screen reader, the current module in the left nav is announced as current.
- [ ] **13. Typing during a save.** On a slow or network vault, press Save on a risk and keep typing in the description: what you type after pressing Save is still there when the save finishes, and the form is marked as having unsaved changes.
- [ ] **14. Help icon on a date.** On a Decision (Date field), click the (?) icon next to the label: the tooltip shows, and the calendar does not open.

## Governance, report and registers

- [ ] **15. Broken references.** Create a compliance review that covers a work package, then delete the work package. The Overview's Needs attention lists the review's reference (orange). The same for a change request that names a deleted review.
- [ ] **16. Referenced by.** Link a decision from a compliance review, a stakeholder and a work package. The decision's **Referenced by** lists all three, and the report's decision section does too.
- [ ] **17. Report.** Export the report as Markdown. Each risk's description and notes appear under the risk table. A decision whose Alternatives text has a `### Option A` line does not produce a heading of its own in the report.
- [ ] **18. Dates.** In the evening, in a time zone west of Greenwich (or before 10 am east of it), record a decision: its date is today's date on your clock.
- [ ] **19. Removing a building block.** Click **Remove** on a block that others depend on: a dialog says how many blocks depend on it and how many work packages cover it; **Cancel** keeps it.
- [ ] **20. Registers by keyboard.** In the Risks and Requirements registers, Tab to a row's name and press Enter: it opens.
- [ ] **21. Record as decision once.** On Quality, Trade-offs, record a decision, go back: the card says **Open decision**, not Record. The same for a style on Architecture, Styles.
- [ ] **22. Note names a link cannot hold.** Link an existing note whose name has `#` (for example `C# guidelines.md`): it is not offered in the list. A project note with `|` in its name cannot be ticked for the report; a message says why.
