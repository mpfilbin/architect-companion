# Whole-project review fixes, part 3: manual checks

Covers behaviour that jsdom cannot show. Install the build into a dev vault first.

## Popped-out windows

- [ ] **1. Sketch styles.** Move a project tab to its own window (right-click the tab, **Move to new window**). Open a sketch there: the toolbar and canvas are styled as in the main window. Close the sketch in one window while another window has a sketch open: the other keeps its styles.
- [ ] **2. Menu bar keys.** In a diagram editor in the popped-out window, focus **Diagram** in the menu bar and press Right, Left, Home, End: focus moves. Press Down: the menu opens.
- [ ] **3. Kroki on refocus.** In the popped-out window with a PlantUML diagram open and Kroki off, turn Kroki on in settings (main window), then click the popped-out window: the preview renders.

## Diagrams

- [ ] **4. Steady preview.** With Kroki on, type in a PlantUML diagram and pause: the previous picture stays (dimmed, "Rendering…" in the corner) until the new one arrives, and the picture does not move. A half-typed line that Kroki rejects shows the error.
- [ ] **5. Mermaid preview.** Type a Mermaid diagram and pause: "Rendering…" does not make the diagram shrink and grow.
- [ ] **6. Menu click.** Click **Diagram** to open the menu, then click **Diagram** again: the menu closes and does not reopen.
- [ ] **7. Divider focus.** Tab to the divider between the editor and the diagram: a visible outline shows. Click it without dragging: nothing is saved (no change in the settings file's modified time).
- [ ] **8. Renamed outside.** With a diagram open and unsaved edits, rename its file in the file explorer: the notice says the file was not found and that the latest edits may not have been saved because it may have been renamed or moved.
- [ ] **9. Layer rename.** In a sketch, rename a layer, type a new name and press Escape: the old name stays.

## Shell

- [ ] **10. Back and forward.** Open a risk, change a field without saving, then use Obsidian's back arrow: a question asks whether to discard. Cancel keeps the edit; Discard goes back.
- [ ] **11. No double question.** With unsaved edits, click another module in the left nav: one question, not two. The same for **New requirement** from the command palette.
- [ ] **12. Restoring tabs.** Restart Obsidian with a workspace tab open on a project: it shows the project, with no flash of the welcome screen.
- [ ] **13. Recent projects.** Click through modules and run **New …** commands: the settings file (`data.json`) changes only when you open another project or rename the project.
- [ ] **14. Short window.** Make the window about 400 px high: the left module nav scrolls, so Sketches and Notes can be reached.

## Accessibility

- [ ] **15. Field names.** With a screen reader, focus a field such as Status on a risk: it is announced as "Status", with the help read as its description, not as part of the name. Tab through a form: the (?) icons are not Tab stops. Click the (?) on a Date field: the calendar does not open.
- [ ] **16. Tab panels.** On Risks, move between tabs with the arrow keys: the screen reader names the panel by the selected tab.
- [ ] **17. ADM.** Select a phase in the ADM cycle: the screen reader announces only "C · Information selected", not the whole detail text.

## Screens

- [ ] **18. Note preview.** Open a project note: **Rename** and **Move…** are there (Move… only when the Notes folder has subfolders). Rename opens the rename dialog; Move… lets you choose a folder, and the note follows. Edit the note's `_index.md` by hand to add or remove it from the report: the preview's **Include in report** box follows.
- [ ] **19. Folder delete.** In Diagrams, Sketches and Notes, a folder row has a trash button that asks before deleting the folder and what is in it.
- [ ] **20. Requirement status.** Set a requirement's Status to Accepted and Save: it stays Accepted. A new captured requirement with nothing flagged becomes Qualified. A requirement that lists two linked characteristics in its file keeps both after you change the first.
- [ ] **21. Stakeholders.** Filter by a grid cell, then delete the one stakeholder in it: the list says nobody matches instead of showing an empty table.

## Decisions and names

- [ ] **22. Un-superseding.** Make decision B supersede accepted decision A (A becomes Superseded). Clear B's Supersedes and save: A is Accepted again. Delete B instead: the same.
- [ ] **23. README in decisions.** Put a `README.md` in a project's `decisions/` folder: it does not appear as a decision.
- [ ] **24. Names.** Create a diagram called `CON`: its file is `con-1.mmd`. Create a note called `Design.excalidraw`: refused. A note called `Notes.md` is `Notes.md`, not `Notes.md.md`. A folder called `NUL` is refused. Set the stencil folder to `Stencils ` or `What?` in settings: refused.
- [ ] **25. Report.** In a risk with a residual rating worse than its initial one, the editor warns.
