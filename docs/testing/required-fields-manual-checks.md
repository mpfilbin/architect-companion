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
