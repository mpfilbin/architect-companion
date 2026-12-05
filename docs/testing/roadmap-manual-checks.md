# Roadmap: manual checks

Build and install into a test vault, reload the plugin and open a project with a primary style and a few building blocks marked changed, retired or new.

- [ ] **1. Navigation.** **Roadmap** sits after Architecture, with a route icon, and has a tile on the Overview ("Work packages and transitions" while empty).
- [ ] **2. Empty state.** A project without `roadmap/roadmap.json` shows "Nothing planned yet" and explains work packages and transitions. The file is created on the first save.
- [ ] **3. Add a work package.** **Add work package** opens an empty editor. **Save** stays disabled until it has a name. The first is `WP-001`. **Building blocks** lists the gaps (not retained blocks), with each one's state. **Depends on** lists the other work packages.
- [ ] **4. Add transitions.** **Add transition** opens a dialog with Name, Timing and Description. Add two; they appear as columns in order, between Baseline (the style today) and Target (the primary style).
- [ ] **5. Place work.** Set a work package's **Transition** and **Status** and save. Its card appears in that column with a status badge and the blocks it covers. Packages with no transition sit under **Unscheduled**.
- [ ] **6. Reorder and remove.** **→** and **←** move a transition later or earlier (the first and last are disabled at the ends). **Remove** asks first and says how many work packages become unscheduled, and they do.
- [ ] **7. Work packages tab.** Lists every package with status, transition, blocks, value, effort and risk, filterable by status, with a line such as "2 of 5 gaps have no work package".
- [ ] **8. Gap analysis.** The table on the Architecture module's Gap analysis tab has a **Work package** column naming the packages that cover each gap, and "None" where there are none. A dropped work package does not count.
- [ ] **9. Needs attention.** A gap with no work package, a package planned in an earlier transition than one it depends on (the editor also shows a warning), and a package pointing at a deleted block, package or transition each show an item that opens the Roadmap module.
- [ ] **10. Links.** Link a requirement and a decision to a work package and open each from its link. Delete the requirement: the link reads "(missing requirement)" and "Needs attention" mentions it.
- [ ] **11. Delete.** Deleting a work package asks first.
- [ ] **12. Command and report.** **New work package** in the command palette opens a blank editor. The exported note and PDF have a "Roadmap" section after Architecture and before Quality attributes, one heading per transition (with timing and description), then Unscheduled. A project with nothing planned has none.
- [ ] **13. Older data.** A project from before this release opens unchanged. Edit `roadmap.json` to give a work package `"status": "paused"`: it reads as proposed, and other unknown fields on it survive a save.
- [ ] **14. Appearance.** Check both tabs, the editor and the transition dialog in the light and dark themes and in a narrow pane (the columns scroll sideways).
