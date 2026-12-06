# Required fields: manual checks

Build and install into a test vault, reload the plugin and open a project. In each place below, a required field has a **red border** while it is empty (or only spaces) and loses it as soon as it has a value. Check that it also shows the red border when the field has focus, and that optional fields never turn red.

- [ ] **1. Editors.** Add a new item in each of these and look at the field named: **Roadmap → work package** (Name), **Vision → Stakeholders** (Name), **Requirements** (Statement), **Risks** (Name), **Principles** (Name and Statement), **Decisions** (Title), **Governance → Compliance reviews** (Name) and **Change requests** (Name). Each starts red, goes plain when you type, and goes red again if you clear it.
- [ ] **2. Existing items.** Open an existing item of each kind: its required fields are plain. Clear one: it turns red. Type again: plain.
- [ ] **3. Dialogs.** Open each of these and check the Name field the same way: **New project**, **Project details** (starts plain, with the name filled in), **Make Architect project…** (starts plain), **New folder**, **New diagram**, **New sketch**, **New note**, **Add building block** and **Edit building block**, **Add transition** and **Edit transition**, and the stencil name and group dialogs (save a stencil, rename one, add a stencil group).
- [ ] **4. Add characteristic.** The search box is red until a full characteristic name is typed or chosen from the list, goes plain when one is, and goes red again when you press the clear (x) button.
- [ ] **5. Sketch layers.** Double-click a layer's name in the Layers panel and delete all its text: the box turns red; type a name and it is plain.
- [ ] **6. Not on optional fields.** Description, Owner, Notes, Group, Source, Reviewer and similar fields never turn red.
- [ ] **7. Both themes.** Check the border is clearly red, and the focus ring too, in the light and dark themes and with a community theme if you use one.
- [ ] **8. No messages.** The editors no longer show "… is required" text under an empty field (the red border is the only cue). The disabled Save buttons and the error notice a dialog shows when you submit it empty ("Project name is required") are unchanged.
- [ ] **9. Values that must be valid.** Each of these is red while its value would be refused and plain once it would be accepted:
  - **New folder → Name:** red for `a/b`, `a:b`, `#tag`, `.hidden`, `trailing.` and spaces only. `exports` is red at the top level only: pick another folder in **Inside** and it goes plain, pick the top level again and it is red.
  - **New note → Name:** red when only characters a file name cannot have are typed (`/:*`), or the name starts with a dot.
  - **Save as stencil / Rename stencil / Rename group → Name**, and **Group**: red when blank or over 80 characters. In the group dialog, choosing an **Existing group** makes **Group** plain.
  - **Settings → Kroki server:** plain when empty or an `http://` or `https://` address, red for `kroki.io` or `ftp://…`. Save still works as before.
  - **Settings → Stencil folder:** red when blank, starting with `/`, or with a part that starts with a dot.
  - **Dates** (decision date, vision approved on, review date, raised on) use the browser's date picker, which only accepts a real date or nothing, so they need no red state.
- [ ] **10. Required in certain cases.** Each is red, and Save (or Add) is off, until filled in:
  - **Building block → What changes:** appears when the state is changed, retired or new. Switching the state back to Retained hides it and turns Add/Save back on. The Name must also be filled in for Add/Save to work.
  - **Vision → Approved by:** red once the status is Approved. Changing the status back to Draft clears it.
  - **Governance → Compliance review → Outcome:** red once the status is Done and the outcome is Not assessed. The orange "choose an outcome" box is gone.
  - **Compliance review → Departure:** red once the status is Done and the outcome is Departure. It is not required for a Non-compliant outcome.
  - An existing review, vision or block that already breaks one of these opens with the field red and Save off until it is fixed.
