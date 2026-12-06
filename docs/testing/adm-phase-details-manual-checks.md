# ADM phase details: manual checks

Build and install into a test vault, reload the plugin and open a project that has principles, a vision, building blocks in several domains with some gaps, work packages and transitions, and a few risks tagged with different ADM phases.

- [ ] **1. Nothing chosen.** Open **ADM**: next to the diagram, the panel says "Select a phase in the diagram to see what it is for and what is done in it." The list of ten rows is under it as before.
- [ ] **2. Click a phase.** Click each of Preliminary, A to H and the Requirements Management circle in the middle. The chosen one is highlighted in the diagram and the panel shows its name and summary, **What it is for**, **Key activities**, **What it produces** and **In this project**.
- [ ] **3. Wording.** Read the key activities of every phase. Each is a short plain sentence, and the list matches what that phase does in TOGAF as you know it. Note anything wrong or missing: the wording is mine, and it lives in `ADM_GUIDE` in `src/domain/adm.ts`.
- [ ] **4. In this project.** The line under it matches the phase's row below (for example C: "N application and data blocks · N gaps"). The phase's open risks show as a button, and it opens the Risks module.
- [ ] **5. Open.** **Open** in the panel goes where the row's button goes: Principles, Vision, Architecture (Building blocks tab), Roadmap (Work packages tab for E, Roadmap tab for F) and Requirements.
- [ ] **6. Not covered.** B, G and H show their guidance, say "Not covered yet", and have no **Open** button.
- [ ] **7. Put it away.** Click the chosen phase again, or press **Close**: the highlight goes and the prompt returns. Clicking a different phase swaps the panel.
- [ ] **8. Keyboard.** Tab reaches every phase in the diagram, with a visible ring. Enter or Space chooses it, and Space does not scroll the pane. A screen reader announces each as a button, for example "A · Vision: show details", pressed when chosen.
- [ ] **9. Layout.** In a wide pane the panel sits beside the diagram; narrow the pane and it moves below, with no sideways scrolling. A long panel does not push the rows off screen unreadably.
- [ ] **10. Live.** With a phase chosen, change something in another module (mark a block as new, close a risk) and come back: the line and the risk count are current.
- [ ] **11. Risks module.** The ADM cycle in Risks → Process tab is still only a picture: nothing highlights, clicks or takes focus.
- [ ] **12. Appearance.** Check it in the light and dark themes.
