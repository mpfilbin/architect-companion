# Architect Companion

An Obsidian plugin. Desktop-only; makes no network requests.

## Features

Architect Companion is a workspace for software architects. A **project** is any vault folder containing an `architect.json` file, in the same format as the standalone Architect Companion app, so existing project folders can be copied into a vault and opened directly.

- **Workspace view**: one tab per project, with the module navigation on the left. It reopens on the same project and module after a restart.
- **Projects**: create a new project, turn an existing folder into one, or open any project found in the vault. Recent projects are remembered.
- **Overview**: project details, a "Needs attention" list (unacceptable risks, missing style, unmeasured driving characteristics, broken decision links, vague requirements, stale proposals), counts for every module and recent decisions.
- **Decisions (ADRs)**: list with status filter and search; a structured editor (title, status, date, supersedes, tags, Context, Decision, Consequences, Alternatives, Compliance, Notes); automatic numbering; superseding marks the older decision; "Open as note" and "Reveal in file explorer". ADRs are ordinary Markdown notes in `decisions/`. Editing them as notes is fine: extra sections and properties are kept when the form saves, and the form notices external edits.

Architecture, Risks, Quality, Requirements, Diagrams and Sketches are coming in later versions; their navigation entries are shown but disabled.

### Commands

| Command | What it does |
| --- | --- |
| Open workspace | Shows the Architect Companion tab (or opens one on the welcome screen). |
| Open project… | Picks a project in this vault and opens it. |

Right-clicking a folder in the file explorer offers **Open as Architect project** or **Make Architect project…**.

### Project folder layout

```
<Project>/
  architect.json
  architecture/system.json
  decisions/0001-<slug>.md
  quality/characteristics.json
  requirements/requirements.json
  risks/risks.json
  diagrams/
  sketches/
```

## Settings

| Setting | What it does |
| --- | --- |
| Recent projects → Clear | Forgets the recent projects list (does not touch any files). |

## Installation (from source)

```bash
npm install
./scripts/install.sh ~/path/to/vault        # macOS / Linux
.\scripts\install.ps1 C:\path\to\vault      # Windows
```

Then in Obsidian: **Settings → Community plugins**, reload, and enable **Architect Companion**. Remove it again with `scripts/uninstall.sh` / `scripts/uninstall.ps1`.

## Development

Uses the Node version in `.nvmrc` (24).

| Command | What it does |
| --- | --- |
| `npm run dev` | Rebuilds `main.js` on change |
| `npm run build` | Type-checks and builds a production `main.js` |
| `npm run typecheck` | Type-checks only |
| `npm test` | Runs the Vitest suite |
| `npm run test:coverage` | Runs tests with a coverage report |
| `npm run release -- <major\|minor\|patch>` | Bumps the version everywhere and commits |

Stack: TypeScript, Svelte 5, esbuild, Vitest (jsdom). See `AGENTS.md` for contribution, versioning and release rules.

## License

MIT. See `LICENSE.md`.
