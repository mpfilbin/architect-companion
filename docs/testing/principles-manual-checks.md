# Principles: manual checks

Build and install into a test vault, reload the plugin and open a project.

- [ ] **1. Navigation.** **Principles** sits between Overview and Architecture, with a compass icon, and has a tile on the Overview.
- [ ] **2. Empty state.** A project without principles explains what they are for, and has no `principles/` folder yet.
- [ ] **3. Create.** **Add** opens a new principle. **Save** stays disabled until it has a name and a statement. Saving creates `principles/principles.json`, and the principle is `PRN-001`.
- [ ] **4. List.** The list shows ID, name with statement, category and status, and counts how many are accepted. A row opens its principle, by mouse and by keyboard.
- [ ] **5. Accepted but unexplained.** Setting a principle to Accepted without a rationale or implications shows a warning in the editor and an item under "Needs attention" on the Overview, which opens Principles.
- [ ] **6. Linked decisions.** Link a decision, open it from the link, and see the principle under that decision's "Referenced by", which leads back. Delete a linked decision: the link reads "(missing decision)" and "Needs attention" mentions it.
- [ ] **7. Unsaved changes and disk edits.** Leaving with unsaved changes asks first. Editing the same principle in `principles.json` while it is open shows the changed-on-disk banner.
- [ ] **8. Delete.** Deleting asks for confirmation.
- [ ] **9. Command and report.** **New principle** in the command palette opens a blank one. The exported note and PDF have a Principles section after "Needs attention", and a project without principles has none.
- [ ] **10. Appearance.** Check the list and editor in the light and dark themes and in a narrow pane.
