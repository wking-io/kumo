---
"@cloudflare/kumo": minor
---

Add the Artifacts block (`kumo add Artifacts`): a repository browser for Cloudflare Artifacts with a repository list, create and import, files, finder, file view, commits, tokens and a clone menu. Spread async loaders directly onto the browser, supply action callbacks to enable writes and edit the installed JSX to customize the layout. The file loader also handles READMEs. Navigation works with any router. `kumo add` now installs every source file of a block with more than one file.

Supply `searchRepos` to search across repository pages. Load more appears in search results only when more matches exist. Without this loader, the filter checks the rows already loaded. Clearing search restores the original list and pagination.

Opening a repository focuses its heading. History loads on the Commits tab. The compact branch button expands to show the selected ref on Commits, filling the toolbar on phones, and shrinks back on Files. File details, Copy path and Download share the menu beside search. Preview and Code appear immediately before search at 768 px and above. Below 768 px the menu offers only the other view, using the repository action sheet on phones.

The repository list uses Kumo buttons for creation and import. Below 640 px, repository and history rows hide dates and the file dropdown replaces breadcrumbs. At 640 px the sidebar button and breadcrumbs remain available. Branch names and file paths shorten in the middle. Markdown wraps long words. Source files over 1 MiB show their size and line count with View raw and Download actions. View raw opens the complete file as plain text in a new tab. Code uses Kumo’s Shiki renderer for supported file types in light and dark mode. Unknown formats and expanded files over 5,000 lines use numbered plain text.

Commit history and details show rounded-square avatars for everyone, with initials when a photo is unavailable. Agents have a visible “· Agent” label beside their name at every width.

On phones the namespace appears above the repository name. Token rows lead with the public ID and status, with access and expiration underneath. Token actions open a sheet with the ID and repository before confirming revocation. Clone explains the requested access level. Delete shows a single copyable name and asks for the same value, including the namespace when configured.

Repository actions and file downloads follow the selected namespace and revision. Below 640 px the file button shows only the filename. Long filenames shorten in the middle, reserving room for the extension in the toolbar, file tree and file lists. From 640 px up to 768 px, the file tree starts closed. At 768 px and above, the picker shows the branch name beside the secondary sidebar button and paths deeper than two folders group the parent folders in a popover. The sidebar, mobile file picker, search and README controls work with either a full file list or on-demand folders. If the file list fails, the browser can keep using folder requests while you retry. For repositories with more than 256 folders, supply `paths` for complete search. The CLI accepts case-insensitive block names, shows imports relative to `src/App.tsx` and documents block props and runnable Artifacts examples.

LayerDialog now adjusts its mobile sizing, close control and spacing to accommodate phone safe areas.
