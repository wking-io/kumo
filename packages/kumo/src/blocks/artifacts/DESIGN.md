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
   mounted parts need (each part asks with `useNeed`), keys each call by its arguments, aborts stale calls, keeps
   data while the same key reloads, and pages lists with `offset`/`cursor`.
   With resources the parent fetches for the `location` it gets in
   `onLocationChange`. Both give the same loading, empty and error states,
   with Try again, and a failed "Load more" or reload keeps the old data on
   screen with the error above it. A control whose data prop is missing is
   hidden (Find a file, Commits and Tokens tabs, file rows), and a deep link
   to such a view says "Not available here" instead of loading forever.
   `refreshInterval` and `useArtifacts().refresh()` replace the reference's
   `live` mode.
3. **Any router.** No router import. `getHref(location)` makes rows, tabs
   and breadcrumbs real links; Kumo's `LinkProvider` supplies the app's Link
   component (Next.js, React Router, TanStack Router). Without `getHref`
   they are buttons. Modified clicks are left to the browser.
   `formatLocation`/`parseLocation` map a location to a query string and
   back. Nothing reads `window` at import or during render; `document` and the clipboard are only touched in click handlers.
4. **People and agents.** A five-loader quick start, with a table of what each extra prop adds, JSDoc on every
   prop, exported types, an SDK recipe in the docs, a registry entry
   (`kumo blocks`, `kumo doc Artifacts`, llms.txt), and `labels` for every
   string.
5. **Heavy dependencies.** None beyond Kumo and Phosphor. No diffs, so no
   `@pierre/diffs`. `renderCode` and `renderMarkdown` are slots with light
   defaults: plain code with line numbers, and a small Markdown renderer that
   never renders raw HTML or fetches images. The docs show Kumo's
   `CodeHighlighted` and `react-markdown` in those slots.

## Reference to block

| Reference                                  | Block part                                         | Kumo components                                                  | What changed and why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------ | -------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Artifacts.tsx`                            | `Artifacts` / `Artifacts.Root`                     | (context only)                                                   | The reference took a client and fetched; the block takes props or loaders, so it has no SDK dependency. `syncUrl` became `location` + `getHref` + `LinkProvider`, so any router works.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `RepoList.tsx`                             | `RepoList`                                         | LayerCard, Badge, Button, Banner, Empty                          | Same layout: title with count, filter, New repository, rows with pushed time and badges. The filter is a ghost search button that grows into a field, like the path bar's. Paging is `loadMore` instead of an internal cursor. With several namespaces (`namespace` given a list; no extra prop), the title is a ghost DropdownMenu of All namespaces and each one, after the Explorer's scope picker, and All namespaces rows prefix their namespace in subtle text. Badges in rows stay still on row hover (Kumo's Badge rings inside a hovered link).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `CreateRepo.tsx`                           | `CreateRepo`                                       | Tabs (segmented), Input, Checkbox, Button, Banner                | Same Empty/Import choice and fields. Calls `onCreateRepo`, then opens the new repository. The form is a location (`{ view: "create", mode }`), so it can be linked to and Back leaves it. Cancel waits for a sent request. With several namespaces a Kumo Select asks where, starting at the one on screen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `RepoBrowser.tsx` `Browser`                | `RepoBrowser`, `RepoHeader`, `RepoTabs`, `PathBar` | LayerCard, Tabs (underline), Breadcrumbs, Combobox, DropdownMenu | The header follows the Artifacts explorer (`RepoLayout.tsx` `RepoCrumbs`): `namespace / repo`, the namespace a ghost link to its list (with several, a caret icon button beside it switches namespace: split like Vercel's crumbs, so going back stays one click) and the name a ghost DropdownMenu of loaded repositories (first 50, then All repositories), loaded on first open. Name and a two-line description sit below, beside the ⋮ menu and Clone; below `sm` Clone moves into the menu and opens in a Dialog. Clone uses Phosphor `TerminalIcon` (the prompt without a window). The path bar starts with the ref picker (a Kumo Combobox: search branches and tags, or type any ref or hash); breadcrumbs show only below the root, since the header names the repo. `back={false}` drops the crumbs to embed one repo. A failed refs load shows a retry. |
| `RepoBrowser.tsx` `ForkForm`, `DeleteForm` | `RepoMenu`, `ForkButton`, `DeleteButton`           | DropdownMenu, Dialog, Input, Button, Banner                      | The header keeps only Clone in view; Fork and Delete sit in a ⋮ `DropdownMenu` to its left (danger item for Delete). A menu item can't anchor a popover once the menu closes, so both forms are Kumo `Dialog`s, Delete as `role="alertdialog"` like Kumo's confirmation demo. Focus returns to the ⋮ trigger. `ForkButton` and `DeleteButton` open the same dialogs for custom layouts.                                                                                                                                                                                                                                                                                                                                                 |
| `CloneButton.tsx`                          | `CloneButton`                                      | Popover, Tabs (segmented), ClipboardText, Button                 | Explorer decision: Git, CLI and "Set up with agent", no zip. Commands never contain a token: they read `$ARTIFACTS_TOKEN` through a `http.<origin>/.extraHeader` scoped to the remote's host, as the Explorer's `gitWithToken` does. A token minted through `onCreateToken` is shown on its own, once.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `RepoBrowser.tsx` `TreePane`               | `Files`                                            | Badge, Button, Empty, Banner                                     | Same head-commit row, folder rows and README below. Rows are links with arrow-key movement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `FileView.tsx`, `PlainCode`                | `FileView`, `PlainCode`                            | Tabs, Button, Banner, Empty                                      | Same Preview/Code switch for Markdown, Copy path, binary and image handling. Download only with a raw `url` or text (an SDK binary has empty text). The reference's 1 MB guard is back, plus a 5,000-line cap with "Show all". Highlighting moved to the `renderCode` slot.                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `FinderPane.tsx`                           | `Finder`, `PathBar` search                         | Empty                                                            | The search box moved into the path bar, after the explorer's `BranchAndSearch` (`CodePage.tsx`): a ghost button that grows into the field over 200 ms while the ref picker shrinks to a branch button, which closes search and opens the picker. Raw elements with Kumo tokens, since no Kumo component morphs between the two. `Finder` lists the matches. Enter opens the top match, Down moves into results and Up from the first goes back, Escape or the X closes and returns focus to the button. Shown only with `paths`.                                                                                                                                                                                                        |
| (explorer `ArtifactFileTree`)              | `FileTree`                                         | Popover, Button                                                  | The reference has no tree; the explorer's uses `@pierre/trees`, which the block can't depend on. Built from `paths`: folders are buttons with `aria-expanded`, files are links marked `aria-current`, Up/Down/Home/End move and Right/Left open and close. Beside an open file from `lg`, sticky as the file scrolls (the card clips with `overflow-clip`, not `hidden`, so sticky works). Below `lg` a Files button in the file bar opens it in a Popover without an arrow. Kumo `Sidebar` was the closest sibling but it is a page shell with JS viewport detection, which renders differently on the server. Picking a file keeps focus in the tree (`ArtifactsLink focus={false}`).                                                 |
| `Markdown.tsx`                             | `Markdown`                                         | Table, Link                                                      | Same safe subset. Relative links become `Artifacts.Link`s. A link to a folder without a trailing slash opens the folder (from `tree`, `paths`, or an `IS_DIRECTORY` error, as the reference did). A custom renderer gets `linkTo(href)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `RepoBrowser.tsx` `CommitList`             | `Commits`                                          | Badge, Button, Loader, Empty                                     | Explorer decision: avatars, with an agent badge from `getAuthor`. "Load more" calls `loadMore` or the next page of the loader.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `CommitView.tsx`                           | `CommitView`                                       | Badge, Button                                                    | Scope change: no diff. Shows message, author, date, parent links and touched files with a status badge, plus `truncated`, `omittedFiles` and `parentMissing` notes. Without `commit` it shows the commit from the loaded history.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `TokensPane.tsx`                           | `Tokens`                                           | Badge, Button, Empty                                             | Same list with scope and state, Revoke with an inline confirm, and inactive tokens folded away. Tokens in the demo are fake, and the SDK recipe leaves them out.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `pierre.tsx`                               | (none)                                             |                                                                  | Dropped: no diffs, and code highlighting is a slot.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `ui.tsx`, `Popover.tsx`                    | `Loading`, `Error`, `Empty`, `Link`                | Loader, Banner, Empty, Popover                                   | Kumo has these, so the reference's home-made ones are gone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Theming (`el`, `theme`)                    | `className`, `render`, `data-*`                    |                                                                  | Kumo tokens give light and dark mode. Base UI-style props replace the reference's class map.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Inner parts and Kumo props

We considered a `slotProps` object (`slotProps={{ cloneButton: { variant } }}`)
and left it out. Every inner piece is a part you can render yourself, so Kumo
props go straight onto it: `<Artifacts.RepoHeader actions={<Artifacts.CloneButton variant="secondary" />} />`.
A second route to the same props would only add surface area.

Event handlers on a `render` element chain the Base UI way (the element's
own runs first; `preventDefault()` skips the block's), and its `ref` is
kept. Only the parts that own a region take `render` and a state
`className`; small ones (buttons, the ref picker, breadcrumbs, avatars,
the shared states) take a `className` string. Parts are plain functions,
not `forwardRef`, because Kumo supports React 18: pass a ref on a
`render` element.

## Where the reviewers disagreed

- **Tokens in the SDK recipe.** One review wanted the recipe to show token
  wiring to match the demo; another said a copyable recipe must not mint
  and revoke real credentials. The recipe leaves tokens out and says why:
  the brief kept tokens demo-only, and the Explorer fakes them too.
- **Hooks or loaders for the SDK.** One review asked for a full hooks
  recipe. Hooks that read by hash (`useTree`) don't fit a by-path block,
  so the docs show loaders as the SDK path and say which hooks pass in as
  resources. A full hooks recipe would be 40 lines of glue.
- **Virtualising lists.** Reviewers asked for caps or windowing. The block
  caps (1,000 entries, 5,000 lines, 1 MB) with "Show all"; windowing would
  add a dependency or a lot of code for a rare case.
- **Memoising the context value.** Suggested as a minor. The value is
  rebuilt when the root renders, which happens on data or location
  changes; parts would re-render then anyway. Left as is.

## Two roots, and props that change

- Each part reads the nearest root above it. Two roots are two independent
  browsers. A part with no root throws a clear error.
- Props are read on every render; nothing is frozen at mount ("first init
  wins" does not apply). A new resource object shows at once. A loader runs
  again when its arguments change, and the call always uses the latest
  function, so inline arrow functions do not cause reloads. To reload with the same
  arguments (a new client), change the root's `key`, or call `refresh()`.
  Loader arguments include the namespace, so a new namespace reloads everything.
- Opening another repository remounts the repository browser, and the clone
  and fork popovers are keyed by repository wherever they are placed, so
  local state (a minted token, a half-typed fork name) never leaks into the
  next repo.

## Known limits

- Lists are capped, not virtualised: "Show all" on a 10,000-entry folder
  renders all of them.
- The default Markdown renderer covers the common subset (headings, lists,
  tables, code, quotes, links, task lists); use `renderMarkdown` for more.
