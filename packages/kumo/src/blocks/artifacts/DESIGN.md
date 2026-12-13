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
rows while closed. The header and content share the active repository’s
metadata, refs and history. The tree identifies
a folder's README and the file loader reads it. Opening its Code tab reuses that
result. The full path index loads only for a visible tree, sheet or finder.
If the index fails, the sidebar or file sheet shows the current folder's
entries and a retry button below the error. The open file or README stays
in place while the tree recovers.

The button beside the branch picker collapses or expands the file sidebar.
Each mounted browser starts expanded and remembers its own choice. Hiding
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

## Compact layouts

Below 640 px of container width the repository switches to compact controls.
The action menu includes Clone and file actions. With `paths`, the file
button replaces the sidebar and opens the index on demand. The button
shows only the filename. Its accessible name includes the full path. Viewport width
determines whether LayerDialog opens as a bottom sheet or a dialog.

Filename labels measure the rendered text and shorten it in the middle
only when necessary. They reserve space for the extension first, including
compound endings such as `.test.tsx` and `.tar.gz`. The full name remains
available to assistive technology. Deep file trees reduce indentation to
leave enough room for the file type.

Below 768 px, the branch button shows an icon and includes the selected
ref in its accessible name. From 640 px up to 768 px, the sidebar starts
closed and the path shows just the file or folder name.

At 768 px and above, the picker shows the branch name beside the secondary
sidebar button. Long names truncate to leave room for the path. Hover over
the picker to read the full name. The sidebar starts open and the path
shows up to two folders inline. Deeper paths keep the repository and the
current file or folder visible. The three-dot ghost button opens a popover
of parent folders in path order. Each desktop layout remembers its own
sidebar setting while the browser is mounted.

## Limits

Large folders and long files show a capped result first. Show all renders the
remaining entries without virtualization. The default Markdown renderer
supports common syntax. The docs demo shows how to use a different renderer.

See [verification instructions](./DEMO.md) for the package and browser tests.
