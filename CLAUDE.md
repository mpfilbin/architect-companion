# Architect Companion: notes for Claude

## Versioning

Assume every change bumps the plugin version unless the user says otherwise. Make the bump on the branch you are working on, as its own `chore: update version to X.Y.Z` commit, so it ships in the same PR.

- **New feature:** bump the **minor** version (e.g. 0.1.3 → 0.2.0).
- **Dependency upgrades** (e.g. Dependabot): bump the **patch** version, typically.
- Anything else: use judgment (a bug fix is normally a patch), and say which level you chose.

`npm run release <patch|minor|major>` does the whole bump: it updates `package.json`, `package-lock.json`, `manifest.json` and (when needed) `versions.json`, then commits with a fixed message. If the session requires commit attribution trailers, run the script's steps by hand instead (`npm version <level> --no-git-tag-version`, `node version-bump.mjs`, `npm install`, then commit with the trailers) or amend the commit it made before pushing.

Merging a `manifest.json` change to `master` publishes a GitHub release automatically (see `.github/workflows/release.yml`), so the bump is what triggers a release.

## Before pushing

`npm run check:svelte` type-checks the `.svelte` files, which `tsc` does not read. It runs `svelte-check` from `tools/svelte-check`, a separate package with its own TypeScript 6 (svelte-check cannot use the plugin's TypeScript 7), and fails on warnings too. Don't run `npx svelte-check`: it brings its own copy of Svelte, whose types clash with the plugin's and give false errors.

```bash
npm run typecheck
npm run check:svelte
npm test
```

`npm run test:e2e` runs the end-to-end specs in a second, isolated Obsidian (local only, not in CI; see `docs/testing/e2e.md`). Run it before pushing a change that touches the UI.
