# Migration progress view

A live view of the ports-and-adapters migration, for watching beside the terminal. The words are in `parts.json`;
every number (boundary violations, `ProjectStore.ts` size, ports, adapters, storage files) is read from git at each
merged PR by `build.mjs`, so it cannot drift from the code.

## After each merged part

1. Add an entry to `parts` in `parts.json` (phase, part, PR number, version, date, title, `what`, `impact`, and
   `tests` if known). Set `areas` for a Phase 5 service area. Update `phases[].status` when a phase starts or ends.
2. Set `inProgress` (`{ "title": "...", "area": "kroki" }`) when starting the next part, or `null`.
3. Build and present, in the IDE's files folder (`air-ide whoami` names it):

```sh
node docs/superpowers/progress/build.mjs <files-folder>
air-ide ui present --view <viewId> --file <files-folder>/update.json   # refresh the open view
air-ide ui present --title 'Architecture migration progress' --file <files-folder>/view.json   # or open it afresh
```

`update.json` replaces the data only, and leaves the tab the reader is on alone. `view.json` is the whole view.

## In a browser

`build.mjs` also writes `progress.html`, the same page as one self-contained file (no scripts, no network; light and dark follow the browser). To watch it without any rebuild step:

```sh
node docs/superpowers/progress/serve.mjs        # then open http://localhost:4173
```

The server listens on `127.0.0.1` only, rebuilds from `parts.json` and git on each visit (at most every 10 seconds) and refreshes the page every minute. Pass a port to change it: `serve.mjs 5000`.
