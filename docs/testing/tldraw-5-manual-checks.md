# tldraw 5 upgrade manual checks

Run these in real Obsidian (desktop) before merging. Back up a project's `sketches/` folder and the stencil folder first: files saved by tldraw 5 cannot be opened by earlier plugin versions.

Obsidian version: ____________

- [ ] **1. License.** With your key saved under Settings → Architect Companion → Sketches, open a sketch and wait 15 seconds. The canvas stays, and no license message appears. The console shows no tldraw license error.
- [ ] **2. No key.** Clear the key and open a sketch. After a few seconds the canvas is hidden and the "no valid license key" message appears. The file on disk is unchanged. Restore the key.
- [ ] **3. Opening writes nothing.** Open a sketch saved by 0.28.0 and close it without editing. Its modification time does not change.
- [ ] **4. Old files and stencils.** Old sketches render as before. Stencils saved by 0.28.0 (pictures and editable shapes) still place.
- [ ] **5. Network.** DevTools, Network tab, cleared. Open a sketch, draw, paste a URL and an image. The only remote request allowed is `watermark-track.svg` on `cdn.tldraw.com`. Record its full URL: ____________
- [ ] **6. Crafted file and embeds.** Repeat checks 14 and 15 of `phase-5-manual-checks.md`.
- [ ] **7. Export and report.** Export SVG and both PNGs, and the report as Markdown and PDF. Sketches appear with the same margin as before.
- [ ] **8. Theme.** Switch between light and dark with a sketch open. The canvas follows.
- [ ] **9. Hotkeys.** With the canvas focused, cmd+p still opens Obsidian's command palette. cmd+k now opens tldraw's command palette: confirm it offers no embed action. cmd+g groups and ungroups.
