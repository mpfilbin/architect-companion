# Baseline, target and gap analysis: manual checks

Build and install into a test vault, reload the plugin and open a project that has a primary style and a few building blocks.

- [ ] **1. Nothing changes by default.** Existing blocks all read as retained: no state badge in the **Building blocks** tab, and the Architecture tile on the Overview shows no gap count. **Gap analysis** is the third tab (Styles, Building blocks, Gap analysis, Compare) and says there are no gaps.
- [ ] **2. Block dialog.** **Add block** and **Edit** show **Domain** and **State** (default Retained). **What changes** appears only once the state is Changed, Retired or New, and hides again for Retained. Save with a domain, a state and a note, and `architecture/system.json` holds `state`, `domain` and `change` on the block.
- [ ] **3. Badges and filter.** Rows show a domain badge and a state badge (none for Retained). **Baseline** hides new blocks, **Target** hides retired ones, **All** shows everything.
- [ ] **4. Style today.** On **Gap analysis**, choose a style for **Style today**. The target style is the one chosen as primary, or "Not chosen". `baselineStyleId` is written, and choosing "Not recorded" clears it.
- [ ] **5. Gap table.** Blocks that are not retained are listed under Application, Data, Technology and No domain (empty groups are left out), with ✓ or – for Baseline and Target, a state badge and what changes. Counts per state sit above the table. Clicking a row opens the block's dialog, and changing a block to Retained removes it from the table.
- [ ] **6. Needs attention.** A changed, retired or new block with no note shows "N building blocks change without saying how"; a target block that depends on a retired block shows "N target blocks depend on a retired block". Both open the **Gap analysis** tab, and both clear once fixed.
- [ ] **7. Overview.** The Architecture tile reads, for example, "Microservices · 3 gaps".
- [ ] **8. Report.** With gaps, the exported note and PDF have a "Gap analysis" section after "Building blocks", with the styles, the counts and the table. With every block retained there is none.
- [ ] **9. Older data.** A project from before this release opens unchanged. Edit `system.json` to give a block `"state": "paused"`: it reads as retained and is rewritten as such on the next save, and other unknown fields on the block survive.
- [ ] **10. Appearance.** Check both tabs and the block dialog in the light and dark themes and in a narrow pane.
