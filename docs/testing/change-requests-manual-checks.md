# Change requests: manual checks

Build and install into a test vault, reload the plugin and use a project with a few building blocks, work packages, at least one compliance review and one decision.

- [ ] **1. Tabs.** **Governance** now has two tabs, **Compliance reviews** and **Change requests**. It still opens on the reviews, which look and behave as before. Switching tabs changes the add button ("Add compliance review" or "Add change request") and the line beside the title.
- [ ] **2. Empty tab.** **Change requests** says "No change requests yet" and has the add button.
- [ ] **3. New request.** Add one: only **Name** is required. The form shows Status (Raised), Assessment (Not assessed), Source, Raised on, Description, Impact, Prompted by reviews, Work packages affected, Building blocks affected, Linked decisions and requirements, and Notes. Each assessment says what it means.
- [ ] **4. Date.** Clicking into **Raised on** opens a calendar; choosing a day fills the field, and clicking elsewhere or pressing Escape closes it. Do the same in **Date** on a compliance review: it behaves the same way.
- [ ] **5. Subject.** Tick a review, two work packages and a block. All reviews, work packages and blocks are offered. Save: it is numbered CHG-001 and the list shows "3 items affected" under the name, with its status as a coloured label.
- [ ] **6. Assessment.** Set Status to **Assessed** without choosing an assessment: an orange note asks for one. Choose **Re-architecting** and the note goes.
- [ ] **7. Health.** Set Status to **Approved** with the assessment **Re-architecting** and save: the Overview shows "1 approved change request needs a new architecture cycle" and it opens the Change requests tab. Set the status to **Implemented**: the issue goes. A smaller assessment never raises it.
- [ ] **8. Links.** Link a decision and a requirement; each opens its target. Delete the decision: the request shows "(missing decision)" and the Overview reports a link to a missing decision. Delete a reviewed work package, block or review: the request shows it as missing and still saves.
- [ ] **9. ADM.** The **H** row reads "N change requests · N open" (open means raised, assessed or approved) and its **Open** goes to Governance, Change requests. Clicking H in the diagram shows the same line and Open. No phase says "Not covered yet" any more.
- [ ] **10. Overview.** The **Governance** tile counts reviews and change requests together and says "Compliance reviews and change requests".
- [ ] **11. Report.** Export the report: a **Change requests** section comes after **Compliance reviews** with status, assessment, raised date, source, description, impact, prompting reviews, work packages, blocks and decisions.
- [ ] **12. Command.** The command palette has **New change request**, which opens a blank request on the Change requests tab. **New compliance review** still opens a blank review on the other tab.
- [ ] **13. Delete and conflict.** Delete a request after the confirmation. Edit `governance/change-requests.json` in another pane while an editor is open: the conflict banner appears.
- [ ] **14. Older projects.** A project with no requests opens as before, and its `architect.json` format number is unchanged after saving one.
- [ ] **15. Help and appearance.** Every field has a (?) icon with a sensible tip. Check both tabs in the light and dark themes.
