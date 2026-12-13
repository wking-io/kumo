import {
  CaretDownIcon,
  CaretLeftIcon,
  CaretUpDownIcon,
  CheckIcon,
  FolderIcon,
  GitBranchIcon,
  GitCommitIcon,
  LockSimpleIcon,
} from "@phosphor-icons/react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Banner } from "../../components/banner";
import { Breadcrumbs } from "../../components/breadcrumbs";
import { Button, buttonVariants } from "../../components/button";
import { Combobox } from "../../components/combobox";
import { DropdownMenu } from "../../components/dropdown";
import { LayerCard } from "../../components/layer-card";
import { LayerDialog } from "../../components/layer-dialog";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import { useLinkComponent } from "../../utils/link-provider";
import { ArtifactsCloneButton, ArtifactsRepoMenu } from "./artifacts-actions";
import { ArtifactsCommits, ArtifactsCommitView } from "./artifacts-commits";
import { ArtifactsLink, useArtifacts } from "./artifacts-context";
import { useRepositories } from "./artifacts-data";
import { ArtifactsFileSheet, ArtifactsFileTree } from "./artifacts-file-tree";
import {
  ArtifactsBranchCommit,
  ArtifactsFiles,
  ArtifactsFileView,
  ArtifactsFinder,
  ArtifactsHeadCommit,
} from "./artifacts-files";
import {
  useCurrentRef,
  useRefChoices,
  type RefChoice,
  type RefChoiceGroup,
} from "./artifacts-refs";
import {
  ARTIFACTS_MORPH_CLASSES,
  ArtifactsErrorBanner,
  ArtifactsSearchMorph,
  ArtifactsSheetGroup,
  ArtifactsSheetSearch,
  ArtifactsSkeletonText,
  onRowKeyDown,
  SHEET_BODY_CLASSES,
  SHEET_ROW_CLASSES,
  TITLE_CLASSES,
} from "./artifacts-shared";
import { ArtifactsTokens } from "./artifacts-tokens";
import type { ArtifactsTab } from "./artifacts-types";
import { refLabel } from "./artifacts-utils";

/**
 * One row, always 44px: Kumo's smallest breadcrumbs are 40px, so with padding
 * a file's path would make the bar taller than at the root.
 */
const BAR_CLASSES =
  "flex h-11 items-center gap-2 border-b border-kumo-hairline px-4";

// =============================================================================
// RepoBrowser: the default layout of one repository
// =============================================================================

export interface ArtifactsRepoBrowserProps {
  className?: string;
  /**
   * Show the back arrow to the repository list. Default `true`; pass
   * `false` to embed one repository on its own.
   */
  back?: boolean;
}

/**
 * The view for the current place in a repository: Files, a file, the
 * finder, Commits, one commit, or Tokens. Use it in your own layout instead
 * of copying the switch.
 */
export function ArtifactsRepoContent() {
  const { queries, location, finderOpen, props, repoState, hasFileSidebar } =
    useArtifacts();
  if (!location) return null;
  if (location.tab === "tokens") return <ArtifactsTokens />;
  if (location.tab === "commits") {
    return location.commit ? <ArtifactsCommitView /> : <ArtifactsCommits />;
  }
  if (finderOpen) return <ArtifactsFinder />;
  // An empty repository has no tree to show: just its empty state.
  if (!hasFileSidebar) {
    return location.file ? <ArtifactsFileView /> : <ArtifactsFiles />;
  }
  // A folder with a README shows it as an open file, under the latest
  // commit; the tree beside it lists the entries. Without one, the folder
  // lists them itself.
  const { tree } = queries;
  const readme = location.file ? undefined : repoState.readmePath;
  const listing = Boolean(props.tree) && !tree?.data && !tree?.error;
  const asReadme =
    Boolean(props.file) && !location.file && (readme !== undefined || listing);
  // From `lg`, the tree sits beside the view; below, the file bar opens it.
  return (
    <div className="@min-[1024px]/artifacts:grid @min-[1024px]/artifacts:grid-cols-[auto_minmax(0,1fr)]">
      {/* The column runs the full height, so its border does; the tree sticks inside it. */}
      <TreeColumn current={readme} />
      <div className="min-w-0">
        {location.file || asReadme ? (
          <>
            {!location.file && (
              <ArtifactsHeadCommit
                className="@min-[640px]/artifacts:hidden"
                avatarOnly
              />
            )}
            <ArtifactsFileView readme={!location.file} />
          </>
        ) : (
          <ArtifactsFiles />
        )}
      </div>
    </div>
  );
}

// Follow the CSS column's visibility so hidden trees never request the full index.
function TreeColumn({ current }: { current: string | undefined }) {
  const { sidebarId, sidebarOpen } = useArtifacts();
  const column = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = column.current;
    if (!element) return undefined;
    const sync = () => setVisible(getComputedStyle(element).display !== "none");
    sync();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(sync);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={column} className="@max-[1024px]/artifacts:hidden">
      {/* Keep the tree mounted so reopening restores expanded folders and scroll. */}
      <div
        id={sidebarId}
        hidden={!sidebarOpen}
        className="h-full w-64 border-r border-kumo-hairline"
      >
        {visible && (
          <ArtifactsFileTree
            active={sidebarOpen}
            current={current}
            className="sticky top-0 max-h-svh"
          />
        )}
      </div>
    </div>
  );
}

/**
 * One repository: header, tabs, the path bar, then `RepoContent`. Compose
 * the parts yourself for another layout.
 */
export function ArtifactsRepoBrowser({
  back = true,
  className,
}: ArtifactsRepoBrowserProps) {
  const { queries, location, labels } = useArtifacts();
  if (!location) return null;
  const { repo } = queries;

  return (
    <LayerCard
      data-artifacts-part="repo-browser"
      data-tab={location.tab}
      className={cn("overflow-clip", className)}
    >
      {repo?.error && !repo.data ? (
        <ArtifactsErrorBanner
          title={labels.openFailed(location.repo)}
          error={repo.error}
          onRetry={repo.refetch}
          actions={
            back ? (
              <ArtifactsLink
                to={null}
                className={buttonVariants({ size: "sm", variant: "ghost" })}
              >
                {labels.backToRepositories}
              </ArtifactsLink>
            ) : undefined
          }
        />
      ) : (
        <>
          <ArtifactsRepoHeader back={back} />
          <ArtifactsRepoTabs />
          <ArtifactsPathBar />
          <ArtifactsRepoContent />
        </>
      )}
    </LayerCard>
  );
}

/** Repositories the switcher lists before "All repositories". */
const SWITCHER_LIMIT = 50;

/**
 * The repository name as a ghost menu button listing the loaded
 * repositories of every namespace, like the explorer's switcher. Without
 * `repos` it is text.
 */
function RepoSwitcher() {
  const { location, props, labels } = useArtifacts();
  if (!location) return null;
  const name = (
    <span className="truncate font-medium text-kumo-default">
      {location.repo}
    </span>
  );
  if (!props.repos) {
    return <span className="flex min-w-0 px-2 text-sm">{name}</span>;
  }
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger
        render={
          <Button
            variant="ghost"
            size="sm"
            className="max-w-64 min-w-0 shrink"
            title={labels.switchRepository}
          />
        }
      >
        {name}
        <CaretUpDownIcon className="size-3.5 shrink-0 text-kumo-subtle" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start">
        <RepoSwitcherItems current={location.repo} />
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}

/** Mounted only while the menu is open, so the list loads on first open. */
function RepoSwitcherItems({ current }: { current: string }) {
  const { props, labels, navigate, namespace, namespaces, generation } =
    useArtifacts();
  const repos = useRepositories(props.repos, namespaces, generation);
  const items = repos?.data?.items;
  if (!items) {
    return (
      <DropdownMenu.Item disabled>
        {repos?.error ? labels.somethingWentWrong : labels.loading}
      </DropdownMenu.Item>
    );
  }
  const several = namespaces.length > 1;
  // The open repository is where you are, so it isn't offered.
  const others = items.filter(
    (repo) =>
      repo.name !== current || (several && repo.namespace !== namespace),
  );
  const shown = others.slice(0, SWITCHER_LIMIT);
  const more = others.length > shown.length || repos?.data?.hasMore;
  return (
    <>
      {shown.map((repo) => (
        <DropdownMenu.Item
          key={`${repo.namespace ?? ""}/${repo.name}`}
          onClick={() =>
            navigate({ namespace: repo.namespace, repo: repo.name })
          }
        >
          {/* Name left, namespace right; the name truncates first. */}
          <span className="flex w-full max-w-80 min-w-0 flex-1 items-baseline justify-between gap-4">
            <span className="min-w-0 truncate">{repo.name}</span>
            {several && repo.namespace && (
              <span className="max-w-[40%] min-w-0 shrink-0 truncate text-kumo-subtle">
                {repo.namespace}
              </span>
            )}
          </span>
        </DropdownMenu.Item>
      ))}
      {/* With nothing else loaded, the list is the way to another repository. */}
      {(more || shown.length === 0) && (
        <>
          {shown.length > 0 && <DropdownMenu.Separator />}
          <DropdownMenu.Item onClick={() => navigate(null)}>
            {labels.allRepositories}
          </DropdownMenu.Item>
        </>
      )}
    </>
  );
}

// =============================================================================
// RepoHeader
// =============================================================================

export interface ArtifactsRepoHeaderProps {
  className?: string;
  /**
   * Show the `Repositories / repo` crumbs: the first goes back to the list,
   * the name switches repository (with `repos`). Below `sm`, a back arrow
   * instead. Default `true`.
   */
  back?: boolean;
  /**
   * Replaces the ⋮ menu and Clone. Compose the action parts with your own
   * Kumo Button props: `<ArtifactsCloneButton variant="secondary" />`.
   */
  actions?: ReactNode;
}

/**
 * Repo description clamped to 3 lines when it overflows, with a "Show more" /
 * "Show less" toggle. Phones keep the existing 1-line truncated layout.
 */
function RepoDescription({
  description,
  reading,
}: {
  description: string;
  reading: boolean;
}) {
  const { labels } = useArtifacts();
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const [shown, setShown] = useState(description);
  if (description !== shown) {
    setShown(description);
    setExpanded(false);
  }

  useEffect(() => {
    if (expanded) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight);
    check();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [description, expanded]);

  return (
    <>
      <p
        ref={ref}
        id={id}
        className={cn(
          "m-0 text-sm break-words text-kumo-subtle @max-[640px]/artifacts:truncate",
          !expanded && "line-clamp-3 @max-[640px]/artifacts:block",
          reading && "@max-[640px]/artifacts:hidden",
        )}
      >
        {description}
      </p>
      {overflows && (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((was) => !was)}
          className="-ml-1.5 justify-self-start @max-[640px]/artifacts:hidden"
        >
          {expanded ? labels.showLess : labels.showMore}
        </Button>
      )}
    </>
  );
}

/**
 * `Repositories / repo` crumbs with the ⋮ menu and Clone on their row, then
 * the name and the description (no namespace: the list and switcher show it).
 * Below `sm`: a back arrow, the name and the ⋮ action sheet trigger on one
 * row (Clone lives inside the ⋮ sheet), the description on one line, and only
 * on folders.
 */
export function ArtifactsRepoHeader({
  back = true,
  actions,
  className,
}: ArtifactsRepoHeaderProps) {
  const { queries, location, props, labels, namespace } = useArtifacts();
  if (!location) return null;
  const info = queries.repo?.data;
  const name = location.repo;
  // Phones keep the description to the folder views, on one line.
  const reading = Boolean(location.file) || location.tab !== "files";

  return (
    <div
      data-artifacts-part="repo-header"
      className={cn(
        "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1 gap-y-2 pt-3 pr-2 pb-2 pl-1 @min-[640px]/artifacts:grid-cols-[minmax(0,1fr)_auto] @min-[640px]/artifacts:gap-x-3 @min-[640px]/artifacts:px-4",
        className,
      )}
    >
      {back && (
        <>
          <ArtifactsLink
            to={null}
            aria-label={labels.backToRepositories}
            className={cn(
              buttonVariants({
                variant: "ghost",
                size: "lg",
                shape: "square",
              }),
              "col-start-1 row-start-1 @min-[640px]/artifacts:hidden",
            )}
          >
            <CaretLeftIcon aria-hidden className="size-5" />
          </ArtifactsLink>
          {/* `Repositories / repo`: the first leads back to the list, the
                name switches repository across namespaces. */}
          <nav
            aria-label={labels.repositoryCrumbs}
            // Pulled left so the ghost text lines up with the title below.
            className="-ml-2 flex min-w-0 items-center gap-0.5 @max-[640px]/artifacts:hidden @min-[640px]/artifacts:col-start-1 @min-[640px]/artifacts:row-start-1"
          >
            {/* The repository name gives way first. */}
            <ArtifactsLink
              to={null}
              title={labels.backToRepositories}
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "max-w-[40%] min-w-0 shrink-0",
              )}
            >
              <span className="truncate">{labels.repositories}</span>
            </ArtifactsLink>
            <span aria-hidden className="text-kumo-subtle select-none">
              /
            </span>
            <RepoSwitcher />
          </nav>
        </>
      )}
      {/* A readable measure: the title truncates and the description
            wraps in full at this width. */}
      <div
        className={cn(
          "col-start-2 row-start-1 grid max-w-xl min-w-0 gap-0.5",
          back
            ? "@min-[640px]/artifacts:col-span-2 @min-[640px]/artifacts:col-start-1 @min-[640px]/artifacts:row-start-2"
            : "@max-[640px]/artifacts:pl-3 @min-[640px]/artifacts:col-start-1",
        )}
      >
        {/* One line; the full name on hover, as GitHub's repo title does. */}
        <h2
          className={cn(TITLE_CLASSES, "@max-[640px]/artifacts:text-lg")}
          title={name}
        >
          <span className="truncate">{name}</span>
        </h2>
        {!info && !queries.repo?.error && Boolean(props.repo) && (
          <ArtifactsSkeletonText
            size="sm"
            width={100}
            className={cn(
              "w-72 max-w-full",
              reading && "@max-[640px]/artifacts:hidden",
            )}
          />
        )}
        {info?.description && (
          <RepoDescription
            key={`${namespace}\n${name}`}
            description={info.description}
            reading={reading}
          />
        )}
      </div>
      {/* One set of actions: beside the crumbs, or beside the title. On phones Clone lives inside the ⋮ sheet. */}
      <div className="col-start-3 row-start-1 ml-auto flex shrink-0 items-center gap-1 @min-[640px]/artifacts:col-start-2 @min-[640px]/artifacts:gap-2">
        {actions ?? (
          <>
            <ArtifactsRepoMenu />
            <ArtifactsCloneButton className="@max-[640px]/artifacts:hidden" />
          </>
        )}
      </div>
    </div>
  );
}

// =============================================================================
// RepoTabs: Files, Commits, Tokens
// =============================================================================

/**
 * Files, Commits (when the root has `commits`) and Tokens (when it has
 * `tokens`), as Kumo underline tabs. With `getHref` each tab is a link.
 */
export function ArtifactsRepoTabs({ className }: { className?: string }) {
  const { location, navigate, hrefFor, props, labels } = useArtifacts();
  const LinkComponent = useLinkComponent();
  if (!location) return null;

  const items: {
    value: ArtifactsTab;
    label: string;
    icon: typeof FolderIcon;
  }[] = [{ value: "files", label: labels.files, icon: FolderIcon }];
  if (props.commits) {
    items.push({
      value: "commits",
      label: labels.commits,
      icon: GitCommitIcon,
    });
  }
  if (props.tokens) {
    items.push({ value: "tokens", label: labels.tokens, icon: LockSimpleIcon });
  }
  // Phones reach Tokens from the action sheet; the tab shows only while open.
  const phoneHidden = (value: ArtifactsTab) =>
    value === "tokens" && location.tab !== "tokens"
      ? "@max-[640px]/artifacts:hidden"
      : undefined;
  const routerOwnsClicks =
    props.location !== undefined && props.onLocationChange === undefined;

  const target = (tab: ArtifactsTab) => ({
    repo: location.repo,
    ref: location.ref,
    tab,
  });

  return (
    <div data-artifacts-part="repo-tabs" className={className}>
      <Tabs
        variant="underline"
        aria-label={labels.repositoryTabs}
        // Top padding sits inside the scrolling tablist (not on the wrapper)
        // so the 2px :focus-visible ring is never clipped by overflow-y-hidden.
        listClassName="h-9.5 px-3 pt-2"
        value={location.tab}
        onValueChange={(tab) => {
          // Focus stays on the tab, as tabs do.
          if (tab !== location.tab) {
            navigate(target(tab as ArtifactsTab), { focus: false });
          }
        }}
        tabs={items.map(({ value, label, icon: Icon }) => {
          const href = hrefFor(target(value));
          return {
            value,
            className: phoneHidden(value) ?? "",
            label: (
              <span className="inline-flex items-center gap-1.5">
                <Icon className="size-3.5" />
                {label}
              </span>
            ),
            ...(href !== undefined && {
              nativeButton: false,
              render: (tabProps: HTMLAttributes<HTMLAnchorElement>) => (
                <LinkComponent
                  {...tabProps}
                  href={href}
                  onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                    const modified =
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey;
                    if (modified || routerOwnsClicks) return;
                    event.preventDefault();
                    tabProps.onClick?.(event);
                  }}
                />
              ),
            }),
          };
        })}
      />
    </div>
  );
}

// =============================================================================
// PathBar: the ref picker, breadcrumbs, Find a file
// =============================================================================

const CRUMB_LINK =
  "flex shrink-0 items-center gap-1 whitespace-nowrap text-kumo-subtle no-underline hover:text-kumo-default";

/** The path as Kumo breadcrumbs, from the repository root. */
export function ArtifactsBreadcrumbs({ className }: { className?: string }) {
  const { location, labels } = useArtifacts();
  if (!location) return null;
  const crumbs = (location.file ?? location.path).split("/").filter(Boolean);
  const root = { repo: location.repo, ref: location.ref };

  return (
    <Breadcrumbs
      size="sm"
      aria-label={labels.path}
      className={cn("min-w-0 flex-[1_1_12rem]", className)}
    >
      {crumbs.length === 0 ? (
        <Breadcrumbs.Current>{location.repo}</Breadcrumbs.Current>
      ) : (
        <ArtifactsLink to={root} className={CRUMB_LINK}>
          {location.repo}
        </ArtifactsLink>
      )}
      {crumbs.map((part, index) => {
        const target = crumbs.slice(0, index + 1).join("/");
        const last = index === crumbs.length - 1;
        return [
          <Breadcrumbs.Separator key={`${target}-sep`} />,
          last ? (
            <Breadcrumbs.Current key={target}>{part}</Breadcrumbs.Current>
          ) : (
            <ArtifactsLink
              key={target}
              to={{ ...root, path: target }}
              className={CRUMB_LINK}
            >
              {part}
            </ArtifactsLink>
          ),
        ];
      })}
    </Breadcrumbs>
  );
}

/**
 * Branch and tag picker, as a Kumo `Combobox`: search the branches and
 * tags, or type any branch, tag or commit hash and press Enter. Each name
 * shows its short hash, and the default branch says so. Shows the default
 * branch when `location.ref` is empty.
 */
export function ArtifactsRefPicker({
  className,
  open: popupOpen,
  onOpenChange,
}: {
  className?: string;
  /** Whether the list is open. Pair with `onOpenChange`. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { location, labels } = useArtifacts();
  const [query, setQuery] = useState("");
  const { current, currentChoice, groups, pick, refsError, refetchRefs } =
    useRefChoices(query);
  if (!location) return null;

  return (
    <div className={cn("w-44 min-w-0", className)}>
      <Combobox
        items={groups}
        filter={null}
        value={currentChoice}
        isItemEqualToValue={(item: RefChoice, value: RefChoice) =>
          item.ref === value.ref
        }
        size="sm"
        // Enter opens the top match, including a typed ref or hash.
        autoHighlight
        open={popupOpen}
        onOpenChange={(next: boolean) => onOpenChange?.(next)}
        inputValue={query}
        onInputValueChange={(next: string) => setQuery(next)}
        onValueChange={(next: RefChoice | null) => {
          if (next) pick(next.ref);
          setQuery("");
        }}
        itemToStringLabel={(value: RefChoice) => refLabel(value.ref)}
        itemToStringValue={(value: RefChoice) => value.key}
      >
        <Combobox.TriggerValue
          className="w-full"
          aria-label={labels.branchOrTag}
        >
          {(value: unknown) => {
            const shown =
              value &&
              typeof value === "object" &&
              "ref" in value &&
              typeof value.ref === "string"
                ? value.ref
                : current;
            return (
              <span className="flex min-w-0 items-center gap-1.5">
                <GitBranchIcon className="size-3.5 shrink-0 text-kumo-subtle" />
                <span className="truncate font-mono text-xs">
                  {refLabel(shown)}
                </span>
              </span>
            );
          }}
        </Combobox.TriggerValue>
        <Combobox.Content className="w-72" align="start">
          <Combobox.Input
            placeholder={labels.findRef}
            aria-label={labels.findRef}
            spellCheck={false}
          />
          {refsError && (
            <div className="px-2 pb-2">
              <Banner
                variant="error"
                description={labels.refsFailed}
                action={
                  refetchRefs ? (
                    <Banner.Action variant="secondary" onClick={refetchRefs}>
                      {labels.tryAgain}
                    </Banner.Action>
                  ) : undefined
                }
              />
            </div>
          )}
          <Combobox.Empty>{labels.noRefMatches}</Combobox.Empty>
          <Combobox.List>
            {(group: RefChoiceGroup) => (
              <Combobox.Group key={group.kind} items={group.items}>
                <Combobox.GroupLabel>{group.value}</Combobox.GroupLabel>
                <Combobox.Collection>
                  {(item: RefChoice) => (
                    <Combobox.Item key={item.key} value={item}>
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className="truncate font-mono text-xs">
                          {item.label}
                        </span>
                        {item.hint && (
                          <span className="ml-auto shrink-0 text-xs text-kumo-subtle">
                            {item.hint}
                          </span>
                        )}
                      </span>
                    </Combobox.Item>
                  )}
                </Combobox.Collection>
              </Combobox.Group>
            )}
          </Combobox.List>
        </Combobox.Content>
      </Combobox>
    </div>
  );
}

/**
 * Below `sm`, in place of the ref picker: a button naming the branch that
 * opens a Kumo `LayerDialog` sheet of branches and tags, with the short hash
 * under each. The sheet does not focus its field, so the keyboard stays down
 * until you tap it; typing filters, and any ref or hash can be opened.
 */
export function ArtifactsBranchSheet({ className }: { className?: string }) {
  const { location, labels } = useArtifacts();
  const [open, setOpen] = useState(false);
  const ref = location?.ref;
  const [shown, setShown] = useState(ref);
  const current = useCurrentRef();
  if (ref !== shown) {
    setShown(ref);
    setOpen(false);
  }
  if (!location) return null;
  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        icon={<GitBranchIcon />}
        className={cn("max-w-[45%] min-w-0 shrink-0 px-3", className)}
        aria-label={labels.refButton(refLabel(current))}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span className="min-w-0 truncate font-mono text-sm">
          {refLabel(current)}
        </span>
        <CaretDownIcon className="size-4 shrink-0 text-kumo-subtle" />
      </Button>
      <LayerDialog open={open} onOpenChange={setOpen}>
        <LayerDialog.Content>
          <LayerDialog.Title>{labels.switchBranch}</LayerDialog.Title>
          <LayerDialog.Body>
            <BranchSheetBody close={() => setOpen(false)} />
          </LayerDialog.Body>
        </LayerDialog.Content>
      </LayerDialog>
    </>
  );
}

function BranchSheetBody({ close }: { close: () => void }) {
  const { location, labels } = useArtifacts();
  const [query, setQuery] = useState("");
  const rows = useRef<HTMLDivElement>(null);
  const { groups, pick, refsError, refetchRefs } = useRefChoices(query);
  if (!location) return null;

  const onPick = (next: string) => {
    close();
    pick(next);
  };

  return (
    <div className={SHEET_BODY_CLASSES}>
      <ArtifactsSheetSearch
        value={query}
        onValueChange={setQuery}
        label={labels.findRef}
        placeholder={labels.findRef}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            rows.current
              ?.querySelector<HTMLElement>("[data-artifacts-row]")
              ?.click();
          }
        }}
      />
      {refsError && (
        <Banner
          variant="error"
          description={labels.refsFailed}
          action={
            refetchRefs ? (
              <Banner.Action variant="secondary" onClick={refetchRefs}>
                {labels.tryAgain}
              </Banner.Action>
            ) : undefined
          }
        />
      )}
      <div ref={rows} data-artifacts-rows="">
        {groups.map((group) => (
          <ArtifactsSheetGroup key={group.kind} title={group.value}>
            {group.items.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  data-artifacts-row=""
                  onKeyDown={onRowKeyDown}
                  data-current={item.current ? "" : undefined}
                  aria-current={item.current ? "true" : undefined}
                  className={SHEET_ROW_CLASSES}
                  onClick={() => onPick(item.ref)}
                >
                  <span className="grid min-w-0 flex-1">
                    <span className="truncate font-mono text-sm">
                      {item.label}
                    </span>
                    {item.hint && (
                      <span className="truncate text-sm font-normal text-kumo-subtle">
                        {item.hint}
                      </span>
                    )}
                  </span>
                  {item.current && (
                    <CheckIcon aria-hidden className="size-5 shrink-0" />
                  )}
                </button>
              </li>
            ))}
          </ArtifactsSheetGroup>
        ))}
        {groups.length === 0 && (
          <p className="m-0 py-6 text-center text-sm text-kumo-subtle">
            {labels.noRefMatches}
          </p>
        )}
      </div>
    </div>
  );
}

/** The Finder's first match, for Enter and Arrow Down in the path bar's search. */
const firstFinderResult = (from: HTMLElement) =>
  from
    .closest("[data-artifacts-root]")
    ?.querySelector<HTMLElement>(
      '[data-artifacts-part="finder"] [data-artifacts-row]',
    );

/**
 * Under the tabs: the ref picker, then on the files tab the breadcrumbs
 * (below the root) and Find a file (when the root has `paths`). Below `sm`:
 * the branch button, then the file button (with `paths`; else the
 * breadcrumbs), each opening a bottom sheet.
 */
export function ArtifactsPathBar({ className }: { className?: string }) {
  const {
    location,
    labels,
    finderOpen,
    setFinderOpen,
    finderQuery,
    setFinderQuery,
    hasFileSidebar,
    sidebarId,
    sidebarOpen,
    setSidebarOpen,
    props,
  } = useArtifacts();
  const [pickerOpen, setPickerOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!location || location.tab === "tokens") return null;
  const files = location.tab === "files";
  const searching = files && finderOpen;
  const deep = Boolean(location.file ?? location.path);
  const sidebarLabel = sidebarOpen
    ? labels.collapseFileSidebar
    : labels.expandFileSidebar;

  return (
    <div
      data-artifacts-part="path-bar"
      className={cn(cn(BAR_CLASSES, "@max-[640px]/artifacts:h-14"), className)}
    >
      {hasFileSidebar && (
        <Button
          type="button"
          size="sm"
          shape="square"
          variant="ghost"
          className="group/sidebar shrink-0 @max-[1024px]/artifacts:hidden"
          icon={
            // Split the 12px sidebar outline so only its divider moves.
            <svg
              aria-hidden
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.75"
            >
              <rect x="1.5" y="2.25" width="9" height="7.5" rx="0.375" />
              <path
                d="M4.125 2.25v7.5"
                className={cn(
                  "transition-transform duration-200 ease-in-out motion-reduce:transition-none",
                  sidebarOpen
                    ? "group-hover/sidebar:-translate-x-px"
                    : "group-hover/sidebar:translate-x-px",
                )}
              />
            </svg>
          }
          aria-label={sidebarLabel}
          title={sidebarLabel}
          aria-expanded={sidebarOpen}
          aria-controls={sidebarId}
          onClick={() => setSidebarOpen(!sidebarOpen)}
        />
      )}
      {/* Searching shrinks the picker to a branch button, as in the explorer. */}
      <div
        className={cn(
          "-m-px shrink-0 overflow-hidden p-px @max-[640px]/artifacts:hidden",
          ARTIFACTS_MORPH_CLASSES,
          // The picker's width plus the 1px each side that keeps its ring.
          searching ? "w-[calc(1.625rem+2px)]" : "w-[calc(11rem+2px)]",
        )}
      >
        {searching ? (
          <Button
            variant="secondary"
            size="sm"
            shape="square"
            icon={<GitBranchIcon />}
            aria-label={labels.branchOrTag}
            title={labels.branchOrTag}
            onClick={() => {
              setFinderOpen(false);
              // Let the picker grow back before it opens.
              timer.current = setTimeout(() => setPickerOpen(true), 210);
            }}
          />
        ) : (
          <ArtifactsRefPicker
            className="w-44"
            open={pickerOpen}
            onOpenChange={setPickerOpen}
          />
        )}
      </div>
      <ArtifactsBranchSheet className="@min-[640px]/artifacts:hidden" />
      {/* The header names the repository, so the path shows only below
            the root. Phones with `paths` get the file button instead. */}
      {files && deep && !searching && (
        <ArtifactsBreadcrumbs
          className={cn(
            // 12px from the picker, a step more than the bar's gap, so
            // the crumbs don't read as part of the picker.
            "ml-1 flex-1",
            Boolean(props.paths) && "@max-[640px]/artifacts:hidden",
          )}
        />
      )}
      {/* On desktop, the newest commit sits on the branch bar: inline
            beside the picker at the root, or a compact chip beside search when
            breadcrumbs take the middle. */}
      {files && !searching && (
        <ArtifactsBranchCommit
          variant={deep ? "chip" : "line"}
          className="@max-[640px]/artifacts:hidden"
        />
      )}
      {files && Boolean(props.paths) && (
        <ArtifactsFileSheet className="flex-1 @min-[640px]/artifacts:hidden" />
      )}
      {files && Boolean(props.paths) && (
        <ArtifactsSearchMorph
          className={cn(
            // When deep and not searching, Breadcrumbs is `flex-1` so the
            // chip and search sit together at the right; otherwise `ml-auto`
            // pushes search to the right edge.
            (!deep || searching) && "ml-auto",
            "@max-[640px]/artifacts:hidden",
          )}
          // The row less the branch button and the gap.
          openClassName="w-[calc(100%-2.125rem-2px)]"
          open={searching}
          onOpenChange={setFinderOpen}
          value={finderQuery}
          onValueChange={setFinderQuery}
          label={labels.findFileByName}
          placeholder={labels.findFileByName}
          cancelLabel={labels.cancelSearch}
          triggerProps={{ "data-artifacts-finder-trigger": "" }}
          inputProps={{ "data-artifacts-finder-input": "" }}
          onKeyDown={(event) => {
            // Empty, the first row is a recent file: Enter waits for a query.
            if (event.key === "Enter" && finderQuery.trim())
              firstFinderResult(event.currentTarget)?.click();
            if (event.key === "ArrowDown") {
              event.preventDefault();
              firstFinderResult(event.currentTarget)?.focus();
            }
          }}
        />
      )}
    </div>
  );
}
