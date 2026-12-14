---
"@cloudflare/kumo": minor
---

Install the Artifacts repository browser with `kumo add Artifacts`. Provide the eight read operations together for repository and file search, previews, branch navigation and commit history with direct links. Supply action callbacks to allow writes. The file loader also handles READMEs. Navigation works with any router. `kumo add` now installs every source file of a block with more than one file.

Use `repos` to list and search accessible repositories. Filter before pagination and return only matching rows. Clearing search restores the original list and pagination.

Opening a repository focuses its heading. History loads on the Commits tab. The picker lists branches and tags by name and marks the default branch. The compact branch button expands to show the selected ref on Commits, filling the toolbar on phones, and shrinks back on Files. File details, Copy path and Download share the menu beside search. Preview and Code appear immediately before search at 768 px and above. Below 768 px the menu offers only the other view, using the repository action sheet on phones.

The repository list uses Kumo buttons for creation and import. Below 640 px, repository and history rows hide dates and the file dropdown replaces breadcrumbs. At 640 px the sidebar button and breadcrumbs remain available. Branch names and file paths shorten in the middle. Markdown wraps long words. Source files over 1 MiB show their size and line count with View raw and Download actions. View raw opens the complete file as plain text in a new tab. Code uses Kumo’s Shiki renderer for supported file types in light and dark mode. Unknown formats and expanded files over 5,000 lines use numbered plain text.

Commit history and details show rounded-square avatars for everyone, with initials when a photo is unavailable. Agents have a visible “· Agent” label beside their name at every width.

On phones the list keeps namespace tags visible and the repository header shows just the repository name. Token rows lead with the public ID and status, with access and expiration underneath. Token actions open a sheet with the ID and repository before confirming revocation. Clone explains the requested access level. Delete shows a single copyable name and asks for the same value, including the namespace when configured.

Repository actions and file downloads follow the selected namespace and revision. Below 640 px the file button shows only the filename. Long filenames shorten in the middle, reserving room for the extension in the toolbar, file tree and file lists. From 640 px up to 768 px, the file tree starts closed. At 768 px and above, the picker shows the branch name beside the secondary sidebar button and paths deeper than two folders group the parent folders in a popover. The sidebar, mobile file picker and finder share the full path index. If the index fails, users can still browse folders and search up to 256 folders while they retry. The CLI accepts case-insensitive block names, shows imports relative to `src/App.tsx` and documents block props and runnable Artifacts examples.

LayerDialog now adjusts its mobile sizing, close control and spacing to accommodate phone safe areas.
