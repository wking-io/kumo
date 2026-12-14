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
  files?: readonly Change[];
  truncated?: boolean;
  omittedFiles?: number;
  parentMissing?: boolean;
};

export interface ArtifactsLoaders {
  repos: Load<{ namespaces: readonly string[] } & Paging, Page<Repo>>;
  searchRepos: Load<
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

- **Scope.** `namespaces: []` and `namespace: ""` select the configured default. Resolve explicit arguments first, then the client or provider default, then the Worker's binding. A list spanning namespaces returns each row's namespace and one opaque continuation cursor. Preserve repositories with identical names in different namespaces.
- **Repository search.** `searchRepos` can share the list endpoint with `repos`. Pass the trimmed `query` to the API and match names, descriptions and visible namespaces case-insensitively across the authorized scope **before** paging. Each query has its own offset, cursor and optional `totalCount` of matches. Use a continuation that guarantees another match, or read one matching row beyond the page limit and leave it for the next page. A full page alone never implies `hasMore`. Return `{ items: [], hasMore: false, totalCount: 0 }` for no matches. If the API lacks search, the SDK can do this work on the Worker. Until complete search is available, custom adapters should omit `searchRepos` so Kumo filters only loaded rows.
- **Revision.** `ref: ""` means the repository's default branch. Accept branch names, tags and commit hashes. `path: ""` means the root folder. Paths are relative to the repo root. Preserve slashes in refs and round-trip spaces, Unicode, `#` and `?` in names.
- **Empty repositories.** When there is no head commit, return `{ defaultBranch: null, branches: [], tags: [] }`, empty root entries and paths, and `{ items: [], hasMore: false }` for history. Keep authorization failures and missing repositories distinct from an empty repository.
- **Folders and files.** `tree` returns immediate children. The SDK supplies `paths` with every repository-relative file path, including nested files, so search can use one complete index even in large repositories. Custom Kumo integrations may omit either listing loader. The block also accepts `paths` alone for listings when file type metadata and empty folders are unnecessary. With only `tree`, the first search walks up to 256 directories including the root. The same `file` loader serves READMEs. Return the requested path, decoded UTF-8 text or an empty string with `isBinary: true`, and a same-origin raw URL for previews and downloads when available. Pin the URL to the resolved revision and recheck access on every read.
- **Pages.** Return one page per call. First call uses `offset: 0` and no cursor. Prefer the returned cursor for repository pages. For commit history honor the supplied offset and ref, including the first page's head hash on later calls. Return newest first. Set `hasMore` accurately, even for a full final page. Omit absent optional result fields for strict TypeScript callers.
- **Commits.** Use ISO 8601 strings or Unix seconds. Include changed paths and statuses relative to the first parent when available. Mark incomplete results with `truncated`, `omittedFiles` or `parentMissing` as applicable. The browser needs no patches or blob contents for this view.
- **Errors.** Reject with an `Error` carrying a safe message and a stable `code`. Use `FORBIDDEN` or `403` when the caller cannot open a repository. The browser then offers only Back to repositories when a list is available. Preserve `IS_DIRECTORY` so a file link to a folder can redirect, and distinguish it from `NOT_FOUND`. Propagate aborts through Effect and fetch. An aborted request must never populate the cache or trigger a retry.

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

| Query hook                                                  | Result in `data`                                                |
| ----------------------------------------------------------- | --------------------------------------------------------------- |
| `useRepos()` or `useRepos({ query: "docs" })`               | `Page<Repo>`                                                    |
| `useRepo("my-project")`                                     | `Repo`                                                          |
| `useRefs("my-project")`                                     | `Refs`                                                          |
| `useTree("my-project", { ref: "main" })`                    | `readonly Entry[]`, with optional `path` defaulting to the root |
| `useFile("my-project", { ref: "main", path: "README.md" })` | `FileResult`                                                    |
| `usePaths("my-project", { ref: "main" })`                   | `readonly string[]`                                             |
| `useCommits("my-project")`                                  | `Page<Commit>`, also accept `{ ref }`                           |
| `useCommit("my-project", hash)`                             | `Detail`                                                        |

Each result exposes `data?: T`, `error: Error | null`, `isLoading`, `isFetching` and `refetch()`. Lists also expose `loadMore()`, append distinct rows and retry a failed continuation without losing the first page. Set `isLoading` only during the initial fetch. Preserve data on a same-key refetch failure. Clear unrelated data immediately when the key changes.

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
- Follow the [Workers binding reference](https://developers.cloudflare.com/artifacts/api/workers-binding/). Scope disposable repo handles to the request. Translate list cursors and log offsets, resolve folder paths to tree hashes and map the empty ref to HEAD. A null file read may mean a missing path or a directory. Check the tree to decide. Derive operations such as recursive paths and changed files in the SDK. Verify ref enumeration against the available backend before claiming full support.
- Use the same access checks for raw downloads as for file reads. Serve repository-controlled active content as downloads with safe response headers. Keep sensitive error details on the server.

## 4. Verify before release

1. Compile the integration above against the built SDK and a CLI-installed block with `strict`, `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. Check that every loader is assignable without casts. Also render a custom UI using only the individual hooks with Kumo absent.
2. Exercise an authenticated client and Worker together. Without a provider, expect only the list request on mount. Open a nested README, text and binary files, a branch containing a slash, the finder and a commit. Confirm raw bytes stay on the original revision after a push. Check empty repositories and denied access.
3. Test cancellation during navigation, two simultaneous subscribers, a failed page and retry, a push between history pages, duplicate repo names across namespaces and a session switch. Confirm that the default requests never write data or issue credentials.
4. Test repository searches with zero matches, a match beyond the first unfiltered page, exactly one full page and one extra match. Only the last case should have a continuation. Changing the query must discard the previous cursor.
5. Run the Kumo checks below from this repo's root. They exercise the packed CLI and the proposed declarations without installing the SDK. Run the real SDK integration separately before changing the preview label.

```sh
pnpm --filter @cloudflare/kumo build
pnpm --filter @cloudflare/kumo test tests/imports/artifacts-install.test.ts src/blocks/artifacts
```

For compatibility changes, compare [loader arguments, props and response shapes](./artifacts-types.ts) and [request scheduling and pagination](./artifacts-data.ts). Update this contract and the [installation guide](../../../../kumo-docs-astro/src/pages/blocks/artifacts.mdx) together.
