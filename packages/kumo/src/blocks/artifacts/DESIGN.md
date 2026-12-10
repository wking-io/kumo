# Artifacts block: design notes

The block follows the reference components in
`artifacts-components/packages/react/src/components` (the list, then a
repository with files, a file, the finder, commits, tokens and clone) and
rebuilds them with Kumo components and tokens. From the Artifacts Explorer it
takes only product decisions: no diffs; a clone menu with Git, CLI and "Set up
with agent" and no zip download; tokens minted for the demo only; avatars, with
agents marked as agents. The Explorer's redesigns (repo-first index, namespace
scope picker, connect and push panel) are out of scope.

## The five questions

1. **Base UI and Kumo, no SDK.** `Artifacts` is the root; every part reads
   its context, so you can place parts anywhere under it. Parts take `className` (a string,
   or a function of the part's state) and `render` (an element or a function),
   and set `data-*` state (`data-view`, `data-tab`, `data-status`,
   `data-type`, `data-current`). Navigation is one `location` value plus
   `finderOpen`, each with a controlled and uncontrolled form
   (`location`/`defaultLocation`/`onLocationChange`). Inside, everything is a
   Kumo component on Kumo tokens. The block defines its own types; they match
   the SDK's shapes (checked by compiling the docs recipe against the SDK).
2. **Async data.** Each data prop takes either a loader
   `(args, { signal }) => Promise` or a resource
   `{ data, error, isLoading, isFetching, refetch }` (the shape SDK hooks and
   TanStack Query return). With loaders the block fetches only what the
   screen needs, keys each call by its arguments, aborts stale calls, keeps
   data while the same key reloads, and pages lists with `offset`/`cursor`.
   With resources the parent fetches for the `location` it gets in
   `onLocationChange`. Both give the same loading, empty and error states,
   with Try again, and a failed "Load more" keeps the page.
3. **Any router.** No router import. `getHref(location)` makes rows, tabs
   and breadcrumbs real links; Kumo's `LinkProvider` supplies the app's Link
   component (Next.js, React Router, TanStack Router). Without `getHref`
   they are buttons. Modified clicks are left to the browser.
   `formatLocation`/`parseLocation` map a location to a query string and
   back. Nothing reads `window` at import or during render; `document` and the clipboard are only touched in click handlers.
4. **People and agents.** A five-line quick start with loaders, JSDoc on every
   prop, exported types, an SDK recipe in the docs, a registry entry
   (`kumo blocks`, `kumo doc Artifacts`, llms.txt), and `labels` for every
   string.
5. **Heavy dependencies.** None beyond Kumo and Phosphor. No diffs, so no
   `@pierre/diffs`. `renderCode` and `renderMarkdown` are slots with light
   defaults: plain code with line numbers, and a small Markdown renderer that
   never renders raw HTML or fetches images. The docs show Kumo's
   `CodeHighlighted` and `react-markdown` in those slots.

## Reference to block

| Reference                                  | Block part                                         | Kumo components                                         | What changed and why                                                                                                                                                                                |
| ------------------------------------------ | -------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Artifacts.tsx`                            | `Artifacts` / `Artifacts.Root`                     | (context only)                                          | The reference took a client and fetched; the block takes props or loaders, so it has no SDK dependency. `syncUrl` became `location` + `getHref` + `LinkProvider`, so any router works.              |
| `RepoList.tsx`                             | `RepoList`                                         | LayerCard, Badge, InputGroup, Button, Banner, Empty     | Same layout: title with count, filter, New repository, rows with pushed time and badges. Paging is `loadMore` instead of an internal cursor.                                                        |
| `CreateRepo.tsx`                           | `CreateRepo`                                       | Tabs (segmented), Input, Checkbox, Button, Banner       | Same Empty/Import choice and fields. Calls `onCreateRepo`, then opens the new repository.                                                                                                           |
| `RepoBrowser.tsx` `Browser`                | `RepoBrowser`, `RepoHeader`, `RepoTabs`, `PathBar` | LayerCard, Tabs (underline), Breadcrumbs, Select, Badge | Same header, tabs and path bar. Split into parts so a layout can move or drop them. The ref picker is a Kumo Select with Branches, Tags and Commit groups.                                          |
| `RepoBrowser.tsx` `ForkForm`, `DeleteForm` | `ForkButton`, `DeleteButton`                       | Popover, Input, Button, Banner                          | Same popover forms. They take Kumo Button `variant`, `size`, `className` and `label`.                                                                                                               |
| `CloneButton.tsx`                          | `CloneButton`                                      | Popover, Tabs (segmented), ClipboardText, Button        | Explorer decision: Git, CLI and "Set up with agent", no zip. Mints a token through `onCreateToken` when given; otherwise commands read `$ARTIFACTS_TOKEN`. The agent prompt never contains a token. |
| `RepoBrowser.tsx` `TreePane`               | `Files`                                            | Badge, Button, Empty, Banner                            | Same head-commit row, folder rows and README below. Rows are links with arrow-key movement.                                                                                                         |
| `FileView.tsx`, `PlainCode`                | `FileView`, `PlainCode`                            | Tabs, Button, Banner, Empty                             | Same Preview/Code switch for Markdown, Copy path, Download, binary and image handling. Highlighting moved to the `renderCode` slot.                                                                 |
| `FinderPane.tsx`                           | `Finder`                                           | InputGroup, Loader, Empty                               | Same search; Enter opens the top match, the down arrow moves into results, Escape closes. Open state is `finderOpen`, controlled or not.                                                            |
| `Markdown.tsx`                             | `Markdown`                                         | Table, Link                                             | Same safe subset. Relative links become `Artifacts.Link`s. A custom renderer gets `linkTo(href)`.                                                                                                   |
| `RepoBrowser.tsx` `CommitList`             | `Commits`                                          | Badge, Button, Loader, Empty                            | Explorer decision: avatars, with an agent badge from `getAuthor`. "Load more" calls `loadMore` or the next page of the loader.                                                                      |
| `CommitView.tsx`                           | `CommitView`                                       | Badge, Button                                           | Scope change: no diff. Shows message, author, date, parent links and touched files with a status badge, plus a note when `truncated`.                                                               |
| `TokensPane.tsx`                           | `Tokens`                                           | Badge, Button, Empty                                    | Same list with scope and state, Revoke with an inline confirm, and inactive tokens folded away. Tokens in the demo are fake.                                                                        |
| `pierre.tsx`                               | (none)                                             |                                                         | Dropped: no diffs, and code highlighting is a slot.                                                                                                                                                 |
| `ui.tsx`, `Popover.tsx`                    | `Loading`, `Error`, `Empty`, `Link`                | Loader, Banner, Empty, Popover                          | Kumo has these, so the reference's home-made ones are gone.                                                                                                                                         |
| Theming (`el`, `theme`)                    | `className`, `render`, `data-*`                    |                                                         | Kumo tokens give light and dark mode. Base UI-style props replace the reference's class map.                                                                                                        |

## Inner parts and Kumo props

We considered a `slotProps` object (`slotProps={{ cloneButton: { variant } }}`)
and left it out. Every inner piece is a part you can render yourself, so Kumo
props go straight onto it: `<Artifacts.RepoHeader actions={<Artifacts.CloneButton variant="secondary" />} />`.
A second route to the same props would only add surface area.

## Two roots, and props that change

- Each part reads the nearest root above it. Two roots are two independent
  browsers. A part with no root throws a clear error.
- Props are read on every render; nothing is frozen at mount ("first init
  wins" does not apply). A new resource object shows at once. A loader runs
  again when its arguments change, and the call always uses the latest
  function, so inline arrow functions do not cause reloads. To reload with the same
  arguments (a new client), change the root's `key`.
- Opening another repository remounts the repository browser, so local state
  (open popovers, a half-typed fork name) never leaks into the next repo.

## Known limits

- Folder listings and commit lists are not virtualised; loaders page
  commits and repositories, but a folder with thousands of entries renders
  all of them.
- One namespace per root. The Explorer's multi-namespace scope picker is not
  part of the reference, so it is out of scope.
- The default Markdown renderer covers the common subset (headings, lists,
  tables, code, quotes, links, task lists); use `renderMarkdown` for more.
