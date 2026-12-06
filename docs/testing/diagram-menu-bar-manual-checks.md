# Diagram editor menu bar: manual checks

Build and install into a test vault, reload the plugin, and open a diagram in **Diagrams**.

- [ ] **1. Layout.** Under the diagram's title row (back arrow, title, type) there is a slim bar with **Diagram ▾** and **Tools ▾**. The title row has no Validate, Export or Delete buttons any more.
- [ ] **2. Diagram menu.** Click **Diagram**: a menu opens right under the button with **Export…**, a divider and **Delete diagram…** (in the warning colour). **Export…** opens the Export diagram dialog as before; **Delete diagram…** asks "Delete this diagram?" and removes the file only after you confirm.
- [ ] **3. Tools menu.** It holds **Validate** and **Format**, separately.
  - **Validate** checks the source and shows the result above the editor ("Valid.", or the error), and never changes the source. While it runs the bar says "Validating…" at its right and the entry is greyed out if you open the menu again.
  - **Format** lays the source out at once ("Source formatted." or "Already formatted."), also with Kroki off and on source that has an error, and ⌘/Ctrl-Z undoes it. On a ditaa diagram it says "This diagram type is not reformatted."
- [ ] **4. Open state.** The button whose menu is open stays highlighted until the menu closes (Escape or a click elsewhere).
- [ ] **5. Keyboard.** Tab to **Diagram**; Enter or Space opens its menu and the arrow keys move through it; Escape closes it and focus returns to the bar. Left and Right arrows move between **Diagram** and **Tools**.
- [ ] **6. Themes.** The bar, its hover highlight and the menus look right in the light and dark themes.
- [ ] **7. Other modules.** Sketches and the other editors still have their own buttons, unchanged.
