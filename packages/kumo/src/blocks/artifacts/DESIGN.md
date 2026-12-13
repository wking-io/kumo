# Artifacts block design

The CLI installs the source in the application. Keep the default browser useful
with a single JSX element. Reach for a prop when a value comes from the host
application or changes at runtime. For a different layout, label or renderer,
edit the installed file.

## Application boundary

- Spread async loaders directly into the browser. The [SDK handoff](./SDK.md)
  lists the eight read operations and their argument types. The block imports
  neither the SDK nor a specific data fetching library.
- Omit the namespace to use the server default. For a combined list, return a
  namespace on each row. An explicit list of allowed namespaces also limits
  which routes the browser opens. The server is responsible for authorization.
- Provide action callbacks according to the current permissions. Creation and
  import are separate capabilities. The optional tokens loader enables the
  Tokens tab. Clone requires a token callback and defaults to read-only scope.
- Start at the list or pass a default location. The application can own the
  current location and supply URLs for links. Ordinary clicks navigate within
  the browser. Modified clicks keep native link behavior.

## Editing the installed files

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
rows while closed. Selecting a repository focuses its heading before the
README loads. The header and content share the active repository's metadata
and refs. History loads on the Commits tab. The tree identifies
a folder's README and the file loader reads it. Opening its Code tab reuses that
result. The full path index loads only for a visible tree, sheet or finder.
If the index fails, the sidebar or file sheet shows the current folder's
entries and a retry button below the error. The open file or README stays
in place while the tree recovers.

The button beside the branch picker collapses or expands the file sidebar.
Each mounted browser remembers the user's choice for each desktop layout. Hiding
the tree pauses index requests. Reopening it on the same revision reuses
the loaded index and keeps expanded folders open. The finder has its own
query state. Searching hides the file without unmounting its preview.

Switching tabs pauses hidden resources. Each loader keeps one result keyed by
its arguments. Returning to the same revision reuses the result and applies
any missed refresh. Token lists reload on entry because actions can change them.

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

## Compact layouts

Below 640 px of container width the repository switches to compact controls.
The action menu includes Clone and file actions. The file dropdown replaces
the sidebar and breadcrumbs. It opens the full index on demand with `paths`
or lists the current folder and its parents with `tree` alone. The button
shows only the filename. Its accessible name includes the full path. Viewport width
determines whether LayerDialog opens as a bottom sheet or a dialog.

Repository and history rows hide dates at these widths. The commit detail
still shows the date. The namespace appears above the repository name when
configured. Token rows put the public ID beside the status badge and show
access and expiration underneath. To use a friendly name in the future,
change the label in `TokenSummary` and keep the ID for confirmation and
revocation. The three-dot button opens a sheet with details
and a separate confirmation before revocation. The namespace and repository
stay visible throughout. The Clone description identifies the requested scope.
Deletion requires the full name shown in the copy control, including the
namespace when one is configured.

Filename labels measure the rendered text and shorten it in the middle
only when necessary. They reserve space for the extension first, including
compound endings such as `.test.tsx` and `.tar.gz`. The full name remains
available to assistive technology. Deep file trees reduce indentation to
leave enough room for the file type.

Below 768 px, Files shows a branch icon with the selected ref in its
accessible name. On Commits, the same button expands to show the ref
and a caret. It fills the toolbar below 640 px. From 640 px up to 768 px
it expands to 176 px. Returning to Files brings back the compact button.
Both transitions respect reduced motion. The sidebar starts closed below
768 px. The sidebar button and breadcrumbs are visible from 640 px up.

At 768 px and above, the picker shows the branch name beside the secondary
sidebar button. Long names shorten in the middle in the picker and its options.
Hover over the picker to read the full name. The sidebar starts open when
an index is available. At both desktop widths the path
shows up to two folders inline. Deeper paths keep the repository and the
current file or folder visible. The three-dot ghost button opens a popover
of parent folders in path order. Each desktop layout remembers its own
sidebar setting while the browser is mounted.

## Limits

Large folders and long files show a capped result first. Allowing a file
over 1 MiB to load still shows at most 5,000 lines. A second action displays
the full line count and renders the remaining lines without virtualization.
Markdown prose wraps to the available width. Code blocks and tables scroll
horizontally. The docs demo shows how to use a different renderer.

See [verification instructions](./DEMO.md) for the package and browser tests.
