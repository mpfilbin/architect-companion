# Architect Companion — Threat Model

| | |
|---|---|
| **Version reviewed** | `architect-companion` 0.1.0 (empty scaffold) |
| **Status** | Skeleton. Fill in sections 2–10 once real features land (for example, after the port of the existing React app). |

---

## 1. How to use this document

### 1.1 Purpose

Records what could go wrong, what was demonstrated, what already protects the user, and what to fix first. Read it **before** changing anything in the table below.

### 1.2 When you must update it

Re-read the document, and update it if the change matches a row, in the same PR.

| Change type | Why it triggers a re-read |
|---|---|
| New or changed DOM/HTML sink (`innerHTML`, `{@html}`, `insertAdjacentHTML`, `srcdoc`, `MarkdownRenderer` output copied elsewhere) | The plugin runs un-sandboxed in the Obsidian renderer |
| New outbound network request, `fetch`, `requestUrl`, WebSocket, image/link prefetch | Today the plugin has none |
| New file-system capability: any `vault.create/modify/process/rename/delete`, `adapter.*`, `fs`, native file dialog, drag-and-drop import | Paths and contents come from notes or the user |
| New text transform, regex or parser over note content, selection or settings | Super-linear time on hostile notes |
| New persisted data (`saveData`, new keys in `data.json`, files in the vault) | Settings read from disk must be validated |
| New launch/open capability: `executeCommandById`, `window.open`, `shell.openExternal`, URL/protocol handlers | Commands and URLs can come from untrusted text |
| New interpolation of strings into YAML, Markdown syntax, `style=` or HTML | Injection into the note or an exported file |
| Any change to `.github/workflows/*`, `esbuild.config.mjs`, release scripts, `dependabot.yml`, branch rules | Build/release boundary |
| New dependency, or an upgrade that adds install scripts, native code, or something that ends up in `main.js` | Supply chain |
| Relaxing or removing any control in section 6 | Controls are listed because something relies on them |
| Adding mobile support (`isDesktopOnly` → false) or any Node/Electron API use | Different privilege and storage model |

Add one line to every PR description: `Threat model: no impact` or `Threat model: updated (IDs)`. After a change that matches the table, re-run the PoC registry (section 9) against the new commit and append a row to section 11.

## 2. System overview

_TODO._

## 3. STRIDE matrix

_TODO._

## 4. Findings

None recorded yet.

## 5. Full register

_TODO._

## 6. Existing controls inventory

- Desktop-only (`isDesktopOnly: true`); no Node or Electron APIs are used.
- No outbound network requests.
- Settings from `data.json` are merged over defaults (`src/settings.ts`).

## 7. Security invariants

_TODO: list invariants and the regression tests that enforce them._

## 8. Recommendations

_TODO._

## 9. PoC registry

None yet.

## 10. Claims register

_TODO._

## 11. Review log (append-only)

| Date | Commit | Reviewer | Summary |
|---|---|---|---|
| 2026-11-28 | (initial) | — | Skeleton created with the empty plugin scaffold. |
