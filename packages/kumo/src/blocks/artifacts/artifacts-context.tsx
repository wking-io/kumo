import {
  cloneElement,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ElementType,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { Banner } from "../../components/banner";
import { Empty } from "../../components/empty";
import { Loader } from "../../components/loader";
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
} from "./artifacts-types";
import {
  findReadme,
  joinPath,
  resolveLocation,
  sameLocation,
  type ArtifactsResolvedLocation,
} from "./artifacts-utils";

// =============================================================================
// Data: a resource or a loader
// =============================================================================

/** What a loader for one repository gets. */
export interface ArtifactsRepoArgs {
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
 * A data prop as a resource. A loader runs when `args` is not `null` and its
 * JSON changes; the latest loader is always the one called, through a ref,
 * so an inline function does not reload on every render.
 */
function useData<T, Args>(
  source: ArtifactsData<T, Args> | undefined,
  args: Args | null,
): ArtifactsResource<T> | undefined {
  const loader = typeof source === "function" ? source : undefined;
  const latest = useRef(loader);
  latest.current = loader;
  const key = loader && args ? JSON.stringify(args) : null;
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
  }, [key, version]);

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
}

/** `useData` for lists: `loadMore` calls the loader with `offset` and `cursor`, and appends. */
function useListData<T, Args>(
  source: ArtifactsListData<T, Args> | undefined,
  args: Args | null,
): ArtifactsListResource<T> | undefined {
  const loader = typeof source === "function" ? source : undefined;
  const latest = useRef(loader);
  latest.current = loader;
  const key = loader && args ? JSON.stringify(args) : null;
  const [state, setState] = useState<ListState<T>>({
    key: null,
    fetching: false,
  });
  const [version, setVersion] = useState(0);
  const pending = useRef<AbortController | null>(null);

  const load = useCallback(
    (offset: number, cursor: string | undefined, append: boolean) => {
      if (key === null || !latest.current || !args) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      setState((prev) => ({
        ...(prev.key === key ? prev : { data: undefined, cursor: undefined }),
        key,
        error: null,
        fetching: true,
      }));
      latest
        .current({ ...args, offset, cursor }, { signal: controller.signal })
        .then(
          (page) => {
            if (controller.signal.aborted) return;
            setState((prev) => ({
              key,
              fetching: false,
              error: null,
              cursor: page.cursor,
              data: {
                ...page,
                items:
                  append && prev.key === key
                    ? [...(prev.data?.items ?? []), ...page.items]
                    : page.items,
              },
            }));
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
    },
    // `args` is read through `key`, its JSON.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  useEffect(() => {
    load(0, undefined, false);
    return () => pending.current?.abort();
  }, [load, version]);

  const refetch = useCallback(() => setVersion((n) => n + 1), []);
  const items = state.key === key ? (state.data?.items.length ?? 0) : 0;
  const cursor = state.key === key ? state.cursor : undefined;
  const loadMore = useCallback(
    () => load(items, cursor, true),
    [load, items, cursor],
  );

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
  /** The Tokens tab shows: the root has `tokens`. */
  hasTokens: boolean;
}

// =============================================================================
// Root props
// =============================================================================

/** How a navigation happened. */
export interface ArtifactsNavigateDetails {
  /**
   * True when the move corrects or refines the last one (typing a filter, a
   * README link that turned out to name a folder), so a router should replace
   * the history entry instead of adding one.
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
}

/** What `renderMarkdown` gets. */
export interface ArtifactsRenderMarkdownInput {
  source: string;
  /** Path of the Markdown file, to resolve relative links and images against. */
  path: string;
  /**
   * Where a link in the file points inside the repository, as written
   * (`../src/index.ts`, `docs/`). Render it with `<Artifacts.Link to={...}>`.
   * `null` for web links, anchors, other schemes and links that leave the
   * repository: render web links yourself, the rest as text.
   */
  linkTo: (href: string) => ArtifactsLocation | null;
}

export interface ArtifactsProps {
  // --- Navigation -----------------------------------------------------------

  /**
   * Where the block is: a repository and the place in it, or `null` for the
   * repository list. Pass it with `onLocationChange` to keep it in your own
   * state or router. Left out, the block keeps track itself.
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
  // Each takes either a resource you load (an SDK hook result fits as is), or
  // an async function the block calls with the place it needs, only when it
  // needs it (the file when one is open, `paths` when the finder is open).

  /** The repository list. An SDK `useRepos()` result fits; pass `loadMore` for paging. */
  repos?: ArtifactsListData<ArtifactsRepo, Record<string, never>>;
  /** The open repository. An SDK `useRepo()` result fits. */
  repo?: ArtifactsData<ArtifactsRepo, ArtifactsRepoArgs>;
  /** Its branches and tags, for the ref picker. An SDK `useRefs()` result fits. */
  refs?: ArtifactsData<ArtifactsRefs, ArtifactsRepoArgs>;
  /** The open folder's entries (`location.path` at `location.ref`). An SDK `useTree()` result fits. */
  tree?: ArtifactsData<ArtifactsTreeEntry[], ArtifactsPathArgs>;
  /**
   * The open folder's README, rendered under its entries. A loader gets the
   * README's path; with a resource, find it with `findReadme(tree.data)`.
   */
  readme?: ArtifactsData<ArtifactsFile, ArtifactsPathArgs>;
  /** The open file (`location.file`). An SDK `useFile()` result fits. */
  file?: ArtifactsData<ArtifactsFile, ArtifactsPathArgs>;
  /** Every file path at `location.ref`, for "Find a file". A loader runs once the finder opens. */
  paths?: ArtifactsData<string[], ArtifactsRefArgs>;
  /**
   * History at `location.ref`, newest first. Also gives the head commit shown
   * over the file list. `useCommits()` fits once `loadOlder` is passed as `loadMore`.
   */
  commits?: ArtifactsListData<ArtifactsCommit, ArtifactsRefArgs>;
  /** The open commit (`location.commit`). An SDK `useCommitDiff()` result fits, or `{ data: { commit } }`. */
  commit?: ArtifactsData<ArtifactsCommitDetail, ArtifactsCommitArgs>;
  /** The repository's tokens. Shows the Tokens tab. An SDK `useTokens()` result's items fit. */
  tokens?: ArtifactsData<ArtifactsToken[], ArtifactsRepoArgs>;

  // --- Actions: each one shows its control when given -----------------------

  /** Shows "New repository". Resolve with the new repo to open it. Reject to show the error. */
  onCreateRepo?: (input: ArtifactsCreateRepoInput) => Promise<{ name: string }>;
  /** Offer Import in the create form. Default `true`. */
  allowImport?: boolean;
  /** Shows Fork. Resolve with the fork to open it. */
  onForkRepo?: (name: string) => Promise<{ name: string }>;
  /** Shows Delete. Resolve once the repository is gone; the block goes back to the list. */
  onDeleteRepo?: (repo: string) => Promise<void>;
  /**
   * Shows "Get clone command" in the clone menu. Mint the token on your
   * server, after checking the user may use the repo. Without it, the
   * commands read `$ARTIFACTS_TOKEN`.
   */
  onCreateToken?: (scope: ArtifactsTokenScope) => Promise<ArtifactsNewToken>;
  /** Offer read-write tokens in the clone menu. Default `false`. */
  allowWriteTokens?: boolean;
  /** Shows Revoke on active tokens. */
  onRevokeToken?: (id: string) => Promise<void>;

  // --- Presentation ---------------------------------------------------------

  /** The repository list's title. Default `labels.repositories`. */
  title?: string;
  /** Replaces any of the block's copy, to translate or reword it. See `ARTIFACTS_DEFAULT_LABELS`. */
  labels?: Partial<ArtifactsLabels>;
  /** Shown in the CLI and agent clone commands. */
  namespace?: string;
  /** Replaces the clone menu's commands. Return only the ones to change. */
  getCloneCommands?: (
    input: ArtifactsCloneInput,
  ) => Partial<ArtifactsCloneCommands>;
  /** How to show a commit author: a display name, a photo, or an agent. */
  getAuthor?: (person: ArtifactsPerson) => ArtifactsAuthor | undefined;
  /**
   * Renders a text file. The default is plain text with line numbers. Plug in
   * Kumo's `CodeHighlighted` or any highlighter here.
   */
  renderCode?: (input: ArtifactsRenderCodeInput) => ReactNode;
  /**
   * Renders Markdown (READMEs and the Preview of `.md` files). The default
   * handles headings, lists, code, quotes and links, and never renders raw
   * HTML. Plug in `react-markdown` here for tables and the rest.
   */
  renderMarkdown?: (input: ArtifactsRenderMarkdownInput) => ReactNode;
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
  const merged = {
    ...props,
    className: cn(
      baseClassName,
      typeof className === "function" ? className(state) : className,
    ),
  };
  if (typeof render === "function") return render(merged, state);
  if (isValidElement(render)) {
    const own = render.props;
    return cloneElement(render, {
      ...merged,
      ...own,
      className: cn(merged.className, own.className as string | undefined),
    });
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
  /** Goes somewhere else. Calls `onLocationChange`, then updates an uncontrolled block. */
  navigate: (
    next: ArtifactsLocation | null,
    options?: { replace?: boolean },
  ) => void;
  /** The href for a place, when the root has `getHref`. */
  hrefFor: (next: ArtifactsLocation | null) => string | undefined;
  /** Whether the create form is showing instead of the list. */
  creating: boolean;
  setCreating: (creating: boolean) => void;
  finderOpen: boolean;
  setFinderOpen: (open: boolean) => void;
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
  const { onLocationChange, getHref, onFinderOpenChange } = props;
  const [current, setCurrent] = useControllable(
    props.location,
    props.defaultLocation ?? null,
  );
  const [creating, setCreating] = useState(false);
  const [finderOpen, setOwnFinder] = useControllable(
    props.finderOpen,
    props.defaultFinderOpen ?? false,
  );

  const setFinderOpen = useCallback(
    (open: boolean) => {
      onFinderOpenChange?.(open);
      setOwnFinder(open);
    },
    [onFinderOpenChange, setOwnFinder],
  );

  const navigate = useCallback(
    (next: ArtifactsLocation | null, options?: { replace?: boolean }) => {
      setCreating(false);
      // Going anywhere closes the finder, as in the reference.
      if (finderOpen) setFinderOpen(false);
      onLocationChange?.(next, { replace: options?.replace ?? false });
      setCurrent(next);
    },
    [onLocationChange, setCurrent, finderOpen, setFinderOpen],
  );

  const hrefFor = useCallback(
    (next: ArtifactsLocation | null) => getHref?.(next),
    [getHref],
  );

  const location = current ? resolveLocation(current) : null;
  const repoArgs = location ? { repo: location.repo } : null;
  const refArgs = location ? { repo: location.repo, ref: location.ref } : null;
  const onFiles = location?.tab === "files";

  // Each loader runs only for the view that shows its data.
  const repos = useListData(props.repos, location ? null : {});
  const repo = useData(props.repo, repoArgs);
  const refs = useData(props.refs, repoArgs);
  const commits = useListData(props.commits, refArgs);
  const tree = useData(
    props.tree,
    onFiles && location && !location.file
      ? { ...refArgs!, path: location.path }
      : null,
  );
  const readmeEntry = findReadme(tree?.data);
  const readme = useData(
    props.readme,
    location && readmeEntry && !location.file
      ? { ...refArgs!, path: joinPath(location.path, readmeEntry.name) }
      : null,
  );
  const file = useData(
    props.file,
    onFiles && location?.file ? { ...refArgs!, path: location.file } : null,
  );
  const paths = useData(props.paths, onFiles && finderOpen ? refArgs : null);
  const commit = useData(
    props.commit,
    location?.commit ? { repo: location.repo, hash: location.commit } : null,
  );
  const tokens = useData(
    props.tokens,
    location?.tab === "tokens" ? repoArgs : null,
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
      hasTokens: props.tokens !== undefined,
    },
    labels: props.labels
      ? { ...ARTIFACTS_DEFAULT_LABELS, ...props.labels }
      : ARTIFACTS_DEFAULT_LABELS,
    location,
    navigate,
    hrefFor,
    creating: creating && !current,
    setCreating,
    finderOpen,
    setFinderOpen,
  };

  return (
    <ArtifactsContext.Provider value={value}>
      {children}
    </ArtifactsContext.Provider>
  );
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
  onClick,
  className,
  render,
  children,
  ...rest
}: ArtifactsLinkProps) {
  const { navigate, hrefFor, location } = useArtifacts();
  const LinkComponent = useLinkComponent();
  const href = hrefFor(to);
  const current = sameLocation(location, to);
  const state = { current };

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    onClick?.(event as MouseEvent<HTMLAnchorElement>);
    if (event.defaultPrevented) return;
    if (href !== undefined && isModifiedClick(event)) return;
    event.preventDefault();
    navigate(to, { replace });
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
    <div
      role="status"
      className={cn(
        "flex flex-col items-center gap-2 px-5 py-9 text-sm text-kumo-subtle",
        className,
      )}
    >
      <Loader />
      <span>{label ?? labels.loading}</span>
    </div>
  );
}
ArtifactsLoading.displayName = "Artifacts.Loading";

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
  title = "Something went wrong",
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
        title={title}
        description={error?.message || "Something went wrong."}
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
 * Returns `null` when the caller should render the data.
 */
export function resourceState<T>(
  resource: ArtifactsResource<T> | undefined,
  { title, loadingLabel }: { title: string; loadingLabel?: string },
): ReactNode {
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
  return <ArtifactsLoading label={loadingLabel} />;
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
