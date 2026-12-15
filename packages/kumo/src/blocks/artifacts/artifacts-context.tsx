import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type Dispatch,
  type SetStateAction,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Button, LinkButton, type ButtonProps } from "../../components/button";
import { cn } from "../../utils/cn";
import { useLinkComponent } from "../../utils/link-provider";
import { Authors } from "./artifacts-authors";
import { useArtifactsData, useLoader } from "./artifacts-data";
import { useLabels } from "./artifacts-labels";
import { LayerCard } from "../../components/layer-card";
import { ArtifactsErrorState } from "./artifacts-shared";
import type {
  ArtifactsLocation,
  ArtifactsProps,
  ArtifactsRepoLocation,
} from "./artifacts-types";
import {
  fileByteSize,
  httpsRemote,
  formatLocation,
  isCreateLocation,
  isAccessDenied,
  resolveLocation,
} from "./artifacts-utils";

type ArtifactsContextValue = ReturnType<typeof useArtifactsState>;
const ArtifactsContext = createContext<ArtifactsContextValue | null>(null);

/**
 * The block's state, for parts you write yourself: the location, `navigate`,
 * `hrefFor` and the root's data. Call it inside `Artifacts`.
 */
export function useArtifacts() {
  const view = useArtifactsView();
  const [finderQuery, setFinderQuery] = useContext(FinderQuery)!;
  return { ...view, finderQuery, setFinderQuery };
}

/** Parts that do not read the query can skip updates for each keystroke. */
export function useArtifactsView(): ArtifactsContextValue {
  const context = useContext(ArtifactsContext);
  if (!context) {
    throw new Error("Artifacts parts must be rendered inside <Artifacts>.");
  }
  return context;
}

// Search keystrokes update the input and results without rebuilding the
// repository header, tree or preview. Closing the finder clears its draft.
type FinderState = [string, Dispatch<SetStateAction<string>>];
const FinderQuery = createContext<FinderState | null>(null);

function FinderDraft({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const [query, setQuery] = useState("");
  if (!open && query) setQuery("");
  const value = useMemo<FinderState>(() => [query, setQuery], [query]);
  return <FinderQuery.Provider value={value}>{children}</FinderQuery.Provider>;
}

function useArtifactsState(props: ArtifactsProps) {
  const { onLocationChange, getHref, refreshInterval } = props;
  const [ownLocation, setCurrent] = useState(props.defaultLocation ?? null);
  const controlled = props.location !== undefined;
  const current = controlled ? (props.location ?? null) : ownLocation;
  const [finderAt, setFinderAt] = useState<string | null>(null);
  const sidebarId = useId();
  const [treeRequest, setTreeRequest] = useState<{
    path: string;
    place: string;
  } | null>(null);
  // Resizing a panel should not overwrite the user's choice at either width.
  const [toolbarMode, setToolbarMode] = useState<"wide" | "narrow" | "mobile">(
    "wide",
  );
  const wideSidebar = useState(true);
  const narrowSidebar = useState(false);
  const [sidebarOpen, setSidebarOpen] =
    toolbarMode === "narrow" ? narrowSidebar : wideSidebar;
  const [indexUsers, setIndexUsers] = useState(0);
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(() => setGeneration((n) => n + 1), []);
  const arrival = useRef<boolean | "repository">(false);
  const [recent, setRecent] = useState({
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
  const unavailable =
    props.namespace !== undefined &&
    (namespaces.length === 0 ||
      (current?.namespace !== undefined &&
        !namespaces.includes(current.namespace)));
  // With several, the place says which; a repo link without one is the first's.
  const active: string | null = several
    ? (current?.namespace ??
      (current && !isCreateLocation(current) ? (namespaces[0] ?? null) : null))
    : (namespaces[0] ?? current?.namespace ?? null);
  /** A link inside the current namespace keeps it, with several. */
  const withNamespace = useCallback(
    (next: ArtifactsLocation | null): ArtifactsLocation | null =>
      (several || namespaces.length === 0) &&
      next &&
      next.namespace === undefined &&
      active
        ? { ...next, namespace: active }
        : next,
    [several, namespaces.length, active],
  );
  const place = formatLocation(withNamespace(current));
  const finderOpen = finderAt !== null && finderAt === place;
  if (finderAt !== null && !finderOpen) setFinderAt(null);
  if (treeRequest && (!finderOpen || treeRequest.place !== place))
    setTreeRequest(null);
  const setFinderOpen = useCallback(
    (open: boolean) => {
      setFinderAt(open ? place : null);
    },
    [place],
  );

  const navigate = useCallback(
    (
      next: ArtifactsLocation | null,
      options?: { replace?: boolean | undefined; focus?: boolean | undefined },
    ) => {
      if (finderOpen) setFinderOpen(false);
      const to = withNamespace(next);
      if (formatLocation(to) === place) return;
      const enteringRepo =
        to &&
        !isCreateLocation(to) &&
        (!current ||
          isCreateLocation(current) ||
          current.repo !== to.repo ||
          withNamespace(current)?.namespace !== to.namespace);
      arrival.current =
        options?.focus === false ? false : enteringRepo ? "repository" : true;
      onLocationChange?.(to, { replace: options?.replace ?? false });
      if (!controlled) setCurrent(to);
    },
    [
      onLocationChange,
      current,
      controlled,
      finderOpen,
      setFinderOpen,
      withNamespace,
      place,
    ],
  );

  const hrefFor = useCallback(
    (next: ArtifactsLocation | null) => getHref?.(withNamespace(next)),
    [getHref, withNamespace],
  );

  const creating = isCreateLocation(current);
  const requested =
    current && !isCreateLocation(current)
      ? resolveLocation(withNamespace(current) as ArtifactsRepoLocation)
      : null;
  // A saved Tokens link may outlive access to token history.
  const location =
    requested?.tab === "tokens" && !props.tokens
      ? { ...requested, tab: "files" as const }
      : requested;
  const repoNamespace = location?.namespace ?? active ?? "";
  // Each file opened goes to the front of the repository's recent files.
  const recentRepo = location
    ? JSON.stringify([repoNamespace, location.repo])
    : "";
  const recentRef = JSON.stringify([recentRepo, location?.ref]);
  const file = location?.file;
  if (recentRef !== recent.repo || (file && recent.files[0] !== file)) {
    const kept = recent.repo === recentRef ? recent.files : [];
    setRecent({
      repo: recentRef,
      files: file
        ? [file, ...kept.filter((f) => f !== file)].slice(0, 5)
        : kept,
    });
  }
  const repoArgs = location
    ? { namespace: repoNamespace, repo: location.repo }
    : null;

  const { repoState, folders, index, ...queries } = useArtifactsData(
    props,
    unavailable ? null : repoArgs,
    location,
    finderOpen || indexUsers > 0,
    generation,
  );
  if (repoState.isEmptyRepo && finderOpen) setFinderAt(null);
  // The toolbar, action sheet and viewer all need the same byte limit decision.
  // Encode the text just once when the loader doesn't include its size.
  const loadedFile = queries.file?.data;
  const fileSize = useMemo(
    () => (loadedFile ? fileByteSize(loadedFile) : 0),
    [loadedFile],
  );
  useEffect(() => {
    if (!refreshInterval) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, refreshInterval);
    return () => clearInterval(timer);
  }, [refreshInterval, refresh]);

  return {
    props,
    queries,
    fileSize,
    canClone: Boolean(
      props.onCreateToken && httpsRemote(queries.repo?.data?.remote),
    ),
    folders,
    index,
    generation,
    setIndexUsers,
    unavailable,
    current,
    place,
    scopeKey: recentRepo || namespaceKey,
    labels: useLabels(),
    location,
    navigate,
    hrefFor,
    withNamespace,
    namespaces,
    namespace: location ? repoNamespace || null : active,
    target: repoArgs,
    creating,
    createLocation: creating ? current : null,
    setCreating: (mode: "import" | "empty" | null) =>
      navigate(mode ? { view: "create", mode } : null),
    finderOpen,
    setFinderOpen,
    sidebarId,
    treeRequest,
    setTreeRequest,
    revealInTree: (path: string) => {
      setSidebarOpen(true);
      setTreeRequest({ path, place });
    },
    toolbarMode,
    setToolbarMode,
    sidebarOpen,
    setSidebarOpen,
    hasFileSidebar: Boolean(
      location?.tab === "files" && (location.file || !repoState.isEmptyRepo),
    ),
    refresh,
    arrival,
    recentFiles: recent.files,
    repoState,
  };
}

export function ArtifactsProvider({
  props,
  children,
}: {
  props: ArtifactsProps;
  children: ReactNode;
}) {
  const value = useArtifactsState(props);
  const { unavailable, current, labels, scopeKey, queries } = value;
  const denied = isAccessDenied(queries.repo?.error);
  return (
    <Authors>
      <ArtifactsContext.Provider key={scopeKey} value={value}>
        <FinderDraft open={value.finderOpen}>
          {unavailable || denied ? (
            <LayerCard className="overflow-clip">
              <ArtifactsErrorState
                error={
                  unavailable
                    ? { code: "FORBIDDEN", message: labels.permissionDenied }
                    : queries.repo?.error
                }
                actions={
                  current && (
                    <ArtifactsLink
                      to={null}
                      button={{ variant: "secondary", size: "sm" }}
                    >
                      {labels.backToRepositories}
                    </ArtifactsLink>
                  )
                }
              />
            </LayerCard>
          ) : (
            children
          )}
        </FinderDraft>
      </ArtifactsContext.Provider>
    </Authors>
  );
}

/** A completed mutation may only update the part that started it. */
export function useActionLifetime() {
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  return active;
}

/** The sidebar and phone sheet share an index and only request it while visible. */
export function useFileIndex(active = true) {
  const { setIndexUsers, queries } = useArtifactsView();
  useEffect(() => {
    if (!active) return undefined;
    setIndexUsers((n) => n + 1);
    return () => setIndexUsers((n) => n - 1);
  }, [active, setIndexUsers]);
  return queries.paths;
}

/** The same directory model drives both the expandable tree and the phone sheet. */
export function useDirectory(path: string, active = true) {
  const { target, location, queries, index, folders, generation } =
    useArtifactsView();
  const current = !location?.file && path === location?.path;
  const waiting = !index && !queries.paths?.error;
  const listing = useLoader(
    !index && !waiting && !current ? folders.read : undefined,
    target && location ? { ...target, ref: location.ref, path } : null,
    generation,
    { paused: !active },
  );
  if (index) return { data: index.get(path) ?? [] };
  if (waiting) return undefined;
  const result = current ? queries.tree : listing;
  if (result?.data || result?.error) return result;
  const cached = folders.peek(path);
  return cached ? { data: cached } : result;
}

/** A failed index can still be searched by walking the revision’s folders. */
export function useFileSearch(query: string) {
  const { target, location, queries, folders, generation, labels } =
    useArtifactsView();
  const paths = queries.paths;
  const fallback = paths?.error && !paths.data;
  const results = useLoader(
    fallback
      ? (args, { signal }) =>
          folders.search(args, signal, labels.searchTooLarge)
      : undefined,
    target && location && query.trim()
      ? { ...target, ref: location.ref }
      : null,
    generation,
  );
  return fallback ? results : paths;
}

/**
 * Moves focus into a view once it is ready, when the user got there through
 * the block (a row, a link, a breadcrumb). Spread the result on the view's
 * element. Focus goes to `[data-artifacts-focus]` inside it, else its first
 * row, else the element.
 */
export function useArrivalFocus(ready: boolean) {
  const { arrival, location, creating } = useArtifactsView();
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

export interface ArtifactsLinkProps extends Omit<
  AnchorHTMLAttributes<HTMLAnchorElement>,
  "href"
> {
  /** Where the link goes: a location, or `null` for the repository list. */
  to: ArtifactsLocation | null;
  /** Replace the history entry instead of adding one. */
  replace?: boolean | undefined;
  /** Move focus into the view it opens. Default `true`; a file tree keeps focus with `false`. */
  focus?: boolean;
  /** Render a Kumo action while retaining the same routing behavior. */
  button?: Pick<ButtonProps, "variant" | "size" | "icon">;
  children?: ReactNode;
}

/** True when a click should be left to the browser (new tab, new window, download). */
export function isModifiedClick(event: MouseEvent) {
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
  button,
  onClick,
  className,
  children,
  ...rest
}: ArtifactsLinkProps) {
  const {
    navigate,
    hrefFor,
    withNamespace,
    place,
    props: root,
  } = useArtifactsView();
  const LinkComponent = useLinkComponent();
  const href = hrefFor(to);
  const current = place === formatLocation(withNamespace(to));
  // A controlled root with no `onLocationChange` leaves links to the router.
  const routerOwnsClicks =
    href !== undefined &&
    root.location !== undefined &&
    root.onLocationChange === undefined;

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    onClick?.(event as MouseEvent<HTMLAnchorElement>);
    if (event.defaultPrevented) return;
    if (
      href !== undefined &&
      (isModifiedClick(event) ||
        (rest.download !== undefined && rest.download !== false) ||
        (rest.target && rest.target !== "_self"))
    )
      return;
    if (routerOwnsClicks && !current) return;
    event.preventDefault();
    navigate(to, { replace, focus });
  };

  const common = {
    onClick: handleClick,
    "data-current": current ? "" : undefined,
    "aria-current": current ? ("page" as const) : undefined,
    children,
  };
  if (button) {
    return href === undefined ? (
      <Button
        {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
        {...button}
        {...common}
        type="button"
        className={cn(className)}
      />
    ) : (
      <LinkButton
        {...rest}
        {...button}
        {...common}
        className={cn(className)}
        href={href}
      />
    );
  }
  if (href === undefined) {
    return (
      <button
        {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}
        {...common}
        type="button"
        className={cn("cursor-pointer text-left", className)}
      />
    );
  }
  return (
    <LinkComponent {...rest} {...common} className={className} href={href} />
  );
}
