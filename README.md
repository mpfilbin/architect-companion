# Architect Companion

An Obsidian plugin. Desktop-only; makes no network requests.

## Features

- An **Architect Companion** view, opened from the left ribbon icon or the **Architect Companion: Open view** command, docked in the right sidebar.

## Settings

None yet.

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
