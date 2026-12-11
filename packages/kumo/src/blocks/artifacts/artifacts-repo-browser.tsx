import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  CaretLeftIcon,
  CaretUpDownIcon,
  CheckIcon,
  CopyIcon,
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  FolderIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitForkIcon,
  LockSimpleIcon,
  TerminalIcon,
  TrashIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { Banner } from "../../components/banner";
import { Breadcrumbs } from "../../components/breadcrumbs";
import {
  Button,
  buttonVariants,
  type ButtonProps,
} from "../../components/button";
import { ClipboardText } from "../../components/clipboard-text";
import { Dialog } from "../../components/dialog";
import { DropdownMenu } from "../../components/dropdown";
import { Input } from "../../components/input";
import { LayerCard } from "../../components/layer-card";
import { LayerDialog } from "../../components/layer-dialog";
import { Loader } from "../../components/loader";
import { Popover } from "../../components/popover";
import { Combobox } from "../../components/combobox";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import { useLinkComponent } from "../../utils/link-provider";
import {
  ArtifactsErrorBanner,
  ArtifactsLink,
  ARTIFACTS_MORPH_CLASSES,
  ArtifactsSearchMorph,
  ArtifactsSheetGroup,
  ArtifactsSheetSearch,
  ArtifactsSkeletonText,
  onRowKeyDown,
  renderPart,
  SHEET_BODY_CLASSES,
  SHEET_ROW_CLASSES,
  useArtifacts,
  useNeed,
  type PartProps,
} from "./artifacts-context";
import { ArtifactsCommits, ArtifactsCommitView } from "./artifacts-commits";
import {
  ArtifactsBranchCommit,
  ArtifactsFiles,
  ArtifactsFileView,
  ArtifactsFinder,
  ArtifactsHeadCommit,
  canDownload,
  downloadFile,
} from "./artifacts-files";
import {
  NAME_MAX_LENGTH,
  NAME_PATTERN,
  TITLE_CLASSES,
} from "./artifacts-repo-list";
import { ArtifactsFileSheet, ArtifactsFileTree } from "./artifacts-file-tree";
import { ArtifactsTokens } from "./artifacts-tokens";
import {
  useCurrentRef,
  useRefChoices,
  type RefChoice,
  type RefChoiceGroup,
} from "./artifacts-refs";
import type {
  ArtifactsNewToken,
  ArtifactsRepo,
  ArtifactsTab,
  ArtifactsTokenScope,
} from "./artifacts-types";
import { repoPath } from "./artifacts-data";
import { defaultCloneCommands, httpsRemote, refLabel } from "./artifacts-utils";

/**
 * One row, always 44px: Kumo's smallest breadcrumbs are 40px, so with padding
 * a file's path would make the bar taller than at the root.
 */
const BAR_CLASSES =
  "flex h-11 items-center gap-2 border-b border-kumo-hairline px-4";

function errorText(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

// =============================================================================
// RepoBrowser: the default layout of one repository
// =============================================================================

export interface ArtifactsRepoBrowserState {
  repo: string;
  tab: ArtifactsTab;
}

export interface ArtifactsRepoBrowserProps extends PartProps<ArtifactsRepoBrowserState> {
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
  const { location, finderOpen, props, repoState } = useArtifacts();
  if (!location) return null;
  if (location.tab === "tokens") return <ArtifactsTokens />;
  if (location.tab === "commits") {
    return location.commit ? <ArtifactsCommitView /> : <ArtifactsCommits />;
  }
  if (finderOpen) return <ArtifactsFinder />;
  // An empty repository has no tree to show: just its empty state.
  if (!props.has.paths || (repoState.isEmptyRepo && !location.file)) {
    return location.file ? <ArtifactsFileView /> : <ArtifactsFiles />;
  }
  // A folder with a README shows it as an open file, under the latest
  // commit; the tree beside it lists the entries. Without one, the folder
  // lists them itself.
  const { tree } = props;
  const readme = location.file ? undefined : repoState.readmePath;
  const listing = props.has.tree && !tree?.data && !tree?.error;
  const asReadme = !location.file && (readme !== undefined || listing);
  // From `lg`, the tree sits beside the view; below, the file bar opens it.
  return (
    <div className="lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      {/* The column runs the full height, so its border does; the tree sticks inside it. */}
      <div className="border-r border-kumo-hairline max-lg:hidden">
        <ArtifactsFileTree
          current={readme}
          className="sticky top-0 max-h-svh"
        />
      </div>
      <div className="min-w-0">
        {location.file || asReadme ? (
          <>
            {!location.file && (
              <ArtifactsHeadCommit className="sm:hidden" avatarOnly />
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
ArtifactsRepoContent.displayName = "Artifacts.RepoContent";

/**
 * One repository: header, tabs, the path bar, then `RepoContent`. Compose
 * the parts yourself for another layout.
 */
export function ArtifactsRepoBrowser({
  back = true,
  className,
  render,
}: ArtifactsRepoBrowserProps) {
  const { location, props, labels } = useArtifacts();
  if (!location) return null;
  const { repo } = props;

  return renderPart(LayerCard, {
    render,
    className,
    // Clip, not hide: the file tree sticks to the page as a long file scrolls.
    baseClassName: "overflow-clip",
    state: { repo: location.repo, tab: location.tab },
    props: {
      "data-artifacts-part": "repo-browser",
      "data-tab": location.tab,
      children:
        repo?.error && !repo.data ? (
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
        ),
    },
  });
}
ArtifactsRepoBrowser.displayName = "Artifacts.RepoBrowser";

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
  if (!props.has.repos) {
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
  const { props, labels, navigate, namespace, namespaces } = useArtifacts();
  useNeed("repos");
  const repos = props.repos;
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

export interface ArtifactsRepoHeaderState {
  /** The open repository's name. */
  repo: string;
}

export interface ArtifactsRepoHeaderProps extends PartProps<ArtifactsRepoHeaderState> {
  /**
   * Show the `Repositories / repo` crumbs: the first goes back to the list,
   * the name switches repository (with `repos`). Below `sm`, a back arrow
   * instead. Default `true`.
   */
  back?: boolean;
  /**
   * Replaces the ⋮ menu and Clone. Compose the action parts with your own
   * Kumo Button props: `<Artifacts.CloneButton variant="secondary" />`.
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
    if (expanded) return;
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight);
    check();
    if (typeof ResizeObserver === "undefined") return;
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
          "m-0 text-sm break-words text-kumo-subtle max-sm:truncate",
          !expanded && "line-clamp-3 max-sm:block",
          reading && "max-sm:hidden",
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
          className="-ml-1.5 justify-self-start max-sm:hidden"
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
  render,
}: ArtifactsRepoHeaderProps) {
  const { location, props, labels, namespace } = useArtifacts();
  if (!location) return null;
  const info = props.repo?.data;
  const name = location.repo;
  // Phones keep the description to the folder views, on one line.
  const reading = Boolean(location.file) || location.tab !== "files";

  return renderPart("div", {
    render,
    className,
    // One grid for both layouts. Below `sm`: back arrow, title, actions on
    // one row. From `sm`: the crumbs and actions, then the title, which gets
    // the full width; without crumbs, the actions sit beside the title.
    baseClassName:
      "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-1 gap-y-2 pt-3 pr-2 pb-2 pl-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-3 sm:px-4",
    state: { repo: name },
    props: {
      "data-artifacts-part": "repo-header",
      children: (
        <>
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
                  "col-start-1 row-start-1 sm:hidden",
                )}
              >
                <CaretLeftIcon aria-hidden className="size-5" />
              </ArtifactsLink>
              {/* `Repositories / repo`: the first leads back to the list, the
                name switches repository across namespaces. */}
              <nav
                aria-label={labels.repositoryCrumbs}
                // Pulled left so the ghost text lines up with the title below.
                className="-ml-2 flex min-w-0 items-center gap-0.5 max-sm:hidden sm:col-start-1 sm:row-start-1"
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
                  <span className="truncate">
                    {props.title ?? labels.repositories}
                  </span>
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
                ? "sm:col-span-2 sm:col-start-1 sm:row-start-2"
                : "max-sm:pl-3 sm:col-start-1",
            )}
          >
            {/* One line; the full name on hover, as GitHub's repo title does. */}
            <h2 className={cn(TITLE_CLASSES, "max-sm:text-lg")} title={name}>
              <span className="truncate">{name}</span>
            </h2>
            {!info && !props.repo?.error && props.has.repo && (
              <ArtifactsSkeletonText
                size="sm"
                width={100}
                className={cn("w-72 max-w-full", reading && "max-sm:hidden")}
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
          <div className="col-start-3 row-start-1 ml-auto flex shrink-0 items-center gap-1 sm:col-start-2 sm:gap-2">
            {actions ?? (
              <>
                <ArtifactsRepoMenu />
                <ArtifactsCloneButton className="max-sm:hidden" />
              </>
            )}
          </div>
        </>
      ),
    },
  });
}
ArtifactsRepoHeader.displayName = "Artifacts.RepoHeader";

/** Kumo Button props the action parts pass to their trigger. */
export type ArtifactsActionButtonProps = Pick<
  ButtonProps,
  "variant" | "size" | "className"
> & {
  /** The trigger's text. */
  label?: string;
};

/** Fork, as a button that opens a dialog asking for the new name. Calls `onForkRepo`, then opens the fork. */
export function ArtifactsForkButton({
  variant,
  size = "sm",
  className,
  label,
}: ArtifactsActionButtonProps) {
  const { location, props, labels } = useArtifacts();
  const [open, setOpen] = useState(false);
  if (!props.onForkRepo || !location) return null;
  return (
    <>
      <Button
        size={size}
        variant={variant}
        className={className}
        icon={<GitForkIcon />}
        onClick={() => setOpen(true)}
      >
        {label ?? labels.fork}
      </Button>
      <ForkDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
ArtifactsForkButton.displayName = "Artifacts.ForkButton";

/** Delete, as a button that opens a dialog asking to confirm. Calls `onDeleteRepo`, then goes back to the list. */
export function ArtifactsDeleteButton({
  variant = "secondary-destructive",
  size = "sm",
  className,
  label,
}: ArtifactsActionButtonProps) {
  const { location, props, labels } = useArtifacts();
  const [open, setOpen] = useState(false);
  if (!props.onDeleteRepo || !location) return null;
  return (
    <>
      <Button
        size={size}
        variant={variant}
        className={className}
        icon={<TrashIcon />}
        {...(label
          ? { children: label }
          : {
              shape: "square" as const,
              "aria-label": labels.deleteLabel(location.repo),
            })}
        onClick={() => setOpen(true)}
      />
      <DeleteDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
ArtifactsDeleteButton.displayName = "Artifacts.DeleteButton";

/** Below Kumo's `sm`, where a LayerDialog is a bottom sheet. Read at click time only. */
const isPhoneWidth = () =>
  typeof window.matchMedia === "function" &&
  !window.matchMedia("(min-width: 640px)").matches;

type RepoDialog = "actions" | "clone" | "fork" | "delete";

/**
 * The ⋮ menu: Fork and Delete (with `onForkRepo`, `onDeleteRepo`), each
 * opening a dialog. Below `sm` the same button opens an action sheet instead:
 * Clone (with `onCreateToken`), Fork and Tokens, then Copy path and Download
 * for the open file, then Delete.
 */
export function ArtifactsRepoMenu({ className }: { className?: string }) {
  const { location, props, labels, repoState } = useArtifacts();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<RepoDialog | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!location) return null;
  const hasClone = Boolean(props.onCreateToken);
  const hasDesktopActions = Boolean(props.onForkRepo || props.onDeleteRepo);
  const hasOpenFile = repoState.openFile !== undefined;
  const hasPhoneActions = Boolean(
    hasDesktopActions || hasClone || props.has.tokens || hasOpenFile,
  );
  if (!hasDesktopActions && !hasPhoneActions) return null;
  const onOpenChange = (open: boolean) => !open && setDialog(null);
  return (
    <>
      <DropdownMenu
        open={menuOpen}
        onOpenChange={(open) => {
          if (open && isPhoneWidth()) setDialog("actions");
          else setMenuOpen(open);
        }}
      >
        <DropdownMenu.Trigger
          render={
            <Button
              ref={trigger}
              size="sm"
              shape="square"
              variant="ghost"
              // A thumb-sized target on phones; Button has no per-breakpoint size.
              className={cn(
                !hasDesktopActions && "sm:hidden",
                "max-sm:size-10",
                className,
              )}
              // The same 20px as the back arrow beside it on phones.
              icon={
                <DotsThreeVerticalIcon
                  weight="bold"
                  className="max-sm:size-5"
                />
              }
              aria-label={labels.repositoryActions}
              title={labels.repositoryActions}
            />
          }
        />
        <DropdownMenu.Content>
          {props.onForkRepo && (
            <DropdownMenu.Item
              icon={GitForkIcon}
              onClick={() => setDialog("fork")}
            >
              {labels.fork}
            </DropdownMenu.Item>
          )}
          {props.onDeleteRepo && (
            <DropdownMenu.Item
              icon={TrashIcon}
              variant="danger"
              onClick={() => setDialog("delete")}
            >
              {labels.delete}
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu>
      <LayerDialog open={dialog === "actions"} onOpenChange={onOpenChange}>
        <LayerDialog.Content finalFocus={trigger}>
          <LayerDialog.Title>{labels.repositoryActions}</LayerDialog.Title>
          <LayerDialog.Body>
            <RepoActionRows choose={setDialog} />
          </LayerDialog.Body>
        </LayerDialog.Content>
      </LayerDialog>
      {props.onCreateToken && (
        <CloneSheet
          open={dialog === "clone"}
          onOpenChange={onOpenChange}
          finalFocus={trigger}
        />
      )}
      {props.onForkRepo && (
        <ForkDialog
          open={dialog === "fork"}
          onOpenChange={onOpenChange}
          finalFocus={trigger}
        />
      )}
      {props.onDeleteRepo && (
        <DeleteDialog
          open={dialog === "delete"}
          onOpenChange={onOpenChange}
          finalFocus={trigger}
        />
      )}
    </>
  );
}

/** One row of the phone action sheet. */
function SheetAction({
  icon: Icon,
  label,
  hint,
  danger,
  disabled,
  onClick,
}: {
  icon: typeof TerminalIcon;
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={cn(
          SHEET_ROW_CLASSES,
          "disabled:cursor-default disabled:opacity-50",
          danger && "text-kumo-danger",
        )}
      >
        <Icon
          aria-hidden
          className={cn(
            "size-5 shrink-0",
            danger ? "text-kumo-danger" : "text-kumo-subtle",
          )}
        />
        <span className="grid min-w-0 flex-1">
          <span className="truncate">{label}</span>
          {hint && (
            <span className="truncate text-sm text-kumo-subtle">{hint}</span>
          )}
        </span>
      </button>
    </li>
  );
}

/** The action sheet's rows, grouped: the repository, the open file, then Delete on its own. */
function RepoActionRows({
  choose,
}: {
  choose: (next: RepoDialog | null) => void;
}) {
  const { location, props, labels, navigate, repoState } = useArtifacts();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!location) return null;
  const file = repoState.openFile;
  const groups: ReactNode[] = [];
  const canClone = Boolean(props.onCreateToken);
  if (canClone || props.onForkRepo || props.has.tokens) {
    groups.push(
      <ul key="repo" className="m-0 list-none p-0">
        {canClone && (
          <SheetAction
            icon={TerminalIcon}
            label={labels.clone}
            disabled={!props.repo?.data}
            onClick={() => choose("clone")}
          />
        )}
        {props.onForkRepo && (
          <SheetAction
            icon={GitForkIcon}
            label={labels.fork}
            onClick={() => choose("fork")}
          />
        )}
        {props.has.tokens && (
          <SheetAction
            icon={LockSimpleIcon}
            label={labels.tokens}
            onClick={() => {
              choose(null);
              navigate(
                { repo: location.repo, ref: location.ref, tab: "tokens" },
                { focus: false },
              );
            }}
          />
        )}
      </ul>,
    );
  }
  if (file) {
    groups.push(
      <ul key="file" className="m-0 list-none p-0">
        <SheetAction
          icon={copied ? CheckIcon : CopyIcon}
          label={copied ? labels.copied : labels.copyPath}
          hint={repoPath(file.path)}
          onClick={() => {
            void navigator.clipboard.writeText(repoPath(file.path)).then(
              () => {
                setCopied(true);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => setCopied(false), 1600);
              },
              () => {},
            );
          }}
        />
        {canDownload(file) && (
          <SheetAction
            icon={DownloadSimpleIcon}
            label={labels.download}
            onClick={() => downloadFile(file)}
          />
        )}
      </ul>,
    );
  }
  if (props.onDeleteRepo) {
    groups.push(
      <ul key="delete" className="m-0 list-none p-0">
        <SheetAction
          icon={TrashIcon}
          label={labels.deleteRepository}
          danger
          onClick={() => choose("delete")}
        />
      </ul>,
    );
  }
  return (
    <>
      {groups.map((group, index) => (
        <div key={index}>
          {index > 0 && <LayerDialog.Separator />}
          {group}
        </div>
      ))}
    </>
  );
}

/** Clone in a LayerDialog: a bottom sheet on phones. */
function CloneSheet({ open, onOpenChange, finalFocus }: ActionDialogProps) {
  const { location, labels } = useArtifacts();
  return (
    <LayerDialog open={open} onOpenChange={onOpenChange}>
      <LayerDialog.Content finalFocus={finalFocus}>
        <LayerDialog.Title>
          {labels.cloneTitle(location?.repo ?? "")}
        </LayerDialog.Title>
        <LayerDialog.Description>
          {labels.cloneDescription}
        </LayerDialog.Description>
        <LayerDialog.Body>
          <div className="grid gap-3.5">{open && <CloneBody size="lg" />}</div>
        </LayerDialog.Body>
      </LayerDialog.Content>
    </LayerDialog>
  );
}
ArtifactsRepoMenu.displayName = "Artifacts.RepoMenu";

interface ActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where focus goes on close. The menu passes its trigger, since the item that opened the dialog is gone. */
  finalFocus?: RefObject<HTMLElement | null>;
}

const DIALOG_TITLE_CLASSES = "m-0 text-base font-semibold text-kumo-default";

/** Asks for the fork's name. Its form mounts on open, so the name starts as `<repo>-fork` each time. */
function ForkDialog({ open, onOpenChange, finalFocus }: ActionDialogProps) {
  const [pending, setPending] = useState(false);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
    >
      <Dialog className="p-6" finalFocus={finalFocus}>
        <ForkForm
          pending={pending}
          setPending={setPending}
          close={() => onOpenChange(false)}
        />
      </Dialog>
    </Dialog.Root>
  );
}

function ForkForm({
  pending,
  setPending,
  close,
}: {
  pending: boolean;
  setPending: (pending: boolean) => void;
  close: () => void;
}) {
  const { location, props, labels, navigate, target } = useArtifacts();
  const source = location?.repo ?? "";
  const [name, setName] = useState(
    // Within the limit, still ending in `-fork`.
    `${source.slice(0, NAME_MAX_LENGTH - "-fork".length)}-fork`,
  );
  const [error, setError] = useState<string>();
  const valid = NAME_PATTERN.test(name.trim());
  const nameError = name.trim() && !valid ? labels.nameRule : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || pending || !props.onForkRepo || !target) return;
    setPending(true);
    setError(undefined);
    try {
      const fork = await props.onForkRepo(name.trim(), target);
      setPending(false);
      close();
      props.repos?.refetch?.();
      navigate({ repo: fork.name });
    } catch (cause) {
      setError(errorText(cause, labels.somethingWentWrong));
      setPending(false);
    }
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <Dialog.Title className={DIALOG_TITLE_CLASSES}>
        {labels.forkTitle(source)}
      </Dialog.Title>
      <Input
        label={labels.forkName}
        maxLength={NAME_MAX_LENGTH}
        required
        spellCheck={false}
        value={name}
        error={nameError}
        onChange={(event) => setName(event.target.value)}
      />
      {error && (
        <Banner variant="error" title={labels.forkFailed} description={error} />
      )}
      <div className="flex justify-end gap-2">
        <Dialog.Close render={<Button disabled={pending} />}>
          {labels.cancel}
        </Dialog.Close>
        <Button
          type="submit"
          variant="primary"
          loading={pending}
          disabled={!valid}
        >
          {labels.forkRepository}
        </Button>
      </div>
    </form>
  );
}

/**
 * Asks to confirm by typing the repository name, aligned with Kumo's
 * DeleteResource block; uses `alertdialog` so an outside click does not close it.
 */
function DeleteDialog({ open, onOpenChange, finalFocus }: ActionDialogProps) {
  const { location, props, labels, navigate, target } = useArtifacts();
  const [confirmationInput, setConfirmationInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const name = location?.repo ?? "";
  const isConfirmed = confirmationInput === name && name.length > 0;

  const reset = () => {
    setConfirmationInput("");
    setCopied(false);
    clearTimeout(copyTimer.current);
    setError(undefined);
  };

  const handleCopy = () => {
    void navigator.clipboard.writeText(name).then(
      () => {
        setCopied(true);
        clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(false), 1500);
      },
      () => {},
    );
  };

  const remove = async (event: FormEvent) => {
    event.preventDefault();
    if (!isConfirmed || pending || !props.onDeleteRepo || !target) return;
    setPending(true);
    setError(undefined);
    try {
      await props.onDeleteRepo(name, target);
      setPending(false);
      reset();
      onOpenChange(false);
      props.repos?.refetch?.();
      navigate(null);
    } catch (cause) {
      setError(errorText(cause, labels.somethingWentWrong));
      setPending(false);
    }
  };

  return (
    <Dialog.Root
      role="alertdialog"
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <Dialog className="p-0" finalFocus={finalFocus}>
        <div className="flex items-center justify-between gap-2 border-b border-kumo-line px-6 py-4">
          <Dialog.Title className="m-0 min-w-0 truncate text-lg font-semibold text-kumo-default">
            {labels.deleteTitle(name)}
          </Dialog.Title>
          <Dialog.Close
            render={(closeProps) => (
              <Button
                {...closeProps}
                variant="ghost"
                shape="square"
                size="sm"
                aria-label={labels.close}
                disabled={pending}
              >
                <XIcon size={18} />
              </Button>
            )}
          />
        </div>

        <form onSubmit={remove}>
          <div className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-2">
              {error && (
                <Banner
                  icon={<WarningCircleIcon />}
                  variant="error"
                  title={labels.deleteFailed}
                  description={error}
                />
              )}
              <Dialog.Description className="m-0 max-w-prose text-base text-pretty text-kumo-subtle">
                {labels.deleteDescription}
              </Dialog.Description>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-base">
                <span className="min-w-0 break-words">
                  Type{" "}
                  <button
                    type="button"
                    className="group inline max-w-full rounded-md bg-kumo-tint px-2 py-1 font-mono text-sm font-semibold break-all hover:cursor-pointer hover:bg-kumo-fill"
                    onClick={handleCopy}
                    aria-label={labels.copyToClipboard(name)}
                  >
                    {name}
                    {copied ? (
                      <CheckIcon
                        size={12}
                        weight="bold"
                        className="ml-1.5 inline"
                      />
                    ) : (
                      <CopyIcon
                        size={12}
                        weight="bold"
                        className="ml-1.5 inline text-kumo-subtle group-hover:text-kumo-default"
                      />
                    )}
                  </button>{" "}
                  to confirm:
                </span>
              </div>
              <Input
                placeholder={name}
                value={confirmationInput}
                onChange={(event) => setConfirmationInput(event.target.value)}
                disabled={pending}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-label={labels.deleteConfirmLabel(name)}
                className="w-full"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-kumo-line px-6 py-4">
            <Dialog.Close
              render={(closeProps) => (
                <Button {...closeProps} variant="secondary" disabled={pending}>
                  {labels.cancel}
                </Button>
              )}
            />
            <Button
              type="submit"
              variant="destructive"
              disabled={!isConfirmed || pending}
              loading={pending}
            >
              {labels.deleteRepository}
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}

// =============================================================================
// CloneButton: Primary CTA ("Copy clone command") + Kumo ClipboardText Git URL
// =============================================================================

const COPIED_RESET_MS = 2500;

function ClonePanel({
  repo,
  size = "base",
}: {
  repo: ArtifactsRepo;
  size?: "base" | "lg";
}) {
  const { props, labels, target, namespace } = useArtifacts();
  const { onCreateToken, allowWriteTokens, getCloneCommands } = props;
  const [token, setToken] = useState<ArtifactsNewToken>();
  const [minting, setMinting] = useState(false);
  const [tokenError, setTokenError] = useState<string>();
  const [copiedText, setCopiedText] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const remote = httpsRemote(repo.remote);

  if (!remote) {
    return (
      <Banner
        variant="error"
        title={labels.noRemote}
        description={labels.noRemoteDescription}
      />
    );
  }

  const activeScope: ArtifactsTokenScope = allowWriteTokens ? "write" : "read";

  const copyWithToken = async () => {
    if (minting || !onCreateToken || !target) return;
    let minted: ArtifactsNewToken | undefined =
      token && token.scope === activeScope ? token : undefined;
    setTokenError(undefined);
    if (!minted) setMinting(true);

    const buildGitCommand = (nextToken: ArtifactsNewToken) => {
      const nextInput = {
        repo,
        remote,
        namespace: namespace ?? undefined,
        token: nextToken,
      };
      return (
        getCloneCommands?.(nextInput).git ?? defaultCloneCommands(nextInput).git
      );
    };

    const getCommand = async () => {
      if (!minted) {
        const created = await onCreateToken(activeScope, target);
        minted = created;
        setToken(created);
      }
      return buildGitCommand(minted);
    };

    try {
      const clipboard = navigator.clipboard;
      if (
        !minted &&
        typeof ClipboardItem === "function" &&
        typeof clipboard?.write === "function"
      ) {
        // Start the clipboard write inside the click gesture so Safari accepts an async mint.
        const commandPromise = getCommand();
        const item = new ClipboardItem({
          "text/plain": commandPromise.then(
            (text) => new Blob([text], { type: "text/plain" }),
          ),
        });
        try {
          await clipboard.write([item]);
          await commandPromise;
        } catch (cause) {
          const command = await commandPromise;
          await clipboard.writeText(command).catch(() => {
            throw cause;
          });
        }
      } else {
        const command = await getCommand();
        await clipboard.writeText(command);
      }
      if (minted) {
        const time = new Date(minted.expires_at).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        });
        setCopiedText(labels.copiedUntil(time));
        clearTimeout(timer.current);
        timer.current = setTimeout(
          () => setCopiedText(undefined),
          COPIED_RESET_MS,
        );
      }
    } catch (cause) {
      setCopiedText(undefined);
      setTokenError(errorText(cause, labels.tokenFailed));
    } finally {
      setMinting(false);
    }
  };

  return (
    <>
      <div className="relative">
        <Button
          variant="primary"
          size={size}
          className={cn(
            "w-full justify-center transition-opacity duration-150 motion-reduce:transition-none",
            copiedText && "opacity-0",
          )}
          loading={minting}
          icon={tokenError ? <ArrowClockwiseIcon /> : <CopyIcon />}
          onClick={() => {
            void copyWithToken();
          }}
        >
          {tokenError ? labels.tryAgain : labels.copyCloneCommand}
        </Button>
        <output
          aria-live="polite"
          className={
            copiedText
              ? "pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 rounded-lg border border-kumo-success/30 bg-kumo-success-tint px-3 text-sm font-medium text-kumo-success"
              : "sr-only"
          }
        >
          {copiedText && (
            <CheckIcon aria-hidden="true" className="size-4 shrink-0" />
          )}
          {copiedText ?? ""}
        </output>
      </div>

      {tokenError && (
        <Banner
          role="alert"
          variant="error"
          size="sm"
          icon={<WarningCircleIcon size={16} />}
          description={tokenError}
        />
      )}

      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-kumo-subtle">
          {labels.gitUrl}
        </span>
        <ClipboardText
          text={remote}
          size={size}
          className="w-full"
          labels={{ copyAction: labels.copyRow(labels.gitUrl) }}
        />
      </div>
    </>
  );
}

export interface ArtifactsCloneButtonProps extends ArtifactsActionButtonProps {
  /** Below `sm`, render as an icon-only button with `aria-label`. Used in `RepoHeader`. */
  compactOnPhone?: boolean;
}

/**
 * Clone, in a popover without an arrow (a bottom sheet below `sm`): primary
 * "Copy clone command" CTA that mints a short-lived token lazily on click,
 * followed by Kumo's `ClipboardText` for the Git URL. Hidden when
 * `onCreateToken` is not provided.
 */
export function ArtifactsCloneButton({
  variant = "primary",
  size = "sm",
  className,
  label,
  compactOnPhone = false,
}: ArtifactsCloneButtonProps) {
  const { location, props, labels } = useArtifacts();
  const [popover, setPopover] = useState(false);
  const [sheet, setSheet] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!location || !props.onCreateToken) return null;
  const repo = props.repo;
  const text = label ?? labels.clone;

  return (
    <>
      <Popover.Root
        open={popover}
        onOpenChange={(open) => {
          // Below `sm` it opens as a bottom sheet instead.
          if (open && isPhoneWidth()) setSheet(true);
          else setPopover(open);
        }}
      >
        <Popover.Trigger
          render={
            <Button
              ref={trigger}
              variant={variant}
              size={size}
              className={cn(
                // A thumb-sized icon-only target on phones; Button has no per-breakpoint size.
                compactOnPhone && "max-sm:size-10 max-sm:px-0",
                className,
              )}
              icon={
                <TerminalIcon
                  className={compactOnPhone ? "max-sm:size-5" : undefined}
                />
              }
              aria-label={compactOnPhone ? text : undefined}
              disabled={!repo?.data}
            />
          }
        >
          <span className={compactOnPhone ? "max-sm:sr-only" : undefined}>
            {text}
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner side="bottom" align="end" sideOffset={6}>
            <Popover.Popup className="grid w-[min(22rem,calc(100vw-2rem))] gap-3 p-4">
              <div className="grid gap-0.5">
                <Popover.Title className="m-0 text-sm leading-5 font-semibold text-kumo-default">
                  {labels.cloneTitle(location.repo)}
                </Popover.Title>
                <Popover.Description className="m-0 text-xs leading-4 text-kumo-subtle">
                  {labels.cloneDescription}
                </Popover.Description>
              </div>
              {popover && <CloneBody />}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      <CloneSheet open={sheet} onOpenChange={setSheet} finalFocus={trigger} />
    </>
  );
}

/** The clone panel once the repository has loaded. */
function CloneBody({ size = "base" }: { size?: "base" | "lg" }) {
  const { props } = useArtifacts();
  const repo = props.repo;
  return repo?.data ? (
    // Keyed by repo, so a token minted for one never shows for the next.
    <ClonePanel key={repo.data.name} repo={repo.data} size={size} />
  ) : repo?.error ? (
    <Banner variant="error" description={repo.error.message} />
  ) : (
    <Loader />
  );
}
ArtifactsCloneButton.displayName = "Artifacts.CloneButton";

// =============================================================================
// RepoTabs: Files, Commits, Tokens
// =============================================================================

export interface ArtifactsRepoTabsState {
  tab: ArtifactsTab;
}

/**
 * Files, Commits (when the root has `commits`) and Tokens (when it has
 * `tokens`), as Kumo underline tabs. With `getHref` each tab is a link.
 */
export function ArtifactsRepoTabs({
  className,
  render,
}: PartProps<ArtifactsRepoTabsState>) {
  const { location, navigate, hrefFor, props, labels } = useArtifacts();
  const LinkComponent = useLinkComponent();
  if (!location) return null;

  const items: {
    value: ArtifactsTab;
    label: string;
    icon: typeof FolderIcon;
  }[] = [{ value: "files", label: labels.files, icon: FolderIcon }];
  if (props.has.commits) {
    items.push({
      value: "commits",
      label: labels.commits,
      icon: GitCommitIcon,
    });
  }
  if (props.has.tokens) {
    items.push({ value: "tokens", label: labels.tokens, icon: LockSimpleIcon });
  }
  // Phones reach Tokens from the action sheet; the tab shows only while open.
  const phoneHidden = (value: ArtifactsTab) =>
    value === "tokens" && location.tab !== "tokens"
      ? "max-sm:hidden"
      : undefined;
  const routerOwnsClicks =
    props.location !== undefined && props.onLocationChange === undefined;

  const target = (tab: ArtifactsTab) => ({
    repo: location.repo,
    ref: location.ref,
    tab,
  });

  return renderPart("div", {
    render,
    className,
    state: { tab: location.tab },
    props: {
      "data-artifacts-part": "repo-tabs",
      children: (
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
              className: phoneHidden(value),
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
      ),
    },
  });
}
ArtifactsRepoTabs.displayName = "Artifacts.RepoTabs";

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
ArtifactsBreadcrumbs.displayName = "Artifacts.Breadcrumbs";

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
ArtifactsRefPicker.displayName = "Artifacts.RefPicker";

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
ArtifactsBranchSheet.displayName = "Artifacts.BranchSheet";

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
export function ArtifactsPathBar({
  className,
  render,
}: PartProps<{ tab: ArtifactsTab }>) {
  const {
    location,
    labels,
    finderOpen,
    setFinderOpen,
    finderQuery,
    setFinderQuery,
    props,
  } = useArtifacts();
  const [pickerOpen, setPickerOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!location || location.tab === "tokens") return null;
  const files = location.tab === "files";
  const searching = files && finderOpen;
  const deep = Boolean(location.file ?? location.path);

  return renderPart("div", {
    render,
    className,
    // Below `sm`: the branch and file buttons, 40px each.
    baseClassName: cn(BAR_CLASSES, "max-sm:h-14"),
    state: { tab: location.tab },
    props: {
      "data-artifacts-part": "path-bar",
      children: (
        <>
          {/* Searching shrinks the picker to a branch button, as in the explorer. */}
          <div
            className={cn(
              "-m-px shrink-0 overflow-hidden p-px max-sm:hidden",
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
          <ArtifactsBranchSheet className="sm:hidden" />
          {/* The header names the repository, so the path shows only below
            the root. Phones with `paths` get the file button instead. */}
          {files && deep && !searching && (
            <ArtifactsBreadcrumbs
              className={cn(
                // 12px from the picker, a step more than the bar's gap, so
                // the crumbs don't read as part of the picker.
                "ml-1 flex-1",
                props.has.paths && "max-sm:hidden",
              )}
            />
          )}
          {/* On desktop, the newest commit sits on the branch bar: inline
            beside the picker at the root, or a compact chip beside search when
            breadcrumbs take the middle. */}
          {files && !searching && (
            <ArtifactsBranchCommit
              variant={deep ? "chip" : "line"}
              className="max-sm:hidden"
            />
          )}
          {files && props.has.paths && (
            <ArtifactsFileSheet className="flex-1 sm:hidden" />
          )}
          {files && props.has.paths && (
            <ArtifactsSearchMorph
              className={cn(
                // When deep and not searching, Breadcrumbs is `flex-1` so the
                // chip and search sit together at the right; otherwise `ml-auto`
                // pushes search to the right edge.
                (!deep || searching) && "ml-auto",
                "max-sm:hidden",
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
        </>
      ),
    },
  });
}
ArtifactsPathBar.displayName = "Artifacts.PathBar";
