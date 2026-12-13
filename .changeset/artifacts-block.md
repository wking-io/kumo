---
"@cloudflare/kumo": minor
---

Add the Artifacts block (`kumo add Artifacts`): a repository browser for Cloudflare Artifacts with a repository list, create and import, files, finder, file view, commits, tokens and a clone menu. Spread async loaders directly onto the browser, supply action callbacks to enable writes and edit the installed JSX to customize the layout. The file loader also handles READMEs. Navigation works with any router. `kumo add` now installs every source file of a block with more than one file.

Opening a repository focuses its heading. History loads on the Commits tab. The compact branch button expands to show the selected ref on Commits, filling the toolbar on phones, and shrinks back on Files. File details, Copy path and Download share the menu beside search. Preview and Code appear immediately before search at 768 px and above. Below 768 px the menu offers only the other view, using the repository action sheet on phones.

The repository list uses Kumo buttons for creation and import. Below 640 px, repository and history rows hide dates and the file dropdown replaces breadcrumbs. At 640 px the sidebar button and breadcrumbs remain available even with only a folder loader. Branch names and file paths shorten in the middle. Markdown wraps long words and the large-file prompt preserves the 5,000-line limit.

On phones the namespace appears above the repository name. Token rows lead with the public ID and status, with access and expiration underneath. Token actions open a sheet with the ID and repository before confirming revocation. Clone explains the requested access level. Delete shows a single copyable name and asks for the same value, including the namespace when configured.

Repository actions and file downloads follow the selected namespace and revision. Below 640 px the file button shows only the filename. Long filenames shorten in the middle, reserving room for the extension in the toolbar, file tree and file lists. From 640 px up to 768 px, the file tree starts closed. At 768 px and above, the picker shows the branch name beside the secondary sidebar button and paths deeper than two folders group the parent folders in a popover. If the file index fails, the sidebar keeps the current folder browsable without moving the README or open file. The CLI accepts case-insensitive block names, shows imports relative to `src/App.tsx` and documents block props and runnable Artifacts examples.

LayerDialog now adjusts its mobile sizing, close control and spacing to accommodate phone safe areas.
