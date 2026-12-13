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

The list and repository switcher load when mounted. The active repository shares
metadata, refs and history between the header and content. The tree identifies
a folder's README and the file loader reads it. Opening its Code tab reuses that
result. The full path index loads only for a visible tree, sheet or finder.
If the index fails, the sidebar or file sheet shows the current folder's
entries and a retry button below the error. The open file or README stays
in place while the tree recovers.

The button beside the branch picker collapses or expands the file sidebar.
Each mounted browser starts expanded and remembers its own choice. Hiding
the tree pauses index requests. Reopening it on the same revision reuses
the loaded index and keeps expanded folders open.

Polling skips busy requests. On a failed refresh or next page, the current rows
stay visible and retry repeats the failed operation. Additional history pages
use the original head hash to avoid duplicates after a push.

## Compact layouts

Container width selects the controls. Below 640 px, the header moves actions
into a sheet. Below 1024 px, the sidebar unmounts. Viewport width determines
whether LayerDialog opens as a bottom sheet or a dialog. The browser tests
cover a narrow block in both a phone and a desktop viewport.

## Limits

Large folders and long files show a capped result first. Show all renders the
remaining entries without virtualization. The default Markdown renderer
supports common syntax. The docs demo shows how to use a different renderer.

See [verification instructions](./DEMO.md) for the package and browser tests.
