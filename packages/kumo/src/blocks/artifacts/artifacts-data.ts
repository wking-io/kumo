import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ArtifactsCommit,
  ArtifactsError,
  ArtifactsFile,
  ArtifactsListLoader,
  ArtifactsLoader,
  ArtifactsLoaders,
  ArtifactsPage,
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
    commits,
  }: {
    refs?: ArtifactsRefs | undefined;
    repo?: ArtifactsRepo | undefined;
    readme?: ArtifactsTreeEntry | undefined;
    file?: ArtifactsFile | undefined;
    commits?: ArtifactsPage<ArtifactsCommit> | undefined;
  },
) {
  return {
    defaultBranch: resolveDefaultBranch(refs, repo),
    currentRef: resolveCurrentRef(location?.ref, refs, repo),
    isEmptyRepo: Boolean(
      location &&
      !location.ref &&
      !location.path &&
      commits?.items.length === 0,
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

/** The list and the switcher each load only while mounted. */
export function useRepositories(
  load: ArtifactsLoaders["repos"],
  namespaces: readonly string[],
  generation: number,
) {
  return usePage(load, { namespaces }, generation, (repo) =>
    JSON.stringify([repo.namespace, repo.name]),
  );
}

/** Share the current revision across the header, tabs and file views. */
export function useArtifactsData(
  loaders: ArtifactsLoaders,
  target: ArtifactsRepoTarget | null,
  location: ArtifactsResolvedLocation | null,
  showIndex: boolean,
  generation: number,
) {
  const revision = target && location && { ...target, ref: location.ref };
  const files = location?.tab === "files" ? revision : null;
  const repo = useLoader(loaders.repo, target, generation);
  const refs = useLoader(loaders.refs, target, generation);
  const commits = usePage(
    loaders.commits,
    location?.tab === "tokens" ? null : revision,
    generation,
    (commit) => commit.hash,
    (head) => ({ ref: head.hash }),
  );
  const commit = useLoader(
    loaders.commit,
    target && location?.commit ? { ...target, hash: location.commit } : null,
    generation,
  );
  const tokens = useLoader(
    loaders.tokens,
    location?.tab === "tokens" ? target : null,
    generation,
  );
  // Keep the fallback folder usable until the index retry succeeds.
  const paths = useLoader(loaders.paths, files, generation, {
    paused: !showIndex,
    keepErrorWhileFetching: true,
  });
  // On a file, only a failed index needs a fallback list of siblings.
  const folder =
    files && location && (!location.file || (paths?.error && !paths.data))
      ? { ...files, path: location.path }
      : null;
  const tree = useLoader(loaders.tree, folder, generation);
  const readme = location?.file ? undefined : findReadme(tree?.data);
  const path =
    location?.file || (folder && readme && joinPath(folder.path, readme.name));
  // One request identity for the README preview and its Code tab.
  const file = useLoader(
    loaders.file,
    files && path ? { ...files, path } : null,
    generation,
  );
  return {
    repoState: deriveRepoState(location, {
      repo: repo?.data,
      refs: refs?.data,
      commits: commits?.data,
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
    tokens: tokens && {
      ...tokens,
      data:
        tokens.data && "items" in tokens.data ? tokens.data.items : tokens.data,
    },
  };
}

/** Internal request state. Consumers only supply async functions. */
export interface ArtifactsResource<T> {
  data?: T | undefined;
  error?: ArtifactsError;
  isLoading?: boolean;
  isFetching?: boolean;
  refetch?: () => void;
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
  return [...before, ...after.filter((item) => !seen.has(getKey(item)))];
}

function usePage<T, Args extends object>(
  loader: ArtifactsListLoader<T, Args> | undefined,
  args: Args | null,
  generation: number,
  getKey: (item: T) => string,
  pin?: (head: T) => Partial<Args>,
): ArtifactsLoadedList<T> | undefined {
  type Page = ArtifactsPage<T> & { paged?: boolean };
  const result = useRequest<Page>(
    loader && args ? JSON.stringify(args) : null,
    generation,
    async (signal, mode, old) => {
      const more = mode === "more" && old;
      const head = more && old.items[0];
      const page = await loader!(
        {
          ...args!,
          ...(head && pin?.(head)),
          offset: more ? old.items.length : 0,
          cursor: more ? old.cursor : undefined,
        },
        { signal },
      );
      if (more)
        return {
          ...page,
          paged: true,
          items: mergeItems(old.items, page.items, getKey),
        };
      if (mode === "refresh" && old?.paged) {
        // Keep the cursor and tail of a list whose older pages are already visible.
        return {
          ...old,
          ...(page.totalCount !== undefined && { totalCount: page.totalCount }),
          items: mergeItems(page.items, old.items, getKey),
        };
      }
      return page;
    },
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
  keepErrorWhileFetching?: boolean;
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
  { keepErrorWhileFetching = false, paused = false }: RequestOptions = {},
) {
  const [state, setState] = useState<Result<T>>({ key: null });
  const latest = useRef({ key, state, request });
  latest.current = { key, state, request };
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    async (mode: LoadMode) => {
      if (key === null || key !== latest.current.key) return;
      const { state: previous, request: run } = latest.current;
      const data = previous.key === key ? previous.data : undefined;
      if (mode === "refresh" && pending.current) return;
      if (mode === "more" && !data) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      setState(
        keepErrorWhileFetching && previous.key === key
          ? { ...previous, isFetching: true }
          : { key, data, isFetching: true },
      );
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
    [key, keepErrorWhileFetching],
  );

  const refreshed = useRef(generation);
  useEffect(() => {
    const cached = latest.current.state;
    if (key === null || (paused && cached.key !== key)) {
      setState((previous) =>
        previous.key === null ? previous : { key: null },
      );
    } else if (!paused && (cached.key !== key || cached.isFetching)) {
      // Reuse a finished index on reopen. Restart an interrupted request.
      refreshed.current = generation;
      void load("first");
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
    state.key === key ? state : { key, isFetching: true };
  // Keep mounted rows (and the sidebar's scroll position) while paused.
  if (paused && current.data === undefined) return undefined;
  return {
    ...current,
    isLoading: current.data === undefined && !current.error,
    load,
    refetch: () => load("first"),
  };
}
