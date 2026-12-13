---
"@cloudflare/kumo": minor
---

Add the Artifacts block (`kumo add Artifacts`): a repository browser for Cloudflare Artifacts with a repository list, create and import, files, finder, file view, commits, tokens and a clone menu. Spread async loaders directly onto the browser, supply action callbacks to enable writes and edit the installed JSX to customize the layout. The file loader also handles READMEs. Navigation works with any router. `kumo add` now installs every source file of a block with more than one file.

Repository actions and file downloads follow the selected namespace and revision. The browser adapts to narrow containers. If the file index fails, the sidebar keeps the current folder browsable without moving the README or open file. The CLI accepts case-insensitive block names, shows imports relative to `src/App.tsx` and documents block props and runnable Artifacts examples.

LayerDialog now adjusts its mobile sizing, close control and spacing to accommodate phone safe areas.
