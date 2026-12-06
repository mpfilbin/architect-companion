# Compliance reviews: manual checks

Build and install into a test vault, reload the plugin and use a project with a few building blocks, two or three work packages (one done) and at least one decision.

- [ ] **1. Navigation.** The module list has **Governance** (gavel icon) after Roadmap. It opens on an empty list that says "No compliance reviews yet" and has **Add compliance review**. There is no tab bar.
- [ ] **2. New review.** Add one (clicking in **Date** opens a calendar; choosing a day fills the field, and clicking elsewhere or pressing Escape closes it; the picker's Clear empties it): only **Name** is required. The editor shows Status (Planned), Date, Reviewer, Work packages reviewed, Building blocks reviewed, Findings, Linked decisions and requirements, and Notes. **Outcome** and **Departure** are not shown yet.
- [ ] **3. Pick the subject.** Tick two work packages and a building block. All work packages and all blocks are offered, not only gaps. Save: it is numbered REV-001 and the list shows "3 items reviewed" under the name.
- [ ] **4. Done and outcome.** Set Status to **Done**: **Outcome** appears and an orange note asks you to choose one. Choose **Compliant with a departure**: the note goes and **Departure** appears. Fill it in and save. The list shows a yellow badge. A review that is not done shows a dash in the Outcome column, even if you set an outcome and then went back to Planned (the saved outcome is cleared).
- [ ] **5. Health.** On the Overview, "1 review with a departure or non-compliance has no decision recorded" appears and opens Governance. Link a decision in the editor and save: the issue goes. Do the same with a **Non-compliant** review.
- [ ] **6. Decisions.** Link a requirement as well as a decision. A link opens its target. Delete the linked decision: the review shows "(missing decision)" and the Overview reports a link to a missing decision.
- [ ] **7. Gone ids.** Delete a reviewed work package and a reviewed block: the review shows them as "(missing work package)" and "(missing block)" and still saves.
- [ ] **8. ADM.** The **G** row reads "N reviews · N non-compliant" and its **Open** goes to Governance. Clicking G in the diagram shows the same line and Open. H still says "Not covered yet".
- [ ] **9. Overview.** A **Governance** tile shows the review count and opens the module. There are twelve tiles.
- [ ] **10. Report.** Export the report: there is a **Compliance reviews** section after the Roadmap with status, outcome (only for done reviews), date, reviewer, work packages, blocks, findings, departure and decisions.
- [ ] **11. Command.** The command palette has **New compliance review**, which opens a blank editor in the active project.
- [ ] **12. Delete and conflict.** Delete a review after the confirmation. Edit the file `governance/reviews.json` in another pane while an editor is open: the conflict banner appears.
- [ ] **13. Older projects.** A project that never had reviews opens as before, with no `governance` folder created until the first review is saved, and its `architect.json` format number is unchanged.
- [ ] **14. Help and appearance.** Every field has a (?) icon with a sensible tip. Check the module in the light and dark themes.
