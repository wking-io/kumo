# Artifacts defaults

The CLI copies the browser into the application. Keep one complete read path.
For a different layout or a smaller feature set, edit the copied source.

## Read contract

- One repository reader handles an empty query and full search. Match across
  the authorized scope before paging. Preserve the list while a search runs.
- Use folder entries for metadata and a complete path index for file search.
  The sidebar, folder list, mobile picker and finder open the same file at
  the current revision. Show more results in groups of 50.
- Resolve branches from metadata and refs. A null default branch confirms
  an empty repository. Offer Clone there only with permission and a usable
  remote. Never issue a token until the viewer asks for one.
- Open commit details by hash, even when no history has loaded. Show every
  changed file and derive the count from that complete list.
- Collect all authorized token pages before sorting. Revoke separately.

## Permissions and recovery

Default to read-only. Expose actions for the viewer’s permissions and check
authorization again on the server. Open create or import directly when only
one is available. When both are allowed the header offers a menu and the empty
state offers two buttons. A stale create link can return to the list.

Use a centered error with a secondary action when there is no content. On a
temporary refresh failure, keep the rows and show a compact banner. On repository
access denial, clear cached content and actions and offer only Back to repositories.
Wait for a successful repository read before resuming dependent reads.
If a continuation fails,
retry that page from the pagination button. Translate known error codes to
user-facing messages and keep raw diagnostics out of the UI.

## Application boundary

- Spread async loaders directly into the browser. The [SDK handoff](./SDK.md)
  lists the read operations and their argument types. The block imports
  neither the SDK nor a specific data fetching library.
- Omit the namespace to use the server default. For a combined list, return a
  namespace on each row. An explicit list of allowed namespaces also limits
  which routes the browser opens. Keep this scope in code. The list, switcher,
  search field, forms and confirmations show no namespace labels or controls.
  Supply distinct descriptions for repositories with identical names. The
  switcher shows these descriptions beside matching names.
  Create and import use the route's namespace or the first configured one.
  The server is responsible for authorization.
- Provide action callbacks according to the current permissions. Creation and
  import are separate capabilities. The optional tokens loader enables the
  Tokens tab. Clone requires a token callback and defaults to read-only scope.
- Start at the list or pass a default location. The application can own the
  current location and supply URLs for links. Ordinary clicks navigate within
  the browser. Modified clicks keep native link behavior.

## Editing the installed files

File type icons use Kumo tokens. Edit the mappings in `artifacts-file-icon.tsx`.
The bundled artwork lives in `artifacts-file-glyphs.tsx`.

| File                                            | Responsibility                                                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| artifacts.tsx                                   | Routes between the list, creation form and repository. Edit the repository branch to replace its layout while preserving Back. |
| artifacts-repo-browser.tsx                      | Composes the header, tabs, path bar and current view.                                                                          |
| artifacts-repo-list.tsx                         | Lists repositories and handles creation and import.                                                                            |
| artifacts-actions.tsx                           | Owns the menu, dialogs and clone flow. The command formatter lives in artifacts-utils.ts.                                      |
| artifacts-files.tsx and artifacts-file-tree.tsx | Show folders, files, the finder, the desktop tree and the mobile file sheet.                                                   |
| artifacts-previews.tsx and artifacts-code.tsx   | Choose preview formats and the text renderer. HTML is opt-in.                                                                  |
| artifacts-labels.tsx and artifacts-authors.tsx  | Supply UI text and author identities. Author lookups batch by email within a mounted browser.                                  |
| artifacts-context.tsx                           | Owns navigation, scope, focus, recent files and polling.                                                                       |
| artifacts-types.ts and artifacts-data.ts        | Define loader types and decide which requests are active.                                                                      |
| artifacts-shared.tsx                            | Common rows, keyboard movement and loading, error and empty views.                                                             |

## Loading and navigation

Request arguments identify each result. A new inline function does not refetch
on every render. Changing the active namespace, repository, ref or path cancels
outdated requests. Change the React key when switching accounts or backends.
The scope of mutation forms and dialogs includes the repository's namespace.

The list loads when mounted. The switcher loads on first open and keeps its
rows while closed. The `repos` reader filters before paging and returns a
cursor and count scoped to the query. Clearing the field restores the
unfiltered list and its cursor.

Selecting a repository focuses its heading before the
README loads. The header and content share the active repository's metadata
and refs. History loads on the Commits tab. Files always use the same
sidebar, phone picker, finder and README viewer. The file loader reads the
selected folder's README once for Preview and Code.

Folder entries supply metadata for the open directory. The sidebar, sheet
and finder share the complete path index. If the index fails, the user can
retry while continuing to browse and search using folder requests.
A persistent Kumo error toast sits below the scrolling tree or phone file
list. Dismiss leaves the folder links in place. Try again retries the
failed request and clears the toast on success.

With folder requests alone, expand just the folders on the selected path
or those the user opens. The first nonempty query reads the remaining
directories in batches of four, skipping submodules and never descending
into symlinks. Cache successful reads by namespace, repository and ref until
refresh. Cancel unused requests on navigation or when search closes. Beyond
256 directories including the root, show a search error and keep browsing
available. Only complete results can produce a no-match message. Supply
`paths` for repositories above this limit.

The branch picker filters the available branches, tags and current revision.
Show names for branches and tags. When names collide, qualify the Git refs in
the route and loader arguments. Only a pinned commit needs a short hash.
Enter opens the first result. With no matches the picker stays open and the
current revision stays selected. Open other commits from the history.

The button beside the branch picker collapses or expands the file sidebar.
Each mounted browser remembers the user's choice for each desktop layout. Hiding
the tree pauses index requests. Reopening it on the same revision reuses
the loaded index and keeps expanded folders open. The finder has its own
query state. Searching hides the file without unmounting its preview.
At 640 px and above, search expands over the path and view controls.
The sidebar toggle and branch picker stay on the left. The file menu
stays on the right and acts on the open file. Search results appear
beside the tree, which can be toggled without clearing the query.

The Kumo FileTree renders a window of visible entries. It compacts known
single-child directories to fit the available width and pins at most two
ancestors. Selection follows the file path across Preview and Code. Arrow
keys and type-ahead move focus independently. Tab enters or leaves the tree.
The phone picker keeps its drill-down layout.

Slash opens file search. Match folder words literally and allow ordered
abbreviations in filenames. Use recency to break ties. Reveal in file tree
expands and focuses a result without opening it. Set `filterTreeOnSearch`
to filter the sidebar while keeping the original tree mounted for Escape.

Switching tabs pauses hidden resources. Each loader keeps one result keyed by
its arguments. Returning to the same revision reuses the result and applies
any missed refresh. Token lists reload on entry because actions can change them.
The Tokens tab shows all tokens, with active tokens first. Each group is
ordered by creation date, newest first. Revoking a token moves it into
the group with expired and revoked tokens. Only an empty list shows
“No tokens yet”.

Polling skips busy requests. Failed refreshes leave the current rows visible.
Failed continuation requests show the error and retry at the end of the list.
Additional history pages use the original head hash to avoid duplicates
after a push.

## File controls

The file menu to the right of search shows the filename, line count for text,
size, Copy path and Download when the file can be saved. For text with a
preview, the path bar shows Preview and Code immediately before search at
768 px and above. Below 768 px, the file menu offers just the other view
(Show code or Show preview). Below 640 px those actions share the repository
sheet. The same rules apply when a folder opens its README beside the tree.
Switching views preserves the ref and reuses the loaded file.

When switching files, the menu button stays in place and is unavailable
until the selected file loads. The path bar uses filename and extension
matches to lay out Preview and Code immediately. Rules that need file
contents or a URL wait for the response.

## Commit authors

Photos and initials use the same rounded square for people and agents.
History and commit details show “· Agent” beside automated authors at all
widths. Long names truncate first so the role stays visible. In history,
the relative date follows a second separator on desktop. Below 640 px the
commit detail places the date and parent on a line below the author.

## Compact layouts

Below 640 px of container width the repository switches to compact controls.
The action menu includes Clone and file actions. The file dropdown replaces
the sidebar and breadcrumbs. It opens a file picker with search, recent files,
parent links and the current folder. Opening a folder keeps the picker open. The button
shows only the filename. Its accessible name includes the full path.

All Artifacts dialogs use Kumo `LayerDialog`. It opens as a bottom sheet
below 640 px of viewport width and a centered dialog on larger screens.
Fork and Delete keep their actions visible while the form scrolls and
prevent dismissal during submission. Delete uses `LayerDialog.Alert` so
an outside tap leaves the confirmation open.

Repository and history rows hide dates at these widths. The commit detail
still shows the date. Token rows put the public ID beside the status badge and show
access and expiration underneath. To use a friendly name in the future,
change the label in `TokenSummary` and keep the ID for confirmation and
revocation. The three-dot button opens a sheet with details
and a separate confirmation before revocation. The repository name
stays visible throughout. The Clone description identifies the requested scope.
Deletion requires the repository name shown in the copy control. The callback
receives the full scoped target.

Filename labels measure the rendered text and shorten it in the middle
only when necessary. They reserve space for the extension first, including
compound endings such as `.test.tsx` and `.tar.gz`. The full name remains
available to assistive technology. Deep file trees reduce indentation to
leave enough room for the file type.

Below 768 px, Files shows a branch icon with the selected ref in its
accessible name. On Commits, the same button shows the ref and a caret.
Below 640 px, the branch picker animates between the compact button and
the full toolbar width, respecting reduced motion. From 640 px up to 768 px,
it switches instantly between the icon beside the sidebar toggle on Files
and a 176 px picker on Commits.
The sidebar starts closed below 768 px. The sidebar button and breadcrumbs
are visible from 640 px up.

At 768 px and above, the picker shows the branch name beside the secondary
sidebar button. Long names shorten in the middle in the picker and its options.
Hover over the picker to read the full name. The file sidebar starts open. At both desktop widths the path
shows up to two folders inline. Deeper paths keep the repository and the
current file or folder visible. The three-dot ghost button opens a popover
of parent folders in path order. Each desktop layout remembers its own
sidebar setting while the browser is mounted.

## File scrolling

The Files tab fits the viewport with room for page padding. A shorter parent
with a set height bounds the browser. The repository header, tabs and path
stay visible while the file and the sidebar scroll independently. Source
lines scroll above the line count and actions. Show all keeps the current
position and returns keyboard focus to the code. Preview panes accept keyboard
focus for scrolling. Long expanded descriptions scroll inside the header so
the collapse button and file pane remain reachable.

## Limits

Source over 1 MiB shows the file size, line count, View raw and Download.
View raw opens the complete text in a new tab as plain text. Download uses
the loader's URL when available and falls back to the decoded text.
The loader still supplies the whole file, but the browser skips splitting
it into lines and highlighting it. A format with a higher preview limit,
such as CSV, keeps its preview while the file fits that limit.

PDF previews stop at 50 MiB. Check the advertised size before fetching and
enforce the same limit on the response. Larger PDFs offer Download.
CSV and TSV previews show up to 1,000 data rows. JSON previews show up to
1,000 entries per array or object. A pinned footer shows the count and
downloads the complete file.

Large folder lists and the phone sheet render a window of entries as you scroll.
For code longer than 5,000 lines, Show all renders the remaining lines.
Code uses Kumo's Shiki renderer in both themes. The visible file's extension
selects the grammar. Unknown extensions and expanded files above 5,000 lines
use numbered plain text. A custom `CodeView.Provider` can override the renderer.
Markdown prose wraps to the available width. Code blocks and tables scroll
horizontally.

See [verification instructions](./DEMO.md) for the package and browser tests.
