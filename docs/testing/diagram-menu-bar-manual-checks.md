# Diagram editor menu bar: manual checks

Build and install into a test vault, reload the plugin, and open a diagram in **Diagrams**.

- [ ] **1. Layout.** Under the diagram's title row (back arrow, title, type) there is a slim bar with **Diagram ▾** and **Tools ▾**. The title row has no Validate, Export or Delete buttons any more.
- [ ] **2. Diagram menu.** Click **Diagram**: a menu opens right under the button with **Export…**, a divider and **Delete diagram…** (in the warning colour). **Export…** opens the Export diagram dialog as before; **Delete diagram…** asks "Delete this diagram?" and removes the file only after you confirm.
- [ ] **3. Tools menu.** It holds **Validate** and **Format**, separately.
  - **Validate** checks the source and shows the result above the editor ("Valid.", or the error), and never changes the source. While it runs the bar says "Validating…" at its right and the entry is greyed out if you open the menu again.
  - **Format** lays the source out at once ("Source formatted." or "Already formatted."), also with Kroki off and on source that has an error, and ⌘/Ctrl-Z undoes it. With Kroki on and valid source, it briefly shows "Validating…" while it checks that the new layout still renders; if the layout would break the diagram it keeps your source and says "Formatting was skipped because it would have broken the source." On a ditaa diagram it says "This diagram type is not reformatted."
- [ ] **4. Open state.** The button whose menu is open stays highlighted until the menu closes (Escape or a click elsewhere).
- [ ] **5. Keyboard.** Tab to **Diagram**; Enter or Space opens its menu and the arrow keys move through it; Escape closes it and focus returns to the bar. Left and Right arrows move between **Diagram** and **Tools**.
- [ ] **6. Themes.** The bar, its hover highlight and the menus look right in the light and dark themes.
- [ ] **7. Other modules.** Sketches and the other editors still have their own buttons, unchanged.
- [ ] **8. View menu.** The bar is **Diagram, View, Tools**. **View** lists **Editor beside diagram** and **Editor below diagram**, with a tick on the one in use.
  - Choose **below**: the diagram moves to the top and the source editor to the bottom, each about half the height, with the source's text, cursor and undo history kept as they were.
  - Choose **beside**: the source goes back to the left of the diagram.
  - Open another diagram, and another project, and restart Obsidian: the choice is still the one you made.
  - The diagram preview, zoom (Kroki and Mermaid) still fill their half in both layouts, and a long source or a tall diagram scrolls inside its own half.
  - Try it in a narrow window, and with the file list collapsed.
- [ ] **9. Resizing.** Between the source and the diagram there is a thin divider (a line that turns the accent colour on hover or focus, with a resize cursor).
  - Drag it: the source and the diagram trade room as you go, in both **beside** (left and right) and **below** (up and down) layouts. It stops before either side disappears (about 15% at the least).
  - Let go, open another diagram, and restart Obsidian: the size is kept, and **beside** and **below** each keep their own.
  - Tab to the divider: the arrow keys move it (Left and Right beside; Up and Down below, where up gives the source more), Home and End go to the least and the most, and a double-click puts it back in the middle.
  - Text selection in the source does not start while you drag, and the drag does not get stuck if the pointer leaves the window.
- [ ] **10. The diagram fills its room.** (Zooming a Kroki diagram for the first time keeps it centred: a tall diagram in a wide pane grows from its middle and does not jump to the left edge, and a wide one does not jump to the top.) For a Mermaid diagram and for a Kroki one (PlantUML, Graphviz …):
  - while you drag the divider, the rendered diagram grows and shrinks with its space, staying in proportion and uncropped, and a small diagram is enlarged to fill it;
  - after zooming a Kroki diagram (buttons, double-click, ⌘/Ctrl-scroll), resizing resets it to fitted; zoom and pan still work from there, and the zoom buttons and the reset button behave as before;
  - Mermaid's zoom and pan controls (the plugin's own, the same as Kroki's, at any diagram size) show and work, and are not cut off.
  Try a tall diagram and a wide one in both layouts.

## Source editor and errors

- [ ] **Find and replace.** Click in the source and press ⌘/Ctrl-F: a find bar opens at the top of the editor, in the theme's colours (check light and dark). Matches are highlighted; Enter goes to the next; the replace field and **replace**/**replace all** work and can be undone. Escape closes it and the cursor stays in the source. Obsidian's own search does not open instead.
- [ ] **Comments.** In a Mermaid diagram, put the cursor on a line and press ⌘/Ctrl-/: `%% ` is added at its start; press it again: it is gone. Select several lines: they are commented together. In PlantUML the marker is `'`, in Graphviz and Structurizr `//`, in D2 `#`, in BPMN `<!-- … -->`. In ditaa nothing happens.
- [ ] **Closing brackets.** Type `(`, `[`, `{` and `"`: each gets its closing partner after the cursor; typing the closing one steps over it; Backspace right after the opening one removes both. A single quote `'` is not doubled (it starts a PlantUML comment).
- [ ] **Error line.** In a PlantUML diagram (Kroki on), break line 3 (for example `this is wrong ][`). After the preview updates: line 3 is underlined in red with its line number in red, the last good picture stays, faded, under the error, and the error has **Go to line 3**. Scroll the source away, click it: the cursor is at the start of line 3, in view, and you can type at once. Add a line above it: the mark moves down with it. Fix the line: the mark, the error and the fading go.
- [ ] **Other tools.** Do the same with Graphviz (`a -> -> b`), D2 (`shape: nope`) and Mermaid (`A-->` on its own): each marks the right line. A Mermaid error keeps the last drawing instead of Obsidian's red error box, and Mermaid's own zoom and pan still work on the drawing. An error that names no line (an empty Structurizr workspace) shows no button and marks nothing.
- [ ] **Validate.** With a broken line, **Tools → Validate**: the result above the editor has **Go to line N**, which works the same, and the line is marked. An error without a line leaves the preview's mark alone; **Valid.** clears it.
- [ ] **Autocomplete.** In a Mermaid flowchart with nodes `api` and `apiGateway`, start a new line and type `ap`: a list opens under the cursor (not elsewhere in the window), with `api` and `apiGateway` first and keywords after. Arrow keys move, Enter takes one, Escape closes it. Ctrl-Space opens it with nothing typed. Typing in a `%%` comment or inside `"…"` opens nothing. In PlantUML, `parti` offers `participant`; in C4, `Cont` offers `Container`. Check the list in light and dark themes. In a ditaa diagram, no list opens.
- [ ] **Folding.** In a Graphviz `digraph { … }` over several lines, the first line has a fold arrow in the gutter (between the line numbers and the text); click it: the block folds to `…`, and clicking that (or the arrow) unfolds it. In an indented Mermaid sequence, a `loop` line folds its indented lines. Try Ctrl-Shift-[ and Ctrl-Shift-] (⌘⌥[ and ⌘⌥] on macOS) on a foldable line; if Obsidian takes them, note it.
- [ ] **Current line.** The line with the cursor is shaded and its number brighter while the editor has focus; click elsewhere: the shading goes.
- [ ] **Copy image.** **Diagram → Copy image** says "Diagram copied as an image"; paste into another app (a chat, a mail, a slide): the diagram appears on white. **Copy SVG** pastes SVG markup as text. Right-click the drawn diagram: the same two entries; right-click before anything is drawn, or with Kroki off: no menu. Try a Mermaid diagram, a PlantUML one and a D2 one (which Kroki cannot export as PNG). With Kroki off, copying a PlantUML diagram says why it could not.
