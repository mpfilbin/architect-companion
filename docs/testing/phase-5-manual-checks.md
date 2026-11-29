# Phase 5 manual checks

Run these in real Obsidian (desktop) before merging. Automated tests never load real tldraw or React, and cannot cover the network panel, theming or hotkeys.

Obsidian version: ____________

`main.js` size (`ls -l main.js`; Task 9 recorded about 5.9 MB): ____________

- [ ] **1. Existing files.** Open `.tldr` files created by the app (copy one from the app's projects folder if available) into a project's `sketches/` folder. They render.
- [ ] **2. Autosave.** Draw. The file on disk is written within about 1 s. Close the sketch and reopen it: the drawing is there.
- [ ] **3. Theme.** Switch between light and dark themes while a sketch is open. The canvas follows.
- [ ] **4. Hotkeys.** With the canvas focused, Obsidian hotkeys (command palette, switch tab) still work. Record whether keydown filtering is needed (spec §5.5): ____________
- [ ] **5. Export.** Export SVG, "PNG (white background)" and "PNG (transparent)". The files appear in `sketches/exports/` (`<fileName>.svg`, `<fileName>.png`, `<fileName>.transparent.png`) and open.
- [x] **6. No network.** Open DevTools, Network tab, clear it. Open a sketch, draw, paste a URL, paste an image. Confirm there are **no requests**, and in particular **no request to `cdn.tldraw.com`, including `watermark-track.svg`**. **Passed 2026-11-29 (v0.6.4).**
- [x] **7. Window protocol.** In the DevTools console of the Obsidian window, run `location.protocol` and record the result: ____________. Confirm it is not `https:` or `vscode-webview:` (tldraw's tracking call, which the bundle guard allows one `cdn.tldraw.com` string for, only runs on those; threat model C-15). **Passed 2026-11-29 (v0.6.4).** Not `https:`.
- [ ] **8. URL paste.** Paste a URL onto the canvas. It becomes a text shape, not a bookmark card.
- [ ] **9. Unreadable file.** Corrupt a `.tldr` file by hand and open it. You see a blank canvas plus "This sketch file could not be opened. A blank canvas is shown instead." Draw: it asks "Replace this sketch?". Decline: "Changes to this sketch aren't being saved." appears with **Save anyway**, which replaces the file.
- [ ] **10. Disk conflict.** Edit the `.tldr` on disk while drawing. The "This sketch changed on disk while you were editing." banner appears.
- [ ] **11. Load time.** Note the plugin's startup feel with the larger bundle: ____________
- [ ] **12. Unload cleanup.** Disable the plugin while a sketch is open. No `<style id="ac-tldraw-css">` remains (DevTools, Elements).
- [ ] **13. Watermark.** The tldraw watermark is visible. Record this for the licence decision (spec §12.1): ____________
- [x] **14. Crafted file.** Open a crafted `.tldr` containing an embed shape (for example a YouTube URL), an image asset whose `src` is a remote `https://` URL, and a bookmark whose asset has remote `image` and `favicon` URLs. With DevTools, Network tab, cleared first: nothing loads (the embed shows as a link-only card, the image as a placeholder, the bookmark without picture or favicon) and there are **no requests**. Draw a stroke, then confirm the saved file no longer contains the remote URLs (expected). **Passed 2026-11-29 (v0.6.4).**
- [x] **15. No embed dialog.** With the canvas focused, press cmd+i (macOS) or ctrl+i (Windows/Linux), and look in the tldraw main menu: no "Insert embed…" dialog or item. **Passed 2026-11-29 (v0.6.4).**
