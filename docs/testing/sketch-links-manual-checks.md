# Sketch links: manual checks

Covers the trusted link protocols in `SketchCanvas.tsx` (threat model C-15). Install the build into a dev vault first.

- [ ] **1. Web links open.** In a sketch, give a shape the link `https://example.com` (select it, **Edit link** from the shape's menu). Click the link icon on the shape: the page opens in the browser with no question.
- [ ] **2. Mail links open.** The same with `mailto:someone@example.com`: the mail client opens with no question.
- [ ] **3. Other links ask first.** Give a shape the link `obsidian://open` (or `vscode://file/x`). Click the link icon: tldraw asks you to confirm before opening it, and **Cancel** opens nothing.
- [ ] **4. A crafted file cannot launch an app link.** Close the sketch, edit its `.tldr` file so a shape has `"url": "obsidian://open"`, and open the sketch again. Clicking the link asks first, as in check 3.
- [ ] **5. After a tldraw upgrade,** repeat checks 1 to 4: the defaults change between releases.
