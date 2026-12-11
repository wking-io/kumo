import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type AnchorHTMLAttributes,
  type ElementType,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  MagnifyingGlassIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { Banner } from "../../components/banner";
import { Empty } from "../../components/empty";
import { InputGroup } from "../../components/input-group";
import { Loader, SkeletonLine } from "../../components/loader";
import { cn } from "../../utils/cn";
import { useLinkComponent } from "../../utils/link-provider";
import {
  ARTIFACTS_DEFAULT_LABELS,
  type ArtifactsLabels,
} from "./artifacts-labels";
import type {
  ArtifactsAuthor,
  ArtifactsCloneCommands,
  ArtifactsCloneInput,
  ArtifactsCommit,
  ArtifactsCommitDetail,
  ArtifactsCreateRepoInput,
  ArtifactsError,
  ArtifactsFile,
  ArtifactsListResource,
  ArtifactsLocation,
  ArtifactsPage,
  ArtifactsNewToken,
  ArtifactsPerson,
  ArtifactsRefs,
  ArtifactsRepo,
  ArtifactsResource,
  ArtifactsTokenScope,
  ArtifactsToken,
  ArtifactsTreeEntry,
  ArtifactsRepoTarget,
  ArtifactsRepoLocation,
} from "./artifacts-types";
import {
  findReadme,
  formatLocation,
  isCreateLocation,
  joinPath,
  resolveLocation,
  sameLocation,
  type ArtifactsResolvedLocation,
} from "./artifacts-utils";

// =============================================================================
// Data: a resource or a loader
// =============================================================================

/** What the repository list loader gets: the namespaces to list. */
export interface ArtifactsReposArgs {
  /**
   * Every namespace on the root (an SDK `listReposAcross` fits with
   * several). Empty when the root has no `namespace`.
   */
  namespaces: string[];
}

/** What a loader for one repository gets. */
export interface ArtifactsRepoArgs {
  /** The repository's namespace; `""` when the root has none. */
  namespace: string;
  repo: string;
}
/** What a loader for a ref of a repository gets. `ref` is `""` for the default branch. */
export interface ArtifactsRefArgs extends ArtifactsRepoArgs {
  ref: string;
}
/** What a folder or file loader gets. `path` is from the repository root. */
export interface ArtifactsPathArgs extends ArtifactsRefArgs {
  path: string;
}
/** What a commit loader gets. */
export interface ArtifactsCommitArgs extends ArtifactsRepoArgs {
  hash: string;
}
/** What `loadAuthors` gets: the authors on screen it has not been asked about yet. */
export interface ArtifactsAuthorsArgs {
  people: ArtifactsPerson[];
}
/** What a list loader gets on top: where the next page starts. */
export interface ArtifactsPageArgs {
  /** Items already loaded. `0` for the first page. */
  offset: number;
  /** The `cursor` the last page returned, if any. */
  cursor?: string;
}

/** Abort `signal` fires once the block no longer needs the result. */
export type ArtifactsLoader<T, Args> = (
  args: Args,
  options: { signal: AbortSignal },
) => Promise<T>;

/** A data prop: a resource you load, or a loader the block calls. */
export type ArtifactsData<T, Args> =
  | ArtifactsResource<T>
  | ArtifactsLoader<T, Args>;

/** A list loader returns one page; return a `cursor` to get it back for the next page. */
export type ArtifactsListLoader<T, Args> = ArtifactsLoader<
  ArtifactsPage<T> & { cursor?: string },
  Args & ArtifactsPageArgs
>;

/** A list prop: a list resource you load, or a page loader the block calls. */
export type ArtifactsListData<T, Args> =
  | ArtifactsListResource<T>
  | ArtifactsListLoader<T, Args>;

interface LoadState<T> {
  key: string | null;
  data?: T;
  error?: ArtifactsError | null;
  fetching: boolean;
}

const toError = (cause: unknown): ArtifactsError =>
  cause instanceof Error ? cause : { message: String(cause) };

/**
 * A loader's cache key: its arguments, which hold the namespace, so
 * switching namespace never shows the last one's data.
 */
const loaderKey = (args: unknown) => JSON.stringify(args);

/**
 * A data prop as a resource. A loader runs when `args` is not `null` and its
 * key changes; the latest loader is always the one called, through a ref,
 * so an inline function does not reload on every render. `generation`
 * reloads in place (the root's refresh), keeping what is on screen.
 */
function useData<T, Args>(
  source: ArtifactsData<T, Args> | undefined,
  args: Args | null,
  generation: number,
): ArtifactsResource<T> | undefined {
  const loader = typeof source === "function" ? source : undefined;
  const latest = useRef(loader);
  latest.current = loader;
  const key = loader && args ? loaderKey(args) : null;
  const [state, setState] = useState<LoadState<T>>({
    key: null,
    fetching: false,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (key === null || !latest.current || !args) return undefined;
    const controller = new AbortController();
    // Keep what is on screen while the same place reloads.
    setState((prev) => ({
      key,
      data: prev.key === key ? prev.data : undefined,
      error: null,
      fetching: true,
    }));
    latest.current(args, { signal: controller.signal }).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({ key, data, error: null, fetching: false });
        }
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) {
          setState((prev) => ({
            ...prev,
            key,
            error: toError(cause),
            fetching: false,
          }));
        }
      },
    );
    return () => controller.abort();
    // `args` is read through `key`, its JSON.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version, generation]);

  const refetch = useCallback(() => setVersion((n) => n + 1), []);
  if (!loader) return source as ArtifactsResource<T> | undefined;
  if (key === null) return undefined;
  const current =
    state.key === key
      ? state
      : { data: undefined, error: null, fetching: true };
  return {
    data: current.data,
    error: current.error,
    isLoading: current.data === undefined && !current.error,
    isFetching: current.fetching,
    refetch,
  };
}

interface ListState<T> extends LoadState<ArtifactsPage<T>> {
  cursor?: string;
  /** Extra arguments for later pages, from the first page. */
  pin?: Record<string, unknown>;
}

interface ListOptions<T> {
  /** Identifies an item, so overlapping pages never show it twice. */
  getKey: (item: T) => string;
  /**
   * Extra arguments for later pages, read from the first one. Commits pin
   * `ref` to the newest hash, so a push while paging cannot shift the pages.
   */
  pin?: (first: ArtifactsPage<T>) => Record<string, unknown>;
}

/** `before`, then the items of `after` not already in it. */
function mergeItems<T>(before: T[], after: T[], getKey: (item: T) => string) {
  const seen = new Set(before.map(getKey));
  return [...before, ...after.filter((item) => !seen.has(getKey(item)))];
}

/**
 * `useData` for lists. `loadMore` calls the loader with `offset` and
 * `cursor` and appends; a refresh reloads the first page and keeps the
 * pages after it.
 */
function useListData<T, Args>(
  source: ArtifactsListData<T, Args> | undefined,
  args: Args | null,
  generation: number,
  { getKey, pin }: ListOptions<T>,
): ArtifactsListResource<T> | undefined {
  const loader = typeof source === "function" ? source : undefined;
  const latest = useRef(loader);
  latest.current = loader;
  const options = useRef({ getKey, pin });
  options.current = { getKey, pin };
  const key = loader && args ? loaderKey(args) : null;
  const [state, setState] = useState<ListState<T>>({
    key: null,
    fetching: false,
  });
  const stateRef = useRef(state);
  stateRef.current = state;
  const [version, setVersion] = useState(0);
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    (mode: "first" | "more" | "refresh") => {
      if (key === null || !latest.current || !args) return;
      const prev = stateRef.current.key === key ? stateRef.current : null;
      const more = mode === "more" && prev?.data;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      setState((was) => ({
        ...(was.key === key ? was : { data: undefined, cursor: undefined }),
        key,
        error: null,
        fetching: true,
      }));
      const pageArgs = more
        ? {
            ...args,
            ...prev.pin,
            offset: prev.data?.items.length ?? 0,
            cursor: prev.cursor,
          }
        : { ...args, offset: 0, cursor: undefined };
      latest
        .current(pageArgs as Args & ArtifactsPageArgs, {
          signal: controller.signal,
        })
        .then(
          (page) => {
            if (controller.signal.aborted) return;
            const { getKey: keyOf, pin: pinOf } = options.current;
            setState((was) => {
              const old = was.key === key ? was.data : undefined;
              if (mode === "more" && old) {
                return {
                  ...was,
                  fetching: false,
                  error: null,
                  cursor: page.cursor,
                  data: {
                    ...page,
                    items: mergeItems(old.items, page.items, keyOf),
                  },
                };
              }
              if (
                mode === "refresh" &&
                old &&
                old.items.length > page.items.length
              ) {
                // Keep the pages after the first; new items go on top.
                return {
                  ...was,
                  fetching: false,
                  error: null,
                  pin: pinOf?.(page),
                  data: {
                    ...old,
                    totalCount: page.totalCount ?? old.totalCount,
                    items: mergeItems(page.items, old.items, keyOf),
                  },
                };
              }
              return {
                key,
                fetching: false,
                error: null,
                cursor: page.cursor,
                pin: pinOf?.(page),
                data: page,
              };
            });
          },
          (cause: unknown) => {
            if (!controller.signal.aborted) {
              setState((was) => ({
                ...was,
                key,
                error: toError(cause),
                fetching: false,
              }));
            }
          },
        );
    },
    // `args` is read through `key`, its JSON.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  useEffect(() => {
    load("first");
    return () => pending.current?.abort();
  }, [load, version]);

  const refreshed = useRef(generation);
  useEffect(() => {
    if (refreshed.current === generation) return;
    refreshed.current = generation;
    load("refresh");
  }, [load, generation]);

  const refetch = useCallback(() => setVersion((n) => n + 1), []);
  const loadMore = useCallback(() => load("more"), [load]);

  if (!loader) return source as ArtifactsListResource<T> | undefined;
  if (key === null) return undefined;
  const current =
    state.key === key
      ? state
      : { data: undefined, error: null, fetching: true };
  return {
    data: current.data,
    error: current.error,
    isLoading: current.data === undefined && !current.error,
    isFetching: current.fetching,
    refetch,
    loadMore,
  };
}

// =============================================================================
// Authors: getAuthor, then loadAuthors in batches, then the defaults
// =============================================================================

/** `undefined`: not answered yet. `null`: answered with nothing (or failed). */
type AuthorAnswer = ArtifactsAuthor | null | undefined;

const emailKey = (email: string) => email.trim().toLowerCase();

/**
 * One per root, so answers outlive navigation. People asked for in the same
 * render go out in one `loadAuthors` call on the next task.
 */
function createAuthorStore(
  getLoader: () => ArtifactsProps["loadAuthors"] | undefined,
) {
  const answers = new Map<string, ArtifactsAuthor | null>();
  const queued = new Map<string, ArtifactsPerson>();
  const asked = new Set<string>();
  const listeners = new Set<() => void>();
  const controllers = new Set<AbortController>();
  let scheduled = false;

  const flush = () => {
    scheduled = false;
    const loader = getLoader();
    const people = [...queued.values()];
    queued.clear();
    if (!loader || people.length === 0) return;
    const keys = people.map((person) => emailKey(person.email));
    keys.forEach((key) => asked.add(key));
    const controller = new AbortController();
    controllers.add(controller);
    const settle = (found: Record<string, ArtifactsAuthor | undefined>) => {
      controllers.delete(controller);
      if (controller.signal.aborted) return;
      people.forEach((person, index) => {
        const key = keys[index]!;
        asked.delete(key);
        answers.set(key, found[person.email] ?? found[key] ?? null);
      });
      listeners.forEach((listener) => listener());
    };
    loader({ people }, { signal: controller.signal }).then(
      (found) => settle(found ?? {}),
      // Avatars are decoration: a failed lookup keeps the initials.
      () => settle({}),
    );
  };

  return {
    get: (email: string): AuthorAnswer => answers.get(emailKey(email)),
    request: (person: ArtifactsPerson) => {
      const key = emailKey(person.email);
      if (answers.has(key) || asked.has(key) || queued.has(key)) return;
      queued.set(key, person);
      if (!scheduled) {
        scheduled = true;
        setTimeout(flush, 0);
      }
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Drops calls in flight; their people can be asked for again. */
    abort: () => {
      controllers.forEach((controller) => controller.abort());
      controllers.clear();
      asked.clear();
    },
  };
}

export type ArtifactsAuthorStore = ReturnType<typeof createAuthorStore>;

/** An author as the block shows them, every field filled in. */
export interface ArtifactsShownAuthor {
  name: string;
  avatarUrl?: string;
  agent: boolean;
  href?: string;
}

/** `dependabot[bot]`-style names and emails, the git convention for bots. */
const looksLikeBot = (person: ArtifactsPerson) =>
  /\[bot\]/i.test(person.name) || /\[bot\]@/i.test(person.email);

/**
 * How the block shows `person`: `getAuthor` first, then what `loadAuthors`
 * answered, then the git name and the `[bot]` check. Asks `loadAuthors` only
 * when `getAuthor` gave neither a photo nor an agent flag.
 */
export function useAuthor(person: ArtifactsPerson): ArtifactsShownAuthor {
  const { props, authors } = useArtifacts();
  const own = props.getAuthor?.(person);
  const ask = Boolean(props.loadAuthors) && !own?.avatarUrl && !own?.agent;
  useEffect(() => {
    if (ask) authors.request(person);
    // A person is their email and name.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, authors, person.email, person.name]);
  const loaded = useSyncExternalStore(
    authors.subscribe,
    () => (ask ? authors.get(person.email) : undefined),
    // The server never asks, so it renders what `getAuthor` gives.
    () => undefined,
  );
  return {
    name: own?.name ?? loaded?.name ?? person.name,
    avatarUrl: own?.avatarUrl ?? loaded?.avatarUrl,
    agent: own?.agent ?? loaded?.agent ?? looksLikeBot(person),
    href: own?.href ?? loaded?.href,
  };
}

/** The root's props with every data prop as a resource for the current place. */
export interface ArtifactsResolvedProps extends Omit<
  ArtifactsProps,
  | "repos"
  | "repo"
  | "refs"
  | "tree"
  | "readme"
  | "file"
  | "paths"
  | "commits"
  | "commit"
  | "tokens"
> {
  repos?: ArtifactsListResource<ArtifactsRepo>;
  repo?: ArtifactsResource<ArtifactsRepo>;
  refs?: ArtifactsResource<ArtifactsRefs>;
  tree?: ArtifactsResource<ArtifactsTreeEntry[]>;
  readme?: ArtifactsResource<ArtifactsFile>;
  file?: ArtifactsResource<ArtifactsFile>;
  paths?: ArtifactsResource<string[]>;
  commits?: ArtifactsListResource<ArtifactsCommit>;
  commit?: ArtifactsResource<ArtifactsCommitDetail>;
  tokens?: ArtifactsResource<ArtifactsToken[]>;
  /** The Tokens tab shows: the root has `tokens`. Same as `has.tokens`. */
  hasTokens: boolean;
  /**
   * Which data props the root was given. A part whose data is missing hides
   * the control that needs it (no `paths`, no "Find a file"), so nothing
   * waits for data that will never come.
   */
  has: Record<ArtifactsDataName, boolean>;
}

/** The root's data props. */
export type ArtifactsDataName =
  | "repos"
  | "repo"
  | "refs"
  | "tree"
  | "readme"
  | "file"
  | "paths"
  | "commits"
  | "commit"
  | "tokens";

// =============================================================================
// Root props
// =============================================================================

/** How a navigation happened. */
export interface ArtifactsNavigateDetails {
  /**
   * True when the move corrects the last one (a link that named a folder as
   * a file), so a router should replace the history entry instead of adding
   * one.
   */
  replace: boolean;
}

/** What `renderCode` gets. */
export interface ArtifactsRenderCodeInput {
  /** Path from the repository root; its extension names the language. */
  path: string;
  contents: string;
  /** `contents` split into lines, without a trailing empty line. */
  lines: string[];
  /**
   * The file is long, so `contents` and `lines` hold only its start; the
   * block shows "Show all" under it.
   */
  truncated: boolean;
}

/**
 * Which files a preview is for. Names and extensions ignore case. When
 * several previews match, the most specific wins: a name, then the longest
 * extension (`geo.json` before `json`), then `test` alone. On a tie a
 * preview you add wins over a built-in.
 */
export interface ArtifactsPreviewMatch {
  /** Whole file names, such as `"Dockerfile"` or `"package.json"`. */
  names?: string[];
  /** Extensions without the dot. A compound one such as `"geo.json"` is allowed. */
  extensions?: string[];
  /**
   * A last check on the loaded file, such as sniffing its contents. With
   * `names` or `extensions` it must pass as well; alone, it is the least
   * specific match.
   */
  test?: (file: ArtifactsFile) => boolean;
}

/** What a preview's `render` gets. */
export interface ArtifactsPreviewInput {
  /** Path from the repository root. */
  path: string;
  /** The file's text. Empty for binary files. */
  text: string;
  /** Where the raw bytes are (`ArtifactsFile.url`), when the loader gave one. Fetch it for bytes. */
  url?: string;
  /** Bytes. */
  size: number;
  /** The loaded file, as the `file` prop gave it. */
  file: ArtifactsFile;
  /**
   * Where a link in the file points inside the repository, as written
   * (`../src/index.ts`, `docs/`). Render it with `<Artifacts.Link to={...}>`.
   * `null` for web links, anchors, other schemes and links that leave the
   * repository: render web links yourself, the rest as text.
   */
  linkTo: (href: string) => ArtifactsLocation | null;
}

/**
 * A Preview for some kind of file, shown next to its Code (`renderCode`).
 * Built-ins are in `ARTIFACTS_DEFAULT_PREVIEWS`; see `previews`.
 */
export interface ArtifactsPreview {
  /** Names the preview: its key in `previews`, and `data-preview` on the file view. */
  id: string;
  /** Which files it previews. */
  match: ArtifactsPreviewMatch;
  /**
   * What it reads. `"text"` (the default) skips binary files and asks before
   * previewing more than `maxBytes`. `"url"` needs `ArtifactsFile.url` and
   * is skipped without one, so the next match, or the code, shows instead.
   */
  needs?: "text" | "url";
  /** A file bigger than this many bytes asks before it renders. Default 1 MB for text, none for URLs. */
  maxBytes?: number;
  /** The switch's name for this view. Default `labels.preview`. */
  label?: string;
  /**
   * Renders the preview. It may suspend, such as a `React.lazy` component
   * that loads a heavy library: the block shows a loading state meanwhile,
   * and if it throws, a note with a switch back to the code.
   */
  render: (input: ArtifactsPreviewInput) => ReactNode;
}

/** The built-in previews' ids: the keys `previews` autocompletes. */
export type ArtifactsPreviewId =
  | "markdown"
  | "svg"
  | "image"
  | "csv"
  | "json"
  | "pdf"
  | "audio"
  | "video"
  | "html";

/**
 * One entry of `previews`. For a built-in: `false` turns it off, `true`
 * turns it on (for opt-in ones such as `html`), a render function replaces
 * how it draws, and an object is merged over it (`{ maxBytes }`). For a new
 * id: an object with `match` and `render`.
 */
export type ArtifactsPreviewSetting =
  | boolean
  | ArtifactsPreview["render"]
  | Partial<Omit<ArtifactsPreview, "id">>;

/** Previews by id, merged over `ARTIFACTS_DEFAULT_PREVIEWS`. See `previews`. */
export type ArtifactsPreviews = {
  [id in ArtifactsPreviewId]?: ArtifactsPreviewSetting;
} & { [id: string]: ArtifactsPreviewSetting | undefined };

export interface ArtifactsProps {
  // --- Navigation -----------------------------------------------------------

  /**
   * Where the block is: a repository and the place in it, `{ view: "create" }`
   * for the create form, or `null` for the repository list. Pass it with
   * `onLocationChange` to keep it in your own state or router. Left out, the
   * block keeps track itself.
   */
  location?: ArtifactsLocation | null;
  /** Where an uncontrolled block starts. Default `null`, the repository list. */
  defaultLocation?: ArtifactsLocation | null;
  /**
   * Called whenever the user goes somewhere else, before the block shows it.
   * Fetch the data for `location` here, or write it to your router.
   */
  onLocationChange?: (
    location: ArtifactsLocation | null,
    details: ArtifactsNavigateDetails,
  ) => void;
  /**
   * Builds the URL for a location. With it, every place the block links to
   * renders as a real link (through Kumo's `LinkProvider`), so it can be
   * opened in a new tab or copied. A plain click still goes through
   * `onLocationChange`. Without it, links render as buttons.
   */
  getHref?: (location: ArtifactsLocation | null) => string;
  /** Whether "Find a file" is open. Pair with `onFinderOpenChange`. */
  finderOpen?: boolean;
  /** Whether "Find a file" starts open. Default `false`. */
  defaultFinderOpen?: boolean;
  /** Called when "Find a file" opens or closes. Load `paths` once it is open. */
  onFinderOpenChange?: (open: boolean) => void;

  // --- Data: a resource, or a loader the block calls ------------------------
  //
  // Each takes either a resource you load (an SDK hook result fits where its
  // arguments match), or an async function the block calls with the place it
  // needs, only when a part on screen needs it. Loaders are keyed by their
  // arguments and `namespace`. Leave a prop out and the control that needs it
  // is hidden.

  /** The repository list. An SDK `useRepos()` result fits; pass `loadMore` for paging. */
  repos?: ArtifactsListData<ArtifactsRepo, ArtifactsReposArgs>;
  /** The open repository. An SDK `useRepo()` result fits. */
  repo?: ArtifactsData<ArtifactsRepo, ArtifactsRepoArgs>;
  /** Its branches and tags, for the ref picker. An SDK `useRefs()` result fits. */
  refs?: ArtifactsData<ArtifactsRefs, ArtifactsRepoArgs>;
  /**
   * The open folder's entries (`location.path` at `location.ref`). The block
   * asks by path; the SDK's `useTree()` reads by tree hash, so use a loader
   * that walks the path (see the docs' SDK recipe).
   */
  tree?: ArtifactsData<ArtifactsTreeEntry[], ArtifactsPathArgs>;
  /**
   * The open folder's README, rendered under its entries. A loader gets the
   * README's path; with a resource, find it with `findReadme(tree.data)`.
   * Left out, a `file` loader reads it.
   */
  readme?: ArtifactsData<ArtifactsFile, ArtifactsPathArgs>;
  /**
   * The open file (`location.file`). An SDK `useFile()` result fits once
   * you pass it a branch name: `ref` is `""` for the default branch.
   */
  file?: ArtifactsData<ArtifactsFile, ArtifactsPathArgs>;
  /** Every file path at `location.ref`. Shows "Find a file"; a loader runs once it opens. */
  paths?: ArtifactsData<string[], ArtifactsRefArgs>;
  /**
   * History at `location.ref`, newest first. Shows the Commits tab and the
   * head commit over the file list. `useCommits()` fits once `loadOlder` is
   * passed as `loadMore`. A loader's later pages get `ref` pinned to the
   * newest commit's hash, so a push while paging does not repeat commits.
   */
  commits?: ArtifactsListData<ArtifactsCommit, ArtifactsRefArgs>;
  /**
   * The open commit (`location.commit`), with the files it touched. An SDK
   * `useCommitDiff()` result fits. Left out, a commit from `commits` shows
   * without its files.
   */
  commit?: ArtifactsData<ArtifactsCommitDetail, ArtifactsCommitArgs>;
  /**
   * The repository's tokens: an array or a page. Shows the Tokens tab. An
   * SDK `useTokens()` result fits.
   */
  tokens?: ArtifactsData<
    ArtifactsToken[] | ArtifactsPage<ArtifactsToken>,
    ArtifactsRepoArgs
  >;
  /**
   * Reloads what is on screen every this many milliseconds while the page is
   * visible, keeping it shown meanwhile: agents push while people watch.
   * Resources get `refetch` called. Off by default. See also `refresh()` from
   * `useArtifacts()`.
   */
  refreshInterval?: number;

  // --- Actions: each one shows its control when given -----------------------

  /** Shows "New repository". Resolve with the new repo to open it. Reject to show the error. */
  onCreateRepo?: (input: ArtifactsCreateRepoInput) => Promise<{ name: string }>;
  /** Offer Import in the create form. Default `true`. */
  allowImport?: boolean;
  /** Shows Fork. `name` is the new repo's, in the source's namespace. Resolve with the fork to open it. */
  onForkRepo?: (
    name: string,
    source: ArtifactsRepoTarget,
  ) => Promise<{ name: string }>;
  /** Shows Delete. Resolve once the repository is gone; the block goes back to the list. */
  onDeleteRepo?: (repo: string, target: ArtifactsRepoTarget) => Promise<void>;
  /**
   * Shows "Get clone command" in the clone menu. Mint the token on your
   * server, after checking the user may use the repo. Without it, the
   * commands read `$ARTIFACTS_TOKEN`.
   */
  onCreateToken?: (
    scope: ArtifactsTokenScope,
    target: ArtifactsRepoTarget,
  ) => Promise<ArtifactsNewToken>;
  /** Offer read-write tokens in the clone menu. Default `false`. */
  allowWriteTokens?: boolean;
  /** Shows Revoke on active tokens. */
  onRevokeToken?: (id: string, target: ArtifactsRepoTarget) => Promise<void>;

  // --- Presentation ---------------------------------------------------------

  /** The repository list's title, and the first crumb in a repository. Default `labels.repositories`. */
  title?: string;
  /** Replaces any of the block's copy, to translate or reword it. See `ARTIFACTS_DEFAULT_LABELS`. */
  labels?: Partial<ArtifactsLabels>;
  /**
   * The namespace, or the namespaces the user may see. One shows that
   * namespace's repositories. Several are listed together: each row shows its
   * namespace as a badge (a repository page doesn't), the filter matches
   * namespaces too, repository locations carry `namespace`, and the create
   * form asks where. Loaders get the namespace in their arguments; it is
   * also in the CLI and agent clone commands.
   */
  namespace?: string | readonly string[];
  /** Replaces the clone menu's commands. Return only the ones to change. */
  getCloneCommands?: (
    input: ArtifactsCloneInput,
  ) => Partial<ArtifactsCloneCommands>;
  /**
   * How to show a commit author: a display name, a photo, a profile link, or
   * an agent. Runs while rendering, on the server too, so keep it
   * synchronous: read a map you already have. Fields it leaves out come from
   * `loadAuthors`, then the defaults: the git name, initials in a colour
   * picked from the email, and `[bot]` names marked as agents. The block
   * makes no request of its own: no Gravatar, no third-party images.
   *
   * @example
   * getAuthor={(person) => usersByEmail.get(person.email.toLowerCase())}
   */
  getAuthor?: (person: ArtifactsPerson) => ArtifactsAuthor | undefined;
  /**
   * Looks authors up in the background, in batches. The block collects the
   * authors on screen that `getAuthor` gave no photo and no agent flag, and
   * calls this once with all of them. Answers are kept while the root is
   * mounted, so moving between views does not ask again (a new root `key`
   * does). Return a record keyed by email; leave someone out to keep their
   * initials. A rejection also keeps the initials, without an error.
   * Initials show until the answer and the photo arrive, in the same space,
   * so rows never move. Never called while rendering on the server.
   *
   * @example
   * loadAuthors={async ({ people }, { signal }) => {
   *   const res = await fetch("/api/users/by-email", {
   *     method: "POST",
   *     body: JSON.stringify(people.map((p) => p.email)),
   *     signal,
   *   });
   *   return res.json(); // { "maya@example.com": { name, avatarUrl, href } }
   * }}
   */
  loadAuthors?: ArtifactsLoader<
    Record<string, ArtifactsAuthor | undefined>,
    ArtifactsAuthorsArgs
  >;
  /**
   * Renders a text file: the Code view of every file. The default is plain
   * text with line numbers. Plug in Kumo's `CodeHighlighted` or any
   * highlighter here.
   */
  renderCode?: (input: ArtifactsRenderCodeInput) => ReactNode;
  /**
   * Previews by file type, merged over the built-ins by id (see
   * `ARTIFACTS_DEFAULT_PREVIEWS`: Markdown, SVG, images, CSV/TSV, JSON, PDF,
   * audio, video, and HTML when turned on). A file one matches opens on its
   * Preview, with a Preview / Code switch when it has text; READMEs use them
   * too. Set only what you change.
   *
   * @example
   * previews={{ csv: (input) => <MyTable {...input} /> }} // replace one; the rest stay
   * previews={{ svg: false }}                              // turn one off
   * previews={{ html: true }}                              // turn on an opt-in one
   * previews={{ json: { maxBytes: 5_000_000 } }}           // change one setting
   * previews={{ mermaid: { match: { extensions: ["mmd"] }, render: (input) => <Mermaid {...input} /> } }}
   */
  previews?: ArtifactsPreviews;
  /**
   * Start from the built-in previews. Default `true`; `false` leaves only
   * what `previews` adds or sets to `true`.
   */
  defaultPreviews?: boolean;
  /** Classes for the root element, or a function of its state. */
  className?: PartClassName<ArtifactsRootState>;
  /** Replaces the root element. */
  render?: PartRender<ArtifactsRootState>;
  /** Your own layout of parts. Leave it out for the whole browser. */
  children?: ReactNode;
}

export interface ArtifactsRootState {
  /** What is on screen: the list, the create form, or a repository. */
  view: "list" | "create" | "repo";
  tab: ArtifactsResolvedLocation["tab"] | undefined;
}

// =============================================================================
// Part conventions (Base UI style: className as a function, render prop)
// =============================================================================

/** Classes for a part, or a function of its state. */
export type PartClassName<State> =
  | string
  | ((state: State) => string | undefined);

/**
 * Replaces a part's element. An element gets the part's props merged in;
 * a function gets the props and the part's state and returns the element.
 */
export type PartRender<State> =
  | ReactElement<Record<string, unknown>>
  | ((props: Record<string, unknown>, state: State) => ReactElement);

/** The props every part takes. */
export interface PartProps<State> {
  className?: PartClassName<State>;
  render?: PartRender<State>;
}

/** Renders a part's element with its state classes and `render` override. */
export function renderPart<State>(
  Tag: ElementType,
  {
    render,
    className,
    baseClassName,
    state,
    props,
  }: PartProps<State> & {
    baseClassName?: string;
    state: State;
    props: Record<string, unknown>;
  },
): ReactElement {
  const merged: Record<string, unknown> = {
    ...props,
    className: cn(
      baseClassName,
      props.className as string | undefined,
      typeof className === "function" ? className(state) : className,
    ),
  };
  if (typeof render === "function") return render(merged, state);
  if (isValidElement(render)) {
    const own = render.props;
    const combined: Record<string, unknown> = { ...merged, ...own };
    // Chain event handlers, as Base UI does: the element's own runs first,
    // then the block's unless the element called `preventDefault`.
    for (const name of Object.keys(own)) {
      const mine = own[name];
      const block = merged[name];
      if (
        /^on[A-Z]/.test(name) &&
        typeof mine === "function" &&
        typeof block === "function"
      ) {
        combined[name] = (event: { defaultPrevented?: boolean }) => {
          mine(event);
          if (!event?.defaultPrevented) block(event);
        };
      }
    }
    combined.className = cn(
      merged.className as string,
      own.className as string | undefined,
    );
    return cloneElement(render, combined);
  }
  return <Tag {...merged} />;
}

/** `data-status` for a part that shows one resource. */
export type ArtifactsStatus = "loading" | "error" | "empty" | "ready";

export function statusOf<T>(
  resource: ArtifactsResource<T> | undefined,
  isEmpty: (data: T) => boolean = () => false,
): ArtifactsStatus {
  if (resource?.data !== undefined)
    return isEmpty(resource.data) ? "empty" : "ready";
  if (resource?.error) return "error";
  return "loading";
}

// =============================================================================
// Context
// =============================================================================

export interface ArtifactsContextValue {
  /** Everything passed to the root, with each data prop as a resource for the current place. */
  props: ArtifactsResolvedProps;
  /** The copy, defaults merged with the root's `labels`. */
  labels: ArtifactsLabels;
  /** The current place with its defaults filled in, or `null` for the list. */
  location: ArtifactsResolvedLocation | null;
  /**
   * Goes somewhere else. Calls `onLocationChange`, then updates an
   * uncontrolled block. Focus moves to the new view unless `focus` is false
   * (tabs and the ref picker keep it).
   */
  navigate: (
    next: ArtifactsLocation | null,
    options?: { replace?: boolean; focus?: boolean },
  ) => void;
  /** The href for a place, when the root has `getHref`. */
  hrefFor: (next: ArtifactsLocation | null) => string | undefined;
  /** @internal Fills in the active namespace on relative locations when several namespaces are configured. */
  withNamespace: (next: ArtifactsLocation | null) => ArtifactsLocation | null;
  /** The root's namespaces: none, one, or several (then rows show theirs). */
  namespaces: string[];
  /**
   * The open repository's namespace. On the list, `null` with several
   * namespaces; with one, always that one.
   */
  namespace: string | null;
  /** The open repository, for actions: `{ namespace, repo }`. */
  target: ArtifactsRepoTarget | null;
  /** Whether the create form is showing (`location` is `{ view: "create" }`). */
  creating: boolean;
  /** Opens the create form, or goes back to the list. */
  setCreating: (creating: boolean) => void;
  finderOpen: boolean;
  /** Closing also clears `finderQuery`. */
  setFinderOpen: (open: boolean) => void;
  /** What is typed in the path bar's search field; the Finder lists its matches. */
  finderQuery: string;
  setFinderQuery: (query: string) => void;
  /** Reloads every resource on screen, keeping it shown meanwhile. */
  refresh: () => void;
  /**
   * Asks for a data prop outside the default layout (a repository list in a
   * sidebar next to a repository). Parts call it for themselves; call it in
   * an effect from your own parts. Returns the cleanup.
   */
  need: (name: ArtifactsDataName) => () => void;
  /** @internal Set by `navigate`; the next view to show takes focus. */
  arrival: { current: boolean };
  /** @internal Files opened in this repository, newest first, for Find a file and the phone file sheet. */
  recentFiles: string[];
  /** @internal `loadAuthors` answers for this root. Read them with `useAuthor`. */
  authors: ArtifactsAuthorStore;
}

const ArtifactsContext = createContext<ArtifactsContextValue | null>(null);

/**
 * The block's state, for parts you write yourself: the location, `navigate`,
 * `hrefFor` and the root's data. Call it inside `Artifacts`.
 */
export function useArtifacts(): ArtifactsContextValue {
  const context = useContext(ArtifactsContext);
  if (!context) {
    throw new Error("Artifacts parts must be rendered inside <Artifacts>.");
  }
  return context;
}

/** The copy of the nearest root, or the defaults outside one. */
export function useLabels(): ArtifactsLabels {
  return useContext(ArtifactsContext)?.labels ?? ARTIFACTS_DEFAULT_LABELS;
}

/** A value that is controlled when `value` is not `undefined`. */
function useControllable<T>(
  value: T | undefined,
  defaultValue: T,
): [T, (next: T) => void] {
  const [own, setOwn] = useState(defaultValue);
  const controlled = value !== undefined;
  return [controlled ? value : own, controlled ? () => {} : setOwn];
}

export function ArtifactsProvider({
  props,
  children,
}: {
  props: ArtifactsProps;
  children: ReactNode;
}) {
  const { onLocationChange, getHref, onFinderOpenChange, refreshInterval } =
    props;
  const [current, setCurrent] = useControllable(
    props.location,
    props.defaultLocation ?? null,
  );
  const [finderOpen, setOwnFinder] = useControllable(
    props.finderOpen,
    props.defaultFinderOpen ?? false,
  );
  const [needs, setNeeds] = useState<
    Partial<Record<ArtifactsDataName, number>>
  >({});
  const [generation, setGeneration] = useState(0);
  const arrival = useRef(false);
  const [recent, setRecent] = useState({
    seen: "",
    repo: "",
    files: [] as string[],
  });

  const namespaceKey = JSON.stringify(props.namespace ?? null);
  const namespaces = useMemo(
    () =>
      typeof props.namespace === "string"
        ? [props.namespace]
        : [...(props.namespace ?? [])],
    // The array is read through its JSON, so an inline one is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [namespaceKey],
  );
  const several = namespaces.length > 1;
  // With several, the place says which; a repo link without one is the first's.
  const active: string | null = several
    ? (current?.namespace ??
      (current && !isCreateLocation(current) ? namespaces[0] : null))
    : (namespaces[0] ?? null);
  /** A link inside the current namespace keeps it, with several. */
  const withNamespace = useCallback(
    (next: ArtifactsLocation | null): ArtifactsLocation | null =>
      several && next && !next.namespace && active
        ? { ...next, namespace: active }
        : next,
    [several, active],
  );
  const loadAuthors = useRef(props.loadAuthors);
  loadAuthors.current = props.loadAuthors;
  const [authors] = useState(() =>
    createAuthorStore(() => loadAuthors.current),
  );
  useEffect(() => () => authors.abort(), [authors]);

  const [finderQuery, setFinderQuery] = useState("");
  const setFinderOpen = useCallback(
    (open: boolean) => {
      if (!open) setFinderQuery("");
      onFinderOpenChange?.(open);
      setOwnFinder(open);
    },
    [onFinderOpenChange, setOwnFinder],
  );

  const navigate = useCallback(
    (
      next: ArtifactsLocation | null,
      options?: { replace?: boolean; focus?: boolean },
    ) => {
      arrival.current = options?.focus ?? true;
      // Going anywhere closes the finder, as in the reference.
      if (finderOpen) setFinderOpen(false);
      const to = withNamespace(next);
      onLocationChange?.(to, { replace: options?.replace ?? false });
      setCurrent(to);
    },
    [onLocationChange, setCurrent, finderOpen, setFinderOpen, withNamespace],
  );

  const hrefFor = useCallback(
    (next: ArtifactsLocation | null) => getHref?.(withNamespace(next)),
    [getHref, withNamespace],
  );

  const need = useCallback((name: ArtifactsDataName) => {
    setNeeds((was) => ({ ...was, [name]: (was[name] ?? 0) + 1 }));
    return () => setNeeds((was) => ({ ...was, [name]: (was[name] ?? 1) - 1 }));
  }, []);
  const wants = (name: ArtifactsDataName) => (needs[name] ?? 0) > 0;

  const creating = isCreateLocation(current);
  const location =
    current && !isCreateLocation(current)
      ? resolveLocation(withNamespace(current) as ArtifactsRepoLocation)
      : null;
  // Each file opened goes to the front of the repository's recent files.
  const recentRepo = location
    ? `${location.namespace ?? ""}/${location.repo}`
    : "";
  const seen = `${recentRepo}\n${location?.file ?? ""}`;
  if (seen !== recent.seen) {
    const kept = recent.repo === recentRepo ? recent.files : [];
    const file = location?.file;
    setRecent({
      seen,
      repo: recentRepo,
      files: file
        ? [file, ...kept.filter((f) => f !== file)].slice(0, 5)
        : kept,
    });
  }
  const has: Record<ArtifactsDataName, boolean> = {
    repos: props.repos !== undefined,
    repo: props.repo !== undefined,
    refs: props.refs !== undefined,
    tree: props.tree !== undefined,
    readme: props.readme !== undefined || typeof props.file === "function",
    file: props.file !== undefined,
    paths: props.paths !== undefined,
    commits: props.commits !== undefined,
    commit: props.commit !== undefined,
    tokens: props.tokens !== undefined,
  };
  const repoNamespace = location?.namespace ?? active ?? "";
  const repoArgs = location
    ? { namespace: repoNamespace, repo: location.repo }
    : null;
  const refArgs = location ? { ...repoArgs!, ref: location.ref } : null;
  const onFiles = location?.tab === "files";

  // Each loader runs for the default layout's view that shows its data, or
  // for any part that asked with `need`.
  const repos = useListData(
    props.repos,
    (!location && !creating) || wants("repos") ? { namespaces } : null,
    generation,
    { getKey: (repo) => `${repo.namespace ?? ""}/${repo.name}` },
  );
  const repo = useData(props.repo, repoArgs, generation);
  const refs = useData(props.refs, repoArgs, generation);
  const commits = useListData(
    props.commits,
    location && (location.tab !== "tokens" || wants("commits"))
      ? refArgs
      : null,
    generation,
    {
      getKey: (commit) => commit.hash,
      pin: (first) => (first.items[0] ? { ref: first.items[0].hash } : {}),
    },
  );
  const treeArgs =
    location && ((onFiles && !location.file) || wants("tree"))
      ? { ...refArgs!, path: location.path }
      : null;
  const tree = useData(props.tree, treeArgs, generation);
  const readmeEntry = findReadme(tree?.data);
  const readme = useData(
    props.readme ?? (typeof props.file === "function" ? props.file : undefined),
    treeArgs && readmeEntry
      ? { ...treeArgs, path: joinPath(treeArgs.path, readmeEntry.name) }
      : null,
    generation,
  );
  const file = useData(
    props.file,
    location?.file ? { ...refArgs!, path: location.file } : null,
    generation,
  );
  const paths = useData(
    props.paths,
    location && ((onFiles && finderOpen) || wants("paths")) ? refArgs : null,
    generation,
  );
  const commit = useData(
    props.commit,
    location?.commit ? { ...repoArgs!, hash: location.commit } : null,
    generation,
  );
  const tokenSource = useData(
    props.tokens,
    location && (location.tab === "tokens" || wants("tokens"))
      ? repoArgs
      : null,
    generation,
  );
  // An SDK `useTokens()` page or a plain array.
  const tokenData = tokenSource?.data;
  const tokens = tokenSource && {
    ...tokenSource,
    data: Array.isArray(tokenData) ? tokenData : tokenData?.items,
  };

  // Resources reload themselves through `refetch`; loaders through `generation`.
  const resources = useRef<(ArtifactsResource<unknown> | undefined)[]>([]);
  resources.current = [
    repos,
    repo,
    refs,
    commits,
    tree,
    readme,
    file,
    paths,
    commit,
    tokens,
  ];
  const loaderProps = useRef<unknown[]>([]);
  loaderProps.current = [
    props.repos,
    props.repo,
    props.refs,
    props.commits,
    props.tree,
    props.readme,
    props.file,
    props.paths,
    props.commit,
    props.tokens,
  ];
  const refresh = useCallback(() => {
    setGeneration((n) => n + 1);
    loaderProps.current.forEach((source, index) => {
      if (typeof source !== "function") resources.current[index]?.refetch?.();
    });
  }, []);

  useEffect(() => {
    if (!refreshInterval) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, refreshInterval);
    return () => clearInterval(timer);
  }, [refreshInterval, refresh]);

  const labels = useMemo(
    () =>
      props.labels
        ? { ...ARTIFACTS_DEFAULT_LABELS, ...props.labels }
        : ARTIFACTS_DEFAULT_LABELS,
    [props.labels],
  );

  const value: ArtifactsContextValue = {
    props: {
      ...props,
      repos,
      repo,
      refs,
      tree,
      readme,
      file,
      paths,
      commits,
      commit,
      tokens,
      hasTokens: has.tokens,
      has,
    },
    labels,
    location,
    navigate,
    hrefFor,
    withNamespace,
    namespaces,
    namespace: location ? repoNamespace || null : active,
    target: repoArgs,
    creating,
    setCreating: (open) => navigate(open ? { view: "create" } : null),
    finderOpen: finderOpen && has.paths && location !== null,
    setFinderOpen,
    finderQuery,
    setFinderQuery,
    refresh,
    need,
    arrival,
    recentFiles: recent.files,
    authors,
  };

  return (
    <ArtifactsContext.Provider value={value}>
      {children}
    </ArtifactsContext.Provider>
  );
}

/** Loads `name` while the calling part is mounted, wherever it sits. */
export function useNeed(name: ArtifactsDataName) {
  const { need } = useArtifacts();
  useEffect(() => need(name), [need, name]);
}

/**
 * Moves focus into a view once it is ready, when the user got there through
 * the block (a row, a link, a breadcrumb). Spread the result on the view's
 * element. Focus goes to `[data-artifacts-focus]` inside it, else its first
 * row, else the element.
 */
export function useArrivalFocus(ready: boolean) {
  const { arrival, location, creating } = useArtifacts();
  const id = useId();
  const place = creating ? "create" : formatLocation(location);
  useEffect(() => {
    if (!ready || !arrival.current) return;
    const view = document.querySelector<HTMLElement>(
      `[data-artifacts-view="${CSS.escape(id)}"]`,
    );
    if (!view) return;
    arrival.current = false;
    const target =
      view.querySelector<HTMLElement>("[data-artifacts-focus]") ??
      view.querySelector<HTMLElement>("[data-artifacts-row]") ??
      view;
    target.focus();
  }, [ready, arrival, id, place]);
  return { "data-artifacts-view": id, tabIndex: -1 } as const;
}

// =============================================================================
// Link
// =============================================================================

export interface ArtifactsLinkState {
  /** The link points at the place on screen. */
  current: boolean;
}

export interface ArtifactsLinkProps
  extends
    Omit<
      AnchorHTMLAttributes<HTMLAnchorElement>,
      "href" | "className" | "children"
    >,
    PartProps<ArtifactsLinkState> {
  /** Where the link goes: a location, or `null` for the repository list. */
  to: ArtifactsLocation | null;
  /** Replace the history entry instead of adding one. */
  replace?: boolean;
  /** Move focus into the view it opens. Default `true`; a file tree keeps focus with `false`. */
  focus?: boolean;
  children?: ReactNode;
}

/** True when a click should be left to the browser (new tab, new window, download). */
function isModifiedClick(event: MouseEvent) {
  return (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

/**
 * A link to a place in the block. With `getHref` on the root it renders a
 * real link through Kumo's `LinkProvider`; otherwise a button. A plain click
 * calls `navigate`; a modified click (new tab) is left to the browser.
 */
export function ArtifactsLink({
  to,
  replace,
  focus,
  onClick,
  className,
  render,
  children,
  ...rest
}: ArtifactsLinkProps) {
  const {
    navigate,
    hrefFor,
    withNamespace,
    location,
    props: root,
  } = useArtifacts();
  const LinkComponent = useLinkComponent();
  const href = hrefFor(to);
  const current = sameLocation(location, withNamespace(to));
  const state = { current };
  // A controlled root with no `onLocationChange` leaves links to the router.
  const routerOwnsClicks =
    href !== undefined &&
    root.location !== undefined &&
    root.onLocationChange === undefined;

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    onClick?.(event as MouseEvent<HTMLAnchorElement>);
    if (event.defaultPrevented || routerOwnsClicks) return;
    if (href !== undefined && isModifiedClick(event)) return;
    event.preventDefault();
    navigate(to, { replace, focus });
  };

  const props: Record<string, unknown> = {
    ...rest,
    onClick: handleClick,
    "data-current": current ? "" : undefined,
    "aria-current": current ? "page" : undefined,
    children,
  };

  if (href === undefined) {
    return renderPart("button", {
      render,
      className,
      baseClassName: "cursor-pointer text-left",
      state,
      props: { type: "button", ...props },
    });
  }
  return renderPart(LinkComponent, {
    render,
    className,
    state,
    props: { ...props, href },
  });
}
ArtifactsLink.displayName = "Artifacts.Link";

// =============================================================================
// Shared states: loading, error, empty
// =============================================================================

export function ArtifactsLoading({
  label,
  className,
}: {
  /** Read by screen readers and shown under the spinner. */
  label?: string;
  className?: string;
}) {
  const labels = useLabels();
  return (
    <output
      className={cn(
        "flex flex-col items-center gap-2 px-5 py-9 text-sm text-kumo-subtle",
        className,
      )}
    >
      <Loader />
      <span>{label ?? labels.loading}</span>
    </output>
  );
}
ArtifactsLoading.displayName = "Artifacts.Loading";

// =============================================================================
// Skeletons: each view's loading look, sized like its real rows
// =============================================================================

const TEXT_SIZE = { xs: "text-xs", sm: "text-sm", base: "text-base" } as const;

/** Widths (percent) that repeat down a skeleton list, so rows don't all match. */
export const SKELETON_WIDTHS = [62, 45, 74, 52, 68, 38, 57, 70] as const;

/**
 * Kumo's `SkeletonLine` with a fixed width and shimmer timing: its random
 * defaults would differ between the server and the browser.
 */
export function ArtifactsSkeletonShape({
  className,
  width = 100,
  delay = 0,
}: {
  /** Size and shape, such as `size-4 rounded-full`. */
  className?: string;
  /** Percent of its box. */
  width?: number;
  /** Seconds before the shimmer starts. */
  delay?: number;
}) {
  // Whole numbers only: SkeletonLine floors `random + width`, so 24.8 lands
  // on 24 or 25.
  const percent = Math.round(width);
  return (
    <SkeletonLine
      className={cn("shrink-0", className)}
      minWidth={percent}
      maxWidth={percent}
      minDuration={1.5}
      maxDuration={1.5}
      minDelay={delay}
      maxDelay={delay}
    />
  );
}

/**
 * A bar exactly one line of `size` text tall (`1lh`), so a skeleton row is
 * as tall as the row it stands in for.
 */
export function ArtifactsSkeletonText({
  size = "sm",
  width,
  delay,
  className,
}: {
  size?: keyof typeof TEXT_SIZE;
  /** Percent of the box; size the box with `className`. */
  width: number;
  delay?: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-[1lh] min-w-0 items-center",
        TEXT_SIZE[size],
        className,
      )}
    >
      <ArtifactsSkeletonShape width={width} delay={delay} />
    </div>
  );
}

/**
 * Wraps a view's skeleton: hidden from screen readers, which hear the
 * loading label instead.
 */
export function ArtifactsSkeleton({
  label,
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const labels = useLabels();
  return (
    <div className={className} aria-busy="true" data-artifacts-skeleton="">
      <output className="sr-only">{label ?? labels.loading}</output>
      <div aria-hidden>{children}</div>
    </div>
  );
}

/** `count` skeleton rows from `row(index)`, in the same list the real rows use. */
export function ArtifactsSkeletonRows({
  count,
  row,
}: {
  count: number;
  row: (index: number) => ReactNode;
}) {
  return (
    <ul className={LIST_CLASSES}>
      {Array.from({ length: count }, (_, index) => (
        <li key={index}>{row(index)}</li>
      ))}
    </ul>
  );
}

export interface ArtifactsErrorProps {
  /** What failed, as the user would say it. */
  title?: string;
  error?: ArtifactsError | null;
  /** Shows "Try again". */
  onRetry?: () => void;
  /** Extra actions next to "Try again". */
  actions?: ReactNode;
  className?: string;
}

/** A failed load, as a Kumo error `Banner` with Try again. */
export function ArtifactsErrorBanner({
  title,
  error,
  onRetry,
  actions,
  className,
}: ArtifactsErrorProps) {
  const labels = useLabels();
  return (
    <div className={cn("p-4", className)}>
      <Banner
        variant="error"
        icon={<WarningCircleIcon weight="fill" />}
        title={title ?? labels.somethingWentWrong}
        description={error?.message || labels.somethingWentWrong}
        action={
          onRetry || actions ? (
            <>
              {actions}
              {onRetry && (
                <Banner.Action variant="secondary" onClick={onRetry}>
                  {labels.tryAgain}
                </Banner.Action>
              )}
            </>
          ) : undefined
        }
      />
    </div>
  );
}
ArtifactsErrorBanner.displayName = "Artifacts.Error";

export interface ArtifactsEmptyProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  /** Buttons or a command under the description. */
  contents?: ReactNode;
  className?: string;
}

/** An empty state, as a Kumo `Empty`. */
export function ArtifactsEmpty({ className, ...props }: ArtifactsEmptyProps) {
  return (
    <div className={cn("px-5 py-9", className)}>
      <Empty size="sm" {...props} />
    </div>
  );
}
ArtifactsEmpty.displayName = "Artifacts.Empty";

/**
 * Shows a resource's loading or error state, or nothing once it has data.
 * Returns `null` when the caller should render the data; then call
 * `staleError` for a failed reload of data still shown.
 */
export function resourceState<T>(
  resource: ArtifactsResource<T> | undefined,
  {
    title,
    loadingLabel,
    skeleton,
    configured = true,
  }: {
    title: string;
    loadingLabel?: string;
    /** The view's skeleton, shown while loading instead of a spinner. */
    skeleton?: ReactNode;
    /** False when the root was not given this data: say so instead of spinning. */
    configured?: boolean;
  },
): ReactNode {
  if (!configured) return <NotAvailable />;
  if (resource?.data !== undefined) return null;
  if (resource?.error) {
    return (
      <ArtifactsErrorBanner
        title={title}
        error={resource.error}
        onRetry={resource.refetch}
      />
    );
  }
  if (skeleton) {
    return (
      <ArtifactsSkeleton label={loadingLabel}>{skeleton}</ArtifactsSkeleton>
    );
  }
  return <ArtifactsLoading label={loadingLabel} />;
}

/** For a view whose data prop the root was not given. */
function NotAvailable() {
  const labels = useLabels();
  return (
    <ArtifactsEmpty
      title={labels.notAvailable}
      description={labels.notAvailableHint}
    />
  );
}

/**
 * A failed reload while the old data stays on screen: a compact error with
 * Try again above the data, so the user knows it may be out of date.
 */
export function staleError<T>(
  resource: ArtifactsResource<T> | undefined,
  title: string,
): ReactNode {
  if (resource?.data === undefined || !resource.error) return null;
  return (
    <ArtifactsErrorBanner
      title={title}
      error={resource.error}
      onRetry={resource.refetch}
      className="pb-0"
    />
  );
}

// =============================================================================
// Keyboard: arrow keys move between the rows of a list
// =============================================================================

const ROW = "[data-artifacts-row]";

/**
 * Arrow Up and Down, Home and End move focus between the focusable rows
 * (`data-artifacts-row`) of a list (`data-artifacts-rows`), so a long list
 * does not take one Tab per row. Put it on each row.
 */
export function onRowKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const list = event.currentTarget.closest("[data-artifacts-rows]");
  const rows = list ? [...list.querySelectorAll<HTMLElement>(ROW)] : [];
  const index = rows.indexOf(event.currentTarget);
  if (index < 0) return;
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? rows.length - 1
        : event.key === "ArrowDown"
          ? Math.min(rows.length - 1, index + 1)
          : Math.max(0, index - 1);
  event.preventDefault();
  rows[next]?.focus();
}

/** A `<ul>` of rows; the last row drops its divider. */
export const LIST_CLASSES = "m-0 list-none p-0 [&>li:last-child>*]:border-b-0";

/** Row classes shared by every list, after the reference's `.cfa-row`. */
export const ROW_CLASSES =
  "flex w-full min-w-0 items-center gap-2.5 border-b border-kumo-hairline px-4 py-2.5 text-left text-sm text-kumo-default no-underline";

/** Hover and focus for rows that are links or buttons. */
export const INTERACTIVE_ROW_CLASSES =
  "cursor-pointer hover:bg-kumo-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kumo-brand";

/**
 * A row in a phone sheet: 48px at least, so a thumb hits it. Put it on
 * full-width links and buttons inside `LayerDialog.Body` (`-mx-4` undoes its
 * padding).
 */
export const SHEET_ROW_CLASSES =
  "-mx-4 flex min-h-12 w-[calc(100%+2rem)] min-w-0 cursor-pointer items-center gap-3 px-4 py-1.5 text-left text-base text-kumo-default no-underline hover:bg-kumo-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kumo-brand data-current:bg-kumo-tint data-current:font-medium data-shown:bg-kumo-tint data-shown:font-medium";

/**
 * Around a phone sheet's search and list: the sheet opens at its full
 * height, so it doesn't jump as results change or a folder opens.
 * LayerDialog caps a sheet at 85dvh; 8.5rem is its handle, title and
 * description.
 */
export const SHEET_BODY_CLASSES = "min-h-[calc(85dvh-8.5rem)]";

/** A titled group of rows in a phone sheet; renders nothing when empty. */
export function ArtifactsSheetGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode[];
}) {
  if (children.length === 0) return null;
  return (
    <>
      <p className="m-0 pt-3 pb-1 text-xs font-medium text-kumo-subtle">
        {title}
      </p>
      <ul className="m-0 list-none p-0">{children}</ul>
    </>
  );
}

/** The search field on top of a phone sheet: it stays put as the list scrolls under it. */
export function ArtifactsSheetSearch({
  value,
  onValueChange,
  label,
  placeholder,
  onKeyDown,
}: {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  placeholder: string;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="sticky top-0 z-10 -mx-4 bg-kumo-base px-4 pb-2">
      <InputGroup size="lg">
        <InputGroup.Addon>
          <MagnifyingGlassIcon />
        </InputGroup.Addon>
        <InputGroup.Input
          type="search"
          aria-label={label}
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={onKeyDown}
        />
      </InputGroup>
    </div>
  );
}

/** The explorer's morph: 200 ms on its emphasized curve, none with reduced motion. */
export const ARTIFACTS_MORPH_CLASSES =
  "transition-[width,background-color,box-shadow] duration-200 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none";

/**
 * A search that starts as a ghost icon button and grows into a field, after
 * the Artifacts explorer's file search. Escape or the X closes it and clears
 * the text, putting focus back on the button.
 */
export function ArtifactsSearchMorph({
  open,
  onOpenChange,
  value,
  onValueChange,
  label,
  placeholder,
  cancelLabel,
  openClassName,
  className,
  disabled,
  onKeyDown,
  triggerProps,
  inputProps,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onValueChange: (value: string) => void;
  /** Names the button and the field. */
  label: string;
  placeholder?: string;
  cancelLabel: string;
  /** Its width when open; it is a square when closed. */
  openClassName: string;
  className?: string;
  disabled?: boolean;
  /** Keys in the field other than Escape. */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  triggerProps?: Record<`data-${string}`, string>;
  inputProps?: Record<`data-${string}`, string>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    if (open && !wasOpen.current) input.current?.focus();
    wasOpen.current = open;
  }, [open]);
  const close = () => {
    onValueChange("");
    onOpenChange(false);
    trigger.current?.focus();
  };

  return (
    <div
      data-artifacts-search=""
      data-open={open ? "" : undefined}
      className={cn(
        "flex h-6.5 shrink-0 items-center overflow-hidden rounded-md ring",
        ARTIFACTS_MORPH_CLASSES,
        open
          ? cn(
              "bg-kumo-base pr-0.5 pl-2 ring-kumo-line focus-within:ring-kumo-brand",
              openClassName,
            )
          : "w-6.5 justify-center ring-transparent hover:bg-kumo-tint has-[:focus-visible]:ring-kumo-brand",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    >
      <button
        {...triggerProps}
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-label={label}
        title={label}
        aria-expanded={open}
        // Open, it is the field's icon; the field takes the focus.
        tabIndex={open ? -1 : undefined}
        onClick={() => (open ? input.current?.focus() : onOpenChange(true))}
        className={cn(
          "flex shrink-0 items-center justify-center text-kumo-default outline-none",
          open
            ? "size-4 cursor-default text-kumo-subtle"
            : "size-6.5 cursor-pointer",
        )}
      >
        <MagnifyingGlassIcon className="size-3.5" />
      </button>
      <input
        {...inputProps}
        ref={input}
        type="search"
        spellCheck={false}
        value={value}
        tabIndex={open ? undefined : -1}
        aria-hidden={open ? undefined : true}
        aria-label={label}
        placeholder={placeholder}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            close();
          } else {
            onKeyDown?.(event);
          }
        }}
        className={cn(
          "min-w-0 bg-transparent text-xs text-kumo-default transition-opacity duration-150 outline-none placeholder:text-kumo-subtle motion-reduce:transition-none [&::-webkit-search-cancel-button]:appearance-none",
          open
            ? "ml-1.5 flex-1 opacity-100"
            : "pointer-events-none w-0 flex-none opacity-0",
        )}
      />
      <button
        type="button"
        tabIndex={open ? undefined : -1}
        aria-hidden={open ? undefined : true}
        aria-label={cancelLabel}
        title={cancelLabel}
        onClick={close}
        className={cn(
          "flex shrink-0 items-center justify-center rounded text-kumo-subtle transition-[opacity,transform,width] duration-150 ease-out hover:bg-kumo-tint hover:text-kumo-default focus-visible:ring-2 focus-visible:ring-kumo-brand focus-visible:outline-none motion-reduce:transition-none",
          open
            ? "ml-0.5 size-5 scale-100 opacity-100"
            : "pointer-events-none w-0 scale-75 opacity-0",
        )}
      >
        <XIcon className="size-3" />
      </button>
    </div>
  );
}

/**
 * Kumo's Badge rings itself when a link around it is hovered. Rows here are
 * links, and their badges are labels, not controls: they stay still.
 */
export const STATIC_BADGE_CLASSES = "[a:hover_&]:ring-0";
