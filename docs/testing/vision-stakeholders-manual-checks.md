# Vision and stakeholders: manual checks

Build and install into a test vault, reload the plugin and open a project that has a few requirements and quality characteristics.

- [ ] **1. Navigation.** **Vision** sits between Overview and Principles, with a telescope icon, and has a tile on the Overview that shows the stakeholder count and the vision's state ("not written", "draft" or "approved").
- [ ] **2. Empty state.** A project without these has no `vision/` or `stakeholders/` folder. The Vision and scope tab shows an empty form, and the Stakeholders tab explains what it is for.
- [ ] **3. Vision.** A project with no vision opens the tab ready to write, with **Status** at the top of the form. Write the vision. Add drivers, goals, in-scope and out-of-scope items with **+**, edit existing ones in place, press Enter to add the next entry below, and remove one with **×**. **Save**: `vision/vision.json` is created with each list as an array and blank entries dropped, and the tab switches to reading.
- [ ] **4. Reading and editing.** When reading, the tab shows the status, the vision, and the drivers, goals, in-scope and out-of-scope items as numbered lists (In scope and Out of scope side by side), with an **Edit** button at the top and no form fields. **Edit** brings the form back, and **Save** with no changes returns to reading without writing the file. A vision that already has content opens to reading.
- [ ] **5. Approval.** Setting Status to Approved shows **Approved by** and **Approved on**. Saving without a date records today's date, and reading shows "Approved by … on …".
- [ ] **5a. Unsaved changes and disk edits.** Leaving the tab or the project with unsaved vision edits asks first. Editing `vision.json` while the tab is open and unchanged updates it, whether reading or editing; with unsaved edits it shows the changed-on-disk banner.
- [ ] **6. Add stakeholders.** **Add** on the Stakeholders tab opens a new stakeholder. **Save** stays disabled until it has a name. The first is `STK-001`.
- [ ] **7. Register and grid.** The register is ordered by influence, then interest. The grid counts stakeholders in each influence and interest cell. Clicking a cell filters the register and says so, clicking it again or **Clear** shows everyone, and empty cells cannot be clicked.
- [ ] **8. Links.** Link a requirement and a quality characteristic to a stakeholder and open each from its link. Delete a linked requirement: the link reads "(missing requirement)" and "Needs attention" mentions it.
- [ ] **9. Needs attention.** A stakeholder with High influence and no concerns shows a warning in the editor and an item under "Needs attention" that opens the Stakeholders tab.
- [ ] **10. Delete.** Deleting a stakeholder asks for confirmation.
- [ ] **11. Command and report.** **New stakeholder** in the command palette opens a blank one on the Stakeholders tab. The exported note and PDF have "Vision and scope" and "Stakeholders" sections after "Needs attention" and before Principles, and a project without them has neither.
- [ ] **12. Appearance.** Check both tabs and the stakeholder editor in the light and dark themes and in a narrow pane.
