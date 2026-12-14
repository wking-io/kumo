# Artifacts SDK implementation brief

Build the following API in `@cloudflare/artifacts-sdk`. This is the target for the unreleased SDK. The Kumo block already accepts these inputs. Any React app can use the adapter, including apps with their own repository UI. Neither package should import the other.

## The integration to ship

In a React app with Kumo, Phosphor icons, Tailwind v4 and an authenticated Artifacts endpoint, these are the only install commands.

```sh
pnpm add @cloudflare/artifacts-sdk
npx @cloudflare/kumo add Artifacts
```

Save this as `src/Repositories.tsx` or use it as `src/App.tsx`. The import points at the files copied by the CLI.

```tsx
import { useArtifactsLoaders } from "@cloudflare/artifacts-sdk/react";
import { Artifacts } from "./components/kumo/artifacts/artifacts";

export default function Repositories() {
  const loaders = useArtifactsLoaders();
  return <Artifacts {...loaders} />;
}
```

The first screen lists repositories. Opening one enables branches and tags, folders, READMEs, file previews, search and history. Navigation stays local to the block. The default is read-only. Keep token management, cloning, create, import, fork and delete out of this loader set.

Before release, [verify the backend capabilities](#verify-the-backend-capabilities) against the deployed Workers binding and the types generated for that environment. The local demo uses Git directly to enumerate refs, list paths recursively and compute changed files. Passing the demo alone leaves those operations unverified. [Follow-up work](#5-follow-up-work) covers extensions that need separate SDK or Kumo changes.

## 1. Implement the shared TypeScript client

Publish three ESM entry points from one package.

| Entry point                        | Public API                                                            | Runtime boundary                                                                               |
| ---------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `@cloudflare/artifacts-sdk`        | `createArtifactsClient(options?)` and the data types below            | Accept optional `baseUrl` and `namespace` strings. Return the bound async functions below.     |
| `@cloudflare/artifacts-sdk/react`  | `useArtifactsLoaders`, individual query hooks and `ArtifactsProvider` | Declare React as an optional peer. Import it only here. Reuse the client.                      |
| `@cloudflare/artifacts-sdk/worker` | `handleArtifacts`                                                     | Request-scoped access to authorized Workers bindings. Keep Worker code out of browser imports. |

Use Effect v4 internally for transport, resource lifetimes, cancellation and typed failures. Ship the runtime dependencies needed by the default path. The caller works with plain values, Promises and errors, with no Effect imports, layers, runtime setup, router or query library required.

### Loader declarations

Define equivalent types in the SDK. This declaration is self-contained so it can be checked against a fresh install. Preserve the input names, field casing and optionality. The SDK may return additional metadata. Use function properties so the methods survive object spread.

```ts
type Load<Args, Result> = (
  args: Args,
  options: { signal: AbortSignal },
) => Promise<Result>;
type Target = { namespace: string; repo: string };
type Revision = Target & { ref: string };
type AtPath = Revision & { path: string };
type Paging = { offset: number; cursor?: string | undefined };
type Page<T> = {
  items: readonly T[];
  hasMore: boolean;
  cursor?: string;
  totalCount?: number;
};

type Repo = {
  name: string;
  namespace?: string;
  description?: string | null;
  default_branch?: string;
  last_push_at?: string | null;
  source?: string | null;
  remote?: string;
};
type Ref = { name: string; hash: string };
type Refs = {
  defaultBranch: string | null;
  branches: readonly Ref[];
  tags: readonly Ref[];
};
type Entry = {
  name: string;
  type: "tree" | "blob" | "symlink" | "gitlink" | "exec";
  hash?: string;
  mode?: string;
};
type FileResult = {
  path: string;
  file: { contents: string };
  isBinary?: boolean;
  size?: number;
  lineCount?: number;
  url?: string;
};
type Person = { name: string; email: string };
type Commit = {
  hash: string;
  message: string;
  author: Person;
  committedAt: string | number;
  committer?: Person;
  parents?: readonly string[];
  authoredAt?: string | number;
};
type Change = {
  path: string;
  oldPath?: string;
  status: "added" | "modified" | "deleted" | "renamed";
};
type Detail = {
  commit: Commit;
  parent?: { hash: string } | null;
  files: readonly Change[];
  parentMissing?: boolean;
};

export interface ArtifactsLoaders {
  repos: Load<
    { namespaces: readonly string[]; query: string } & Paging,
    Page<Repo>
  >;
  repo: Load<Target, Repo>;
  refs: Load<Target, Refs>;
  tree: Load<AtPath, readonly Entry[]>;
  file: Load<AtPath, FileResult>;
  paths: Load<Revision, readonly string[]>;
  commits: Load<Revision & Paging, Page<Commit>>;
  commit: Load<Target & { hash: string }, Detail>;
}

// Only the React entry point exports these declarations.
export declare function useArtifactsLoaders(): ArtifactsLoaders & {
  namespace?: string;
};
export declare const ArtifactsProvider: import("react").ComponentType<{
  baseUrl?: string;
  namespace?: string;
  children: import("react").ReactNode;
}>;
```

### Request and result semantics

- **Scope.** `namespaces: []` and `namespace: ""` select the configured default. Resolve explicit arguments first, then the client or provider default, then the Worker's binding. Merge authorized repositories in a stable order. Preserve repositories with identical names in different namespaces. The host controls scope in code. Kumo uses it for routing and action targets without showing it in the UI. Return each row's namespace and one opaque continuation cursor scoped to the viewer, namespaces, query and ordering.
- **Repository search.** Use `repos` with an empty query for browsing. Otherwise trim the query and match repository names and descriptions case-insensitively before paging across the authorized scope. Each query has its own cursor and count. Only set `hasMore` when there is another match.
- **Revision.** `ref: ""` means the repository's default branch. Accept branch names, tags and commit hashes. When names collide, resolve qualified Git refs such as `refs/heads/v1` and `refs/tags/v1` separately for all reads. `path: ""` means the root folder. Paths are relative to the repo root. Preserve slashes in refs and round-trip spaces, Unicode, `#` and `?` in names.
- **Empty repositories.** For a confirmed empty repository, return `{ defaultBranch: null, branches: [], tags: [] }`, empty root entries and paths, and `{ items: [], hasMore: false }` for default history. A configured branch name can exist before the first push. An empty folder returns `[]` for that folder only. An unresolved ref in a populated repository must preserve the other refs and report the unavailable revision.
- **Folders and search.** `tree` returns immediate children. `paths` supplies every repository-relative file path at the selected revision. Reject incomplete indexes so a partial traversal can never produce a false “No matches”. If the index fails, Kumo can search up to 256 folders.
- **Files.** The same `file` loader serves READMEs. Return the requested path, complete decoded UTF-8 text or an empty string with `isBinary: true`, and a same-origin raw URL for previews and downloads when available. Pin the URL to the resolved commit hash and recheck access on every read.
- **Pages.** Return one page per call. First call uses `offset: 0` and no cursor. Prefer the returned cursor for repository pages. For commit history honor the supplied offset and ref, including the first page's head hash on later calls. Return newest first. Set `hasMore` accurately, even for a full final page. Omit absent optional result fields for strict TypeScript callers.
- **Commits.** Use ISO 8601 strings or Unix seconds. Compare against the first parent, including for merges. Include `oldPath` for detected renames. A root commit adds every file. Set `parentMissing` if a shallow import lacks the parent. Return every changed file in `files`. Use `files: []` only when no files changed. The browser needs no patches or blob contents for this view.
- **Errors.** Reject with an `Error` carrying a safe message and a stable `code`. Use `FORBIDDEN` or `403` for denied access. Kumo then offers only Back to repositories when a list is available. Distinguish a missing repository or path (`NOT_FOUND`) from an unavailable revision (proposed `REF_NOT_FOUND`) and a file link that should open a folder (`IS_DIRECTORY`). Keep temporary failures retryable. Propagate aborts through Effect and fetch. An aborted request must never populate the cache or trigger a retry.

## 2. Expose the React adapter

`useArtifactsLoaders()` returns stable functions for the current client. Calling the hook performs no I/O. The component invokes only the loaders it needs. Leave `namespace` absent by default. When configured, include it in the spread so changing scope changes the block's request keys.

The nearest provider overrides the defaults. With the first example saved as `src/Repositories.tsx`, this is the optional `src/App.tsx`.

```tsx
import { ArtifactsProvider } from "@cloudflare/artifacts-sdk/react";
import Repositories from "./Repositories";

export default function App() {
  return (
    <ArtifactsProvider baseUrl="/api/custom" namespace="acme">
      <Repositories />
    </ArtifactsProvider>
  );
}
```

Support these calls in any React component. A query starts when the component subscribes. Each hook uses the same transport and normalized results as its matching loader.

| Query hook                                                                                              | Result in `data`                                                                 |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `useRepos("acme")` or `useRepos("acme", { search: "docs" })` (`useReposAcross` for multiple namespaces) | `Page<Repo>`                                                                     |
| `useRepo("acme", "my-project")`                                                                         | `Repo`                                                                           |
| `useRefs("acme", "my-project")`                                                                         | `Refs`                                                                           |
| `useTree("acme", "my-project", { ref: "main" })`                                                        | `readonly Entry[]`, with optional `path` defaulting to the root (or a tree hash) |
| `useFile("acme", "my-project", { ref: "main", path: "README.md" })`                                     | `FileResult`                                                                     |
| `useFilePaths("acme", "my-project", { ref: "main" })`                                                   | `readonly string[]`                                                              |
| `useCommits("acme", "my-project")`                                                                      | `Page<Commit>`, also accepts `{ ref }` and exposes `loadOlder()`                 |
| `useCommit("acme", "my-project", hash)`                                                                 | `Commit` (metadata only)                                                         |
| `useCommitDiff("acme", "my-project", hash, { maxBlobBytes: 0 })`                                        | `Detail` (changed files without reading blob contents)                           |

Each result exposes `data?: T`, `error: Error | null`, `isLoading`, `isFetching` and `refetch()`. `useCommits` also exposes `loadOlder()`, appending distinct older commits and retrying a failed continuation without losing the first page (`useRepos` / `useReposAcross` page by `cursor` until `loadMore()` lands). Set `isLoading` only during the initial fetch. Preserve data on a same-key refetch failure. Clear unrelated data immediately when the key changes.

Keep caches scoped to the client and authenticated session. Include the endpoint, operation, effective namespace(s) and every argument in request keys. Deduplicate concurrent reads. Cancel shared work when the last subscriber leaves. Clean up on unmount and isolate SSR requests. Let explicit loader calls revalidate so the block's refresh and retry controls work. Kumo handles paging and stale results for loaders. The React hooks handle those for subscribers.

When switching accounts or endpoints, reset the client cache and remount the consuming subtree, for example with a React `key` on the provider. Changing function identity alone does not reload a mounted block.

## 3. Connect the Worker

Default to same-origin `/api/artifacts` with the app's existing session. Mount the handler inside the app's authenticated route after checking the viewer's access. For a viewer authorized to read the entire bound namespace, the route body is one call.

```js
import { handleArtifacts } from "@cloudflare/artifacts-sdk/worker";

export function readRepositories(request, env) {
  return handleArtifacts(request, { binding: env.ARTIFACTS });
}
```

- Return a `Promise<Response>`. Support a matching custom `baseUrl` on the handler. Implement the client and handler together so an app never writes a transport adapter. Keep routing internal to the SDK.
- Accept only reads by default. Use `binding` for requests without a namespace. To support the provider example, also accept `bindings: { acme: env.ACME }` as a per-request map of authorized namespaces. Resolve explicit names only from this map and reject unknown names. Apply repository-level permissions to listing, metadata, files, raw bytes and history. Never forward account credentials, Git tokens or binding handles to the browser.
- Scope disposable repo handles to the request. Translate list cursors and log offsets, resolve folder paths to tree hashes and map the empty ref to HEAD. Check the parent tree when `readFile` returns `null` to distinguish a directory from a missing path.
- Use the same access checks for raw downloads as for file reads. Serve repository-controlled active content as downloads with safe response headers. Keep sensitive error details on the server.

### Verify the backend capabilities

Check each operation against the [Workers binding](https://developers.cloudflare.com/artifacts/api/workers-binding/) and its generated types. Record which operations the binding supports directly, which the SDK derives and which need upstream work.

1. **Branches and tags.** Verify a read-only way to enumerate branches, tags and their target commit hashes and resolve HEAD. The [Git protocol](https://developers.cloudflare.com/artifacts/api/git-protocol/) supports `ls-refs`. If the binding lacks an equivalent, request `listRefs()` upstream. The default browser must be able to populate its picker without issuing a Git token. An empty `log()` can also mean an unresolved ref, so check refs before declaring a repository empty.
2. **Repository search.** The [REST list endpoint](https://developers.cloudflare.com/artifacts/api/rest-api/#list-repos) accepts `search`, `sort` and `direction`. The binding reference lists only `limit` and `cursor`. Check matching fields, case sensitivity and final-page behavior on the deployed binding. If needed, merge and filter authorized results on the Worker before paging. Request binding parity if that requires scanning every repository per query.
3. **File finder.** The binding's `readTree` returns one level. Prefer an upstream recursive listing for `paths`. If the SDK traverses trees, bound concurrency, honor cancellation and cache complete results by authorized repository and commit hash. Measure requests and latency on a repository larger than Kumo's fallback limit. Keep ordinary folder navigation usable if indexing fails.
4. **Changed files.** Verify that the commit loader returns the full list of changed files. If necessary, compare tree entries by hash in the Worker and skip unchanged subtrees. Verify rename support separately.
5. **Viewer access.** Determine effective access from the authenticated application's policy and repository restrictions. A repository's `read_only` flag cannot describe every viewer's permissions. Apply access checks before computing search results, counts or continuations, and recheck any request made with an old cursor or raw URL.

## 4. Verify before release

1. Compile the integration above against the built SDK and a CLI-installed block with `strict`, `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. Check that every loader is assignable without casts. Also render a custom UI using only the individual hooks with Kumo absent.
2. Exercise an authenticated client and Worker together. Without a provider, expect only the list request on mount. Open a nested README, text and binary files, a branch containing a slash, the finder and a commit. Confirm raw bytes stay on the original revision after a push. Check empty repositories and denied access, including a 403 after a successful read. Verify both sides of a branch and tag name collision.
3. Test cancellation during navigation, two simultaneous subscribers, a failed page and retry, a push between history pages, duplicate repo names across namespaces and a session switch. Confirm that the default requests never write data or issue credentials.
4. Test repository searches with zero matches, a match beyond the first unfiltered page, exactly one full page and one extra match. Only the last case should have a continuation. Include description-only matches and verify that hidden namespace names alone never match. Changing the query or authorized scope must discard the previous cursor.
5. Compare a new repository configured with `main`, a missing branch in a populated repository, a missing repository, an empty folder, a directory opened as a file, a missing file, denied access and a temporary failure. Only the new repository should show the empty repository state.
6. Find a nested file in a repository with more than 256 directories. Simulate an incomplete index. If the tree fallback also hits its limit, the finder must report a failure and ordinary folder navigation must still work. Check a root commit, merge, rename, shallow import and a large commit. Verify that the count and every changed path match Git.
7. Run the Kumo checks below from this repo's root. They exercise the packed CLI and the proposed declarations without installing the SDK. Run the real SDK integration separately before changing the preview label.

```sh
pnpm --filter @cloudflare/kumo build
pnpm --filter @cloudflare/kumo test tests/imports/artifacts-install.test.ts src/blocks/artifacts
```

For compatibility changes, compare [loader arguments, props and response shapes](./artifacts-types.ts) and [request scheduling and pagination](./artifacts-data.ts). Update this contract and the [installation guide](../../../../kumo-docs-astro/src/pages/blocks/artifacts.mdx) together.

## 5. Follow-up work

These proposals sit outside the read-only loader declarations above. Keep the default integration working without them.

### Browsing large or changing repositories

- **Paged path search.** For repositories where a full index is impractical, request `searchPaths({ ref, query, limit, cursor })` upstream. Search filenames and paths at one commit. Collect all pages inside the adapter. Passing a single results page to `paths` would make the sidebar incomplete.
- **Large files.** Let the SDK fetch byte size, content type, blob hash, binary status and optional line count before fetching text. Support authorized streaming for raw views and downloads. Kumo currently requires complete `file.contents` even when it skips rendering. Extend the file result and viewer together, then verify that opening an oversized file transfers no body until the user requests it.
- **Consistent revisions.** Kumo already pins history continuations to the first page's head hash. Extend that behavior to the tree, finder, README, file and download. Resolve the ref when selected and again on refresh. Share the hash across concurrent reads and keep the branch name in the UI. Test a push between opening a folder and downloading a file. All views should advance together on refresh. Previously issued raw URLs must still identify the original bytes.

### Opt-in permissions and tokens

- **Application and SDK.** Expose effective permissions per viewer and repository for reading, cloning, pushing, forking, deleting, listing tokens, minting read or write tokens and revoking tokens. Check create and import permissions at namespace scope. Enforce every action on the server, including after access changes.
- **Kumo.** Map permissions to action callbacks. Show first-push instructions only with a usable remote and write access.
- **Token history.** The [REST token list](https://developers.cloudflare.com/artifacts/api/rest-api/#list-tokens-for-a-repo) defaults to active tokens. Request `state=all` and collect every page. Verify equivalent binding coverage. Return metadata only and revoke by public ID. Test an expired-only repository and a multi-page list. Kumo sorts active tokens first and shows the empty state only when there are no tokens. Allow optional display names in a future version.
- **Clone credentials.** The [Workers binding](https://developers.cloudflare.com/artifacts/api/workers-binding/) defaults token creation to write access. Explicitly request `read` unless the application opts into write tokens and the viewer is authorized. Mint only on an explicit copy action, set a short lifetime and return the scope and expiry with the one-time plaintext. Keep credentials out of list results, caches and logs.

### Agent identity and live updates

- **Attribution.** Preserve Git author and committer. If upstream supplies a verified push actor, expose its stable ID, actor type, display name and optional avatar separately. A human can push an agent's commit and vice versa. Keep Kumo's author lookup and `[bot]` heuristic as display fallbacks.
- **Updates.** Use [Artifacts event subscriptions](https://developers.cloudflare.com/artifacts/guides/event-subscriptions/) for pushes, repository creation, deletion and imports. Verify branch creation and deletion coverage. Let an authenticated Worker forward authorized change notifications to an optional SDK subscription. Offer a refresh when new commits arrive and preserve the open revision until the user accepts.
