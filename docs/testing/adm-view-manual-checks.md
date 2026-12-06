# ADM view: manual checks

Build and install into a test vault, reload the plugin and open a project that has principles, a vision, stakeholders, building blocks in a few domains (some changed, retired or new), work packages and transitions, and risks tagged with different ADM phases.

- [ ] **1. Navigation.** **ADM** sits between Overview and Vision, with a circular-arrow icon. It opens the TOGAF cycle diagram with a list of ten rows under it: Preliminary, A to H, then Requirements.
- [ ] **2. Rows.** Each row names the phase, says what the project holds for it, and says what the phase is for. Check the numbers against the other modules: principles (Preliminary); vision state and stakeholders (A); application and data blocks and their gaps (C); technology blocks and their gaps (D); work packages and gaps without one (E); transitions and work packages done (F); requirements.
- [ ] **3. Open.** **Open** on Preliminary, A, C, D, E, F and Requirements goes to Principles, Vision, Architecture (Building blocks tab), Roadmap (Work packages tab for E, Roadmap tab for F) and Requirements.
- [ ] **4. Not covered.** B, G and H read "Not covered yet", look dimmer, and have no **Open** button.
- [ ] **5. Risks.** A phase with open risks tagged with it shows "N open risks" (including B, G or H), and the button opens the Risks module. Closing a risk lowers the count; a phase with none shows no button.
- [ ] **6. Blocks without a domain.** With blocks that have no domain, a note under the list says how many are in neither C nor D. Setting their domains in the block dialog removes the note.
- [ ] **7. Live.** Change something in another module (add a principle, mark a block as new) and come back: the rows update.
- [ ] **8. Empty project.** A new project shows "No principles yet", "Vision not written · 0 stakeholders" and zeroes, without errors.
- [ ] **9. Appearance.** Check the module in the light and dark themes and in a narrow pane.
