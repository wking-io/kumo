import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ArtifactsError,
  ArtifactsFile,
  ArtifactsListLoader,
  ArtifactsLoader,
  ArtifactsLoaders,
  ArtifactsPage,
  ArtifactsProps,
  ArtifactsToken,
  ArtifactsRefs,
  ArtifactsRepo,
  ArtifactsRepoTarget,
  ArtifactsTreeEntry,
} from "./artifacts-types";
import {
  findReadme,
  joinPath,
  type ArtifactsResolvedLocation,
} from "./artifacts-utils";

/** A path from the repository root, without the leading `/` some APIs add. */
export const repoPath = (path: string) => path.replace(/^\//, "");

// =============================================================================
// Derived repository state
// =============================================================================

/** The repository's default branch: `refs`, then the repo's metadata, then `"main"`. */
export function resolveDefaultBranch(
  refs?: ArtifactsRefs | null,
  repo?: Pick<ArtifactsRepo, "default_branch"> | null,
): string {
  return refs?.defaultBranch || repo?.default_branch || "main";
}

/** The ref on screen by name; `""` or `undefined` means the default branch. */
export function resolveCurrentRef(
  ref: string | undefined,
  refs?: ArtifactsRefs | null,
  repo?: Pick<ArtifactsRepo, "default_branch"> | null,
): string {
  return ref || resolveDefaultBranch(refs, repo);
}

/** Derive display state from loaded values without depending on the request lifecycle. */
export function deriveRepoState(
  location: ArtifactsResolvedLocation | null,
  {
    refs,
    repo,
    readme,
    file,
    entries,
  }: {
    refs?: ArtifactsRefs | undefined;
    repo?: ArtifactsRepo | undefined;
    readme?: ArtifactsTreeEntry | undefined;
    file?: ArtifactsFile | undefined;
    entries?: readonly ArtifactsTreeEntry[] | undefined;
  },
) {
  return {
    defaultBranch: resolveDefaultBranch(refs, repo),
    currentRef: resolveCurrentRef(location?.ref, refs, repo),
    isEmptyRepo: Boolean(
      location &&
      !location.ref &&
      !location.path &&
      !location.file &&
      (refs
        ? refs.defaultBranch === null
        : entries?.length === 0 && !repo?.default_branch),
    ),
    readme,
    readmePath:
      location && readme ? joinPath(location.path, readme.name) : undefined,
    openFile:
      location?.file && file && repoPath(file.path) === location.file
        ? file
        : undefined,
  };
}

/** The list loads on mount. The switcher waits for its first open. */
export function useRepositories(
  load: ArtifactsLoaders["repos"],
  namespaces: readonly string[],
  generation: number,
  paused = false,
) {
  return usePage(
    load,
    { namespaces },
    generation,
    (repo) => JSON.stringify([repo.namespace, repo.name]),
    undefined,
    paused,
  );
}

/** Share the current revision across the header, tabs and file views. */
export function useArtifactsData(
  loaders: ArtifactsProps,
  target: ArtifactsRepoTarget | null,
  location: ArtifactsResolvedLocation | null,
  showIndex: boolean,
  generation: number,
) {
  const revision = target && location && { ...target, ref: location.ref };
  const files = location?.tab === "files";
  const repo = useLoader(loaders.repo, target, generation);
  const refs = useLoader(loaders.refs, target, generation);
  const commits = usePage(
    loaders.commits,
    revision,
    generation,
    (commit) => commit.hash,
    (head) => ({ ref: head.hash }),
    location?.tab !== "commits",
  );
  const commit = useLoader(
    loaders.commit,
    target && location?.commit ? { ...target, hash: location.commit } : null,
    generation,
  );
  const tokens = useTokens(
    loaders,
    target,
    location?.tab === "tokens",
    generation,
  );
  // A tab change hides these resources. Keep the last exact key so returning
  // to the same revision can display it without another loading screen.
  const paths = useLoader(loaders.paths, revision, generation, {
    paused: !files || !showIndex,
  });
  // A file only needs its siblings when the full index is unavailable.
  const folder = revision && location && { ...revision, path: location.path };
  const needTree =
    files &&
    (!location.file ||
      (showIndex && (!loaders.paths || Boolean(paths?.error && !paths.data))));
  const tree = useLoader(loaders.tree, folder, generation, {
    paused: !needTree,
  });
  const readme = location?.file ? undefined : findReadme(tree?.data);
  const path =
    location?.file || (folder && readme && joinPath(folder.path, readme.name));
  // One request identity for the README preview and its Code tab.
  const file = useLoader(
    loaders.file,
    revision && path ? { ...revision, path } : null,
    generation,
    { paused: !files },
  );
  return {
    repoState: deriveRepoState(location, {
      repo: repo?.data,
      refs: refs?.data,
      entries: tree?.data,
      file: file?.data,
      readme,
    }),
    repo,
    refs,
    commits,
    commit,
    paths,
    tree,
    file,
    tokens,
  };
}

/** A write belongs to the repository, even if its Tokens tab is temporarily hidden. */
function useTokens(
  { tokens: loader, onRevokeToken }: ArtifactsProps,
  target: ArtifactsRepoTarget | null,
  visible: boolean,
  generation: number,
) {
  const scope = loader && target ? JSON.stringify(target) : null;
  const resource = useRequest<readonly ArtifactsToken[]>(
    visible ? scope : null,
    generation,
    async (signal) => {
      const page = await loader!(target!, { signal });
      // Snapshot each answer. An in-memory loader can mutate and return the
      // same array after minting a token, even when its contents have changed.
      return ("items" in page ? page.items : page).map((token) => ({
        ...token,
      }));
    },
  );

  const [mutation, setMutation] = useState<{
    scope: string;
    pending: string | null;
    revoked: ReadonlySet<string>;
  }>();
  if (mutation && mutation.scope !== scope) setMutation(undefined);
  const inFlight = useRef<symbol | null>(null);
  useEffect(
    () => () => {
      inFlight.current = null;
    },
    [scope],
  );

  // A successful revoke is final, even if a following read fails or lags.
  const revoked = mutation?.revoked;
  const data = useMemo(() => {
    if (!revoked?.size) return resource?.data;
    return resource?.data?.map((token) =>
      token.state === "active" && revoked.has(token.id)
        ? { ...token, state: "revoked" as const }
        : token,
    );
  }, [resource?.data, revoked]);
  if (!resource || !scope || !target) return undefined;

  const revoke = async (id: string) => {
    if (!onRevokeToken || inFlight.current || revoked?.has(id)) return;
    const request = Symbol();
    inFlight.current = request;
    setMutation({ scope, pending: id, revoked: revoked ?? new Set() });
    try {
      await onRevokeToken(id, target);
      if (inFlight.current !== request) return;
      await resource.refetch();
      if (inFlight.current === request) {
        setMutation({
          scope,
          pending: null,
          revoked: new Set(revoked).add(id),
        });
      }
    } catch (cause) {
      if (inFlight.current === request) setMutation(mutation);
      throw cause;
    } finally {
      if (inFlight.current === request) inFlight.current = null;
    }
  };
  return { ...resource, data, revoke, revoking: mutation?.pending };
}

/** Internal request state. Consumers only supply async functions. */
export interface ArtifactsResource<T> {
  data?: T | undefined;
  error?: ArtifactsError;
  isLoading?: boolean;
  isFetching?: boolean;
  refetch?: () => Promise<void>;
}

export interface ArtifactsLoadedList<T> extends ArtifactsResource<
  ArtifactsPage<T>
> {
  loadMore: () => void;
  failed?: "initial" | "more" | undefined;
  retry: () => void;
}

type LoadMode = "first" | "refresh" | "more";
interface Result<T> extends ArtifactsResource<T> {
  key: string | null;
  fetching?: LoadMode;
  failed?: LoadMode;
}
function toError(cause: unknown): ArtifactsError {
  if (
    cause &&
    typeof cause === "object" &&
    "message" in cause &&
    typeof cause.message === "string"
  ) {
    const code = "code" in cause ? cause.code : undefined;
    return typeof code === "string" || typeof code === "number"
      ? { message: cause.message, code }
      : { message: cause.message };
  }
  return { message: String(cause) };
}

/** `before`, then the items of `after` not already in it. */
function mergeItems<T>(
  before: readonly T[],
  after: readonly T[],
  getKey: (item: T) => string,
) {
  const seen = new Set(before.map(getKey));
  const merged = [...before];
  for (const item of after) {
    const key = getKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

function usePage<T, Args extends object>(
  loader: ArtifactsListLoader<T, Args> | undefined,
  args: Args | null,
  generation: number,
  getKey: (item: T) => string,
  pin?: (head: T) => Partial<Args>,
  paused = false,
): ArtifactsLoadedList<T> | undefined {
  // The pinned ref, raw offset and cursor describe the same server snapshot.
  // A newer first page can change both the visible head and the row count.
  type Page = ArtifactsPage<T> & {
    continuation?: { head: T | undefined; offset: number };
  };
  const result = useRequest<Page>(
    loader && args ? JSON.stringify(args) : null,
    generation,
    async (signal, mode, old) => {
      const more = mode === "more" && old;
      const head = more ? (old.continuation?.head ?? old.items[0]) : undefined;
      const offset = more ? (old.continuation?.offset ?? old.items.length) : 0;
      const page = await loader!(
        {
          ...args!,
          ...(head && pin?.(head)),
          offset,
          cursor: more ? old.cursor : undefined,
        },
        { signal },
      );
      if (more)
        return {
          ...page,
          continuation: { head, offset: offset + page.items.length },
          items: mergeItems(old.items, page.items, getKey),
        };
      if (mode === "refresh" && old?.continuation && page.hasMore) {
        // Only an incomplete first page needs the previously loaded tail.
        const items = mergeItems(page.items, old.items, getKey);
        return {
          ...old,
          ...(page.totalCount !== undefined && { totalCount: page.totalCount }),
          items,
          continuation:
            pin || old.cursor
              ? old.continuation
              : { head: items[0], offset: items.length },
        };
      }
      return page;
    },
    { paused },
  );
  if (!result) return undefined;
  const { load, failed, ...resource } = result;
  return {
    ...resource,
    loadMore: () => load("more"),
    failed: failed && (failed === "more" ? "more" : "initial"),
    retry: () => load(failed ?? "first"),
  };
}

interface RequestOptions {
  paused?: boolean;
}

function useLoader<T, Args>(
  loader: ArtifactsLoader<T, Args> | undefined,
  args: Args | null,
  generation: number,
  options?: RequestOptions,
): ArtifactsResource<T> | undefined {
  return useRequest<T>(
    loader && args ? JSON.stringify(args) : null,
    generation,
    (signal) => loader!(args!, { signal }),
    options,
  );
}

/**
 * Arguments identify the request. Inline loaders may change on every render.
 * Cancel on navigation and retain the current result during a refresh.
 */
function useRequest<T>(
  key: string | null,
  generation: number,
  request: (
    signal: AbortSignal,
    mode: LoadMode,
    previous: T | undefined,
  ) => Promise<T>,
  { paused = false }: RequestOptions = {},
) {
  const [state, setState] = useState<Result<T>>({ key: null });
  // Drop the previous key before rendering children. A quick A → B → A
  // must not reuse A just because B never finished loading.
  if (state.key !== null && state.key !== key) setState({ key: null });
  const latest = useRef({ key, state, request });
  latest.current = { key, state, request };
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    async (mode: LoadMode) => {
      if (key === null || key !== latest.current.key) return;
      const { state: previous, request: run } = latest.current;
      const data = previous.key === key ? previous.data : undefined;
      if (pending.current && (mode !== "first" || previous.failed)) return;
      if (mode === "more" && !data) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      // A new key already renders as loading. Only a reload has a visible
      // transition. Keep the previous error and controls mounted on retry.
      if (previous.key === key) {
        setState(
          previous.failed === mode
            ? { ...previous, fetching: mode }
            : { key, data, fetching: mode },
        );
      }
      try {
        const next = await run(controller.signal, mode, data);
        if (!controller.signal.aborted) setState({ key, data: next });
      } catch (cause) {
        if (!controller.signal.aborted)
          setState({ key, data, failed: mode, error: toError(cause) });
      } finally {
        if (pending.current === controller) pending.current = null;
      }
    },
    [key],
  );

  const refreshed = useRef(generation);
  useEffect(() => {
    const cached = latest.current.state;
    if (
      key !== null &&
      !paused &&
      (cached.fetching || cached.data === undefined)
    ) {
      // A paused continuation resumes at its own cursor, never at page one.
      refreshed.current = generation;
      void load(cached.fetching ?? "first");
    }
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [load, key, paused]);
  useEffect(() => {
    if (paused || refreshed.current === generation) return;
    refreshed.current = generation;
    void load("refresh");
  }, [load, generation, paused]);

  if (key === null) return undefined;
  const current: Result<T> =
    state.key === key ? state : { key, fetching: "first" };
  // Keep mounted rows (and the sidebar's scroll position) while paused.
  if (paused && current.data === undefined) return undefined;
  return {
    ...current,
    isLoading: current.data === undefined && !current.error,
    isFetching: Boolean(current.fetching) && !paused,
    load,
    refetch: () => load("first"),
  };
}
