import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ArtifactsDataName,
  ArtifactsProps,
  ArtifactsRepoArgs,
  ArtifactsResolvedProps,
} from "./artifacts-context";
import type {
  ArtifactsError,
  ArtifactsFile,
  ArtifactsListResource,
  ArtifactsPage,
  ArtifactsRefs,
  ArtifactsRepo,
  ArtifactsResource,
  ArtifactsTreeEntry,
} from "./artifacts-types";
import {
  findReadme,
  joinPath,
  type ArtifactsResolvedLocation,
} from "./artifacts-utils";

/**
 * The root's data layer: one row per data prop, the hook that turns each
 * prop into a resource for the current place, and the repository state the
 * parts derive from that data. Thin on purpose: the caller's loaders or
 * resources (an SDK store) own caching; this only keys calls by their
 * arguments, aborts stale ones, keeps data while the same key reloads, and
 * pages lists.
 */

// =============================================================================
// Paths
// =============================================================================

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

/** What the parts read about the open repository, derived once per render. */
export interface ArtifactsRepoState {
  defaultBranch: string;
  /** `location.ref`, with `""` resolved to the default branch. */
  currentRef: string;
  /** The default branch's root has no commits: show the empty state, not a tree. */
  isEmptyRepo: boolean;
  /** The open folder's README entry, once its tree has loaded. */
  readme?: ArtifactsTreeEntry;
  /** That README's path from the repository root. */
  readmePath?: string;
  /** The loaded `file`, only once it is the open file (not one a resource lags on). */
  openFile?: ArtifactsFile;
}

export function deriveRepoState(
  location: ArtifactsResolvedLocation | null,
  data: Pick<
    ArtifactsResolvedProps,
    "repo" | "refs" | "tree" | "commits" | "file"
  >,
): ArtifactsRepoState {
  const refs = data.refs?.data;
  const repo = data.repo?.data;
  const readme = location ? findReadme(data.tree?.data) : undefined;
  const loaded = data.file?.data;
  return {
    defaultBranch: resolveDefaultBranch(refs, repo),
    currentRef: resolveCurrentRef(location?.ref, refs, repo),
    isEmptyRepo: Boolean(
      location &&
      !location.ref &&
      !location.path &&
      data.commits?.data?.items.length === 0,
    ),
    readme,
    readmePath: readme && joinPath(location!.path, readme.name),
    openFile:
      location?.file && loaded && repoPath(loaded.path) === location.file
        ? loaded
        : undefined,
  };
}

// =============================================================================
// Data props: one row each
// =============================================================================

/** Where the block is, as the data rows read it. */
export interface ArtifactsDataPlace {
  location: ArtifactsResolvedLocation | null;
  creating: boolean;
  /** Whether Find a file is open (the raw state, before `paths` gating). */
  finderOpen: boolean;
  namespaces: readonly string[];
  /** The open repository as loader arguments; `null` outside one. */
  repo: ArtifactsRepoArgs | null;
}

type Loaded = Partial<Record<ArtifactsDataName, ArtifactsResource<unknown>>>;

interface Paging {
  /** Identifies an item, so overlapping pages never show it twice. */
  getKey: (item: never) => string;
  /**
   * Extra arguments for later pages, read from the first one. Commits pin
   * `ref` to the newest hash, so a push while paging cannot shift the pages.
   */
  pin?: (first: ArtifactsPage<never>) => Record<string, unknown>;
}

interface DataRow {
  /** The root prop: a resource or a loader. */
  source: (props: ArtifactsProps) => unknown;
  /**
   * The loader's arguments for this place, or `null` when the place has
   * none (no file open). `loaded` holds the rows above this one.
   */
  args: (place: ArtifactsDataPlace, loaded: Loaded) => object | null;
  /** The place's own view shows it, so it loads with no part asking. */
  shownAt?: (place: ArtifactsDataPlace) => boolean;
  /** Rows this one can't load without; asking for it asks for them. */
  requires?: ArtifactsDataName[];
  /** Set for lists: `loadMore` pages them. */
  paging?: Paging;
  /** Reshapes the resource for the parts. */
  select?: (resource: ArtifactsResource<unknown>) => ArtifactsResource<unknown>;
}

const refArgs = ({ location, repo }: ArtifactsDataPlace) =>
  location && repo ? { ...repo, ref: location.ref } : null;
const onFiles = ({ location }: ArtifactsDataPlace) => location?.tab === "files";
const inFolder = (place: ArtifactsDataPlace) =>
  onFiles(place) && !place.location?.file;

/**
 * Every data prop. Rows run in this order, so a row's `args` can read the
 * rows above it (`readme` reads `tree`). A loader runs when its place shows
 * it (`shownAt`), or a mounted part asks with `useNeed`, and `args` is not
 * `null`. Resources are passed through as they are.
 */
export const ARTIFACTS_DATA: { [Name in ArtifactsDataName]: DataRow } = {
  repos: {
    source: (props) => props.repos,
    args: ({ namespaces }) => ({ namespaces }),
    shownAt: ({ location, creating }) => !location && !creating,
    paging: {
      getKey: (repo: ArtifactsRepo) => `${repo.namespace ?? ""}/${repo.name}`,
    },
  },
  repo: {
    source: (props) => props.repo,
    args: ({ repo }) => repo,
    shownAt: ({ repo }) => repo !== null,
  },
  refs: {
    source: (props) => props.refs,
    args: ({ repo }) => repo,
    shownAt: ({ repo }) => repo !== null,
  },
  commits: {
    source: (props) => props.commits,
    args: refArgs,
    // Files show the head commit; Commits show the history.
    shownAt: ({ location }) => Boolean(location && location.tab !== "tokens"),
    paging: {
      getKey: (commit: { hash: string }) => commit.hash,
      pin: (first: ArtifactsPage<{ hash: string }>) =>
        first.items[0] ? { ref: first.items[0].hash } : {},
    },
  },
  tree: {
    source: (props) => props.tree,
    args: (place) => {
      const at = refArgs(place);
      return at && { ...at, path: place.location!.path };
    },
    shownAt: inFolder,
  },
  readme: {
    // Left out, a `file` loader reads it.
    source: (props) =>
      props.readme ??
      (typeof props.file === "function" ? props.file : undefined),
    args: (place, loaded) => {
      const at = refArgs(place);
      const entry = findReadme(
        loaded.tree?.data as readonly ArtifactsTreeEntry[] | undefined,
      );
      return at && entry
        ? { ...at, path: joinPath(place.location!.path, entry.name) }
        : null;
    },
    shownAt: inFolder,
    requires: ["tree"],
  },
  file: {
    source: (props) => props.file,
    args: (place) => {
      const at = refArgs(place);
      const file = place.location?.file;
      return at && file ? { ...at, path: file } : null;
    },
    shownAt: ({ location }) => Boolean(location?.file),
  },
  paths: {
    source: (props) => props.paths,
    args: refArgs,
    shownAt: (place) => onFiles(place) && place.finderOpen,
  },
  commit: {
    source: (props) => props.commit,
    args: ({ location, repo }) =>
      location?.commit && repo ? { ...repo, hash: location.commit } : null,
    shownAt: ({ location }) => Boolean(location?.commit),
  },
  tokens: {
    source: (props) => props.tokens,
    args: ({ repo }) => repo,
    shownAt: ({ location }) => location?.tab === "tokens",
    // An SDK `useTokens()` page or a plain array.
    select: (resource) => {
      const data = resource.data as
        | readonly unknown[]
        | ArtifactsPage<unknown>
        | undefined;
      return {
        ...resource,
        data: data && "items" in data ? data.items : data,
      };
    },
  },
};

const DATA_NAMES = Object.keys(ARTIFACTS_DATA) as ArtifactsDataName[];

/**
 * The rows to load: those the place shows, those a mounted part asked for
 * (`needs` counts the parts), and whatever those require.
 */
export function dataDemand(
  place: ArtifactsDataPlace,
  needs: Partial<Record<ArtifactsDataName, number>>,
): Set<ArtifactsDataName> {
  const demand = new Set<ArtifactsDataName>();
  const add = (name: ArtifactsDataName) => {
    if (demand.has(name)) return;
    demand.add(name);
    ARTIFACTS_DATA[name].requires?.forEach(add);
  };
  for (const name of DATA_NAMES) {
    if ((needs[name] ?? 0) > 0 || ARTIFACTS_DATA[name].shownAt?.(place)) {
      add(name);
    }
  }
  return demand;
}

/** The data props as resources for `place`, which props were given, and `refresh`. */
export function useArtifactsData(
  props: ArtifactsProps,
  place: ArtifactsDataPlace,
  needs: Partial<Record<ArtifactsDataName, number>>,
) {
  const [generation, setGeneration] = useState(0);
  const demand = dataDemand(place, needs);
  const loaded: Loaded = {};
  const has = {} as Record<ArtifactsDataName, boolean>;
  for (const name of DATA_NAMES) {
    const row = ARTIFACTS_DATA[name];
    const source = row.source(props);
    has[name] = source !== undefined;
    // A hook in a loop: `DATA_NAMES` never changes, so every render calls
    // the same hooks in the same order.
    const resource = useLoader(
      source,
      demand.has(name) ? row.args(place, loaded) : null,
      generation,
      row.paging,
    );
    loaded[name] = resource && row.select ? row.select(resource) : resource;
  }

  // Resources reload themselves through `refetch`; loaders through `generation`.
  const latest = useRef({ props, loaded });
  latest.current = { props, loaded };
  const refresh = useCallback(() => {
    setGeneration((n) => n + 1);
    const { props: now, loaded: shown } = latest.current;
    for (const name of DATA_NAMES) {
      if (typeof ARTIFACTS_DATA[name].source(now) !== "function") {
        shown[name]?.refetch?.();
      }
    }
  }, []);

  return {
    // Every key is set, so spreading it over the root's props replaces them all.
    resources: loaded as {
      [Name in ArtifactsDataName]-?: ArtifactsResolvedProps[Name];
    },
    has,
    refresh,
  };
}

// =============================================================================
// Loaders: keyed by arguments, aborted when stale, paged
// =============================================================================

/**
 * Which request of a paged list failed: page 1 (the first load, a reload or
 * a refresh) or Load more.
 */
export type ArtifactsFailedPage = "initial" | "more";

/** A paged list as the block's loaders return it. */
export interface ArtifactsLoadedList<T> extends ArtifactsListResource<T> {
  /** The request that failed, while `error` is set. */
  failed?: ArtifactsFailedPage;
  /** Repeats the request that failed. */
  retry?: () => void;
}

/**
 * The failed request of a paged list and how to repeat it, or `null`. With
 * a loader the hook knows; a resource doesn't say, so rows on screen mean
 * Load more failed.
 */
export function pagedListFailure<T>(
  list: ArtifactsLoadedList<T> | undefined,
): { page: ArtifactsFailedPage; retry?: () => void } | null {
  if (!list?.error) return null;
  const page =
    list.failed ?? ((list.data?.items.length ?? 0) > 0 ? "more" : "initial");
  const retry =
    list.retry ??
    (page === "more" ? (list.loadMore ?? list.refetch) : list.refetch);
  return { page, retry };
}

/** How a load was asked for: on its own, by the root's refresh, or by Load more. */
type LoadMode = "first" | "refresh" | "more";

interface LoadState {
  key: string | null;
  data?: unknown;
  error?: ArtifactsError | null;
  fetching: boolean;
  /** The request that failed, so Try again repeats it. */
  failed?: LoadMode;
  cursor?: string;
  /** Extra arguments for later pages, from the first page. */
  pin?: Record<string, unknown>;
  /** A page after the first has loaded, so a refresh keeps the later pages. */
  paged?: boolean;
}

type AnyLoader = (
  args: object,
  options: { signal: AbortSignal },
) => Promise<unknown>;

const toError = (cause: unknown): ArtifactsError =>
  cause instanceof Error ? cause : { message: String(cause) };

/**
 * A loader's cache key: its arguments, which hold the namespace, so
 * switching namespace never shows the last one's data.
 */
const loaderKey = (args: unknown) => JSON.stringify(args);

/** `before`, then the items of `after` not already in it. */
function mergeItems<T>(
  before: readonly T[],
  after: readonly T[],
  getKey: (item: T) => string,
) {
  const seen = new Set(before.map(getKey));
  return [...before, ...after.filter((item) => !seen.has(getKey(item)))];
}

/** The state once a load of `mode` returned `result`. */
function settle(
  was: LoadState | undefined,
  key: string,
  result: unknown,
  mode: LoadMode,
  paging: Paging | undefined,
): LoadState {
  const done = { key, error: null, fetching: false, failed: undefined };
  if (!paging) return { ...done, data: result };
  const getKey = paging.getKey as (item: unknown) => string;
  const page = result as ArtifactsPage<unknown>;
  const old = was?.data as ArtifactsPage<unknown> | undefined;
  if (mode === "more" && old) {
    return {
      ...was,
      ...done,
      cursor: page.cursor,
      paged: true,
      data: { ...page, items: mergeItems(old.items, page.items, getKey) },
    };
  }
  if (mode === "refresh" && old && was?.paged) {
    // Keep the pages after the first; new items go on top.
    return {
      ...was,
      ...done,
      pin: paging.pin?.(page as ArtifactsPage<never>),
      data: {
        ...old,
        totalCount: page.totalCount ?? old.totalCount,
        items: mergeItems(page.items, old.items, getKey),
      },
    };
  }
  return {
    ...done,
    cursor: page.cursor,
    pin: paging.pin?.(page as ArtifactsPage<never>),
    data: page,
  };
}

/**
 * A data prop as a resource. A loader runs when `args` is not `null` and
 * its key changes; the latest loader is always the one called, through a
 * ref, so an inline function does not reload on every render. `generation`
 * reloads in place (the root's refresh), keeping what is on screen. With
 * `paging`, `loadMore` calls the loader with `offset` and `cursor` and
 * appends, and `retry` repeats whichever request failed.
 */
function useLoader(
  source: unknown,
  args: object | null,
  generation: number,
  paging: Paging | undefined,
): ArtifactsLoadedList<unknown> | ArtifactsResource<unknown> | undefined {
  const loader =
    typeof source === "function" ? (source as AnyLoader) : undefined;
  const latest = useRef({ loader, paging });
  latest.current = { loader, paging };
  const key = loader && args ? loaderKey(args) : null;
  const [state, setState] = useState<LoadState>({
    key: null,
    fetching: false,
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const [version, setVersion] = useState(0);
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    (mode: LoadMode) => {
      const run = latest.current.loader;
      if (key === null || !run || !args) return;
      const was = stateRef.current.key === key ? stateRef.current : undefined;
      const items = (was?.data as ArtifactsPage<unknown> | undefined)?.items;
      if (mode === "more" && !items) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      // Keep what is on screen while the same place reloads.
      setState((now) => ({
        ...(now.key === key ? now : { key }),
        error: null,
        failed: undefined,
        fetching: true,
      }));
      const call = !latest.current.paging
        ? args
        : mode === "more"
          ? { ...args, ...was?.pin, offset: items!.length, cursor: was?.cursor }
          : { ...args, offset: 0, cursor: undefined };
      run(call, { signal: controller.signal }).then(
        (result) => {
          if (controller.signal.aborted) return;
          setState((now) =>
            settle(
              now.key === key ? now : undefined,
              key,
              result,
              mode,
              latest.current.paging,
            ),
          );
        },
        (cause: unknown) => {
          if (controller.signal.aborted) return;
          setState((now) => ({
            ...(now.key === key ? now : {}),
            key,
            error: toError(cause),
            fetching: false,
            failed: mode,
          }));
        },
      );
    },
    // `args` is read through `key`, its JSON.
    [key],
  );

  const refreshed = useRef(generation);
  useEffect(() => {
    // A first load already has the latest data: no refresh on top of it.
    refreshed.current = generation;
    load("first");
    return () => pending.current?.abort();
    // `generation` is read here, not followed: the next effect follows it.
  }, [load, version]);
  useEffect(() => {
    if (refreshed.current === generation) return;
    refreshed.current = generation;
    load("refresh");
  }, [load, generation]);

  const refetch = useCallback(() => setVersion((n) => n + 1), []);
  const loadMore = useCallback(() => load("more"), [load]);
  const retry = useCallback(
    () => load(stateRef.current.failed ?? "first"),
    [load],
  );

  if (!loader) {
    return source as ArtifactsResource<unknown> | undefined;
  }
  if (key === null) return undefined;
  const current: LoadState =
    state.key === key ? state : { key, fetching: true };
  const resource = {
    data: current.data,
    error: current.error ?? null,
    isLoading: current.data === undefined && !current.error,
    isFetching: current.fetching,
    refetch,
  };
  if (!paging) return resource;
  return {
    ...resource,
    data: current.data as ArtifactsPage<unknown> | undefined,
    loadMore,
    failed: current.failed && (current.failed === "more" ? "more" : "initial"),
    retry,
  };
}
