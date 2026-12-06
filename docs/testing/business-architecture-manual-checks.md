# Business architecture: manual checks

Build and install into a test vault, reload the plugin and use a project with a few application, data and technology blocks (some with gaps), plus a copy of it kept at format 1 for check 9.

- [ ] **1. Domain first.** **Architecture → Building blocks → Add building block**: **Domain** is above **Kind**, and its choices read Not set, Business, Application, Data, Technology.
- [ ] **2. Business kinds.** Choose **Business**: Kind lists only Business capability, Business process, Business service, Organization unit and Role, with Business capability chosen. **Technology** is not asked for when you edit a business block.
- [ ] **3. Back again.** Change the domain from Business to Application: Kind goes back to the style's first kind and Technology reappears. A kind such as Database stays when you move between non-business domains.
- [ ] **4. Save and reopen.** Add a business process that is **New** with a note on what changes. It shows in the list, and reopening it keeps domain, kind and state. Add a dependency between it and an application block.
- [ ] **5. Gap analysis.** The business block is listed under **Business**, which is the first group, above Application, Data and Technology. The Baseline and Target filters treat it as any other block.
- [ ] **6. Roadmap.** A work package can cover the business gap, and the Roadmap's gap-coverage check counts it.
- [ ] **7. ADM.** The B row reads "N business blocks · N gaps" and its **Open** goes to the building blocks; clicking B in the diagram shows the same line. G and H still say "Not covered yet". The note about blocks with no domain says "none of B, C or D".
- [ ] **8. Report.** Export a report: the gap analysis lists the business block with the domain Business.
- [ ] **9. Format number.** Open `architect.json` of the project before step 4: it said `"schemaVersion": 1`. After saving a business block it says `2`. In the copy kept at format 1, save only application, data or technology blocks, and it stays `1`.
- [ ] **10. Older versions.** (Optional) Open a project at format 2 in plugin version 0.40.0: it opens with the newer-format warning and refuses edits, and the business block is untouched.
- [ ] **11. Help.** The (?) beside Domain and Kind mention business.
- [ ] **12. Appearance.** Check the dialog in the light and dark themes.
