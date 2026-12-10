import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  CaretUpDownIcon,
  CheckIcon,
  CopyIcon,
  DotsThreeVerticalIcon,
  FolderIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitForkIcon,
  LockSimpleIcon,
  TerminalIcon,
  TrashIcon,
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
  ArtifactsSkeletonText,
  renderPart,
  useArtifacts,
  useLabels,
  useNeed,
  type PartProps,
} from "./artifacts-context";
import { ArtifactsCommits, ArtifactsCommitView } from "./artifacts-commits";
import {
  ArtifactsFiles,
  ArtifactsFileView,
  ArtifactsFinder,
  ArtifactsHeadCommit,
} from "./artifacts-files";
import {
  NAME_MAX_LENGTH,
  NAME_PATTERN,
  TITLE_CLASSES,
} from "./artifacts-repo-list";
import { ArtifactsFileTree } from "./artifacts-file-tree";
import { ArtifactsTokens } from "./artifacts-tokens";
import type {
  ArtifactsNewToken,
  ArtifactsRepo,
  ArtifactsTab,
  ArtifactsTokenScope,
} from "./artifacts-types";
import {
  defaultCloneCommands,
  findReadme,
  httpsRemote,
  joinPath,
  refLabel,
} from "./artifacts-utils";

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
  const { location, finderOpen, props } = useArtifacts();
  if (!location) return null;
  if (location.tab === "tokens") return <ArtifactsTokens />;
  if (location.tab === "commits") {
    return location.commit ? <ArtifactsCommitView /> : <ArtifactsCommits />;
  }
  if (finderOpen) return <ArtifactsFinder />;
  // An empty repository has no tree to show: just its empty state.
  const isEmptyRepo =
    !location.ref && !location.path && props.commits?.data?.items.length === 0;
  if (!props.has.paths || (isEmptyRepo && !location.file)) {
    return location.file ? <ArtifactsFileView /> : <ArtifactsFiles />;
  }
  // A folder with a README shows it as an open file, under the latest
  // commit; the tree beside it lists the entries. Without one, the folder
  // lists them itself.
  const { tree } = props;
  const readme = location.file ? undefined : findReadme(tree?.data);
  const listing = props.has.tree && !tree?.data && !tree?.error;
  const asReadme = !location.file && (readme !== undefined || listing);
  // From `lg`, the tree sits beside the view; below, the file bar opens it.
  return (
    <div className="lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      {/* The column runs the full height, so its border does; the tree sticks inside it. */}
      <div className="border-r border-kumo-hairline max-lg:hidden">
        <ArtifactsFileTree
          current={readme && joinPath(location.path, readme.name)}
          className="sticky top-0 max-h-svh"
        />
      </div>
      <div className="min-w-0">
        {location.file ? (
          <ArtifactsFileView />
        ) : asReadme ? (
          <>
            <ArtifactsHeadCommit />
            <ArtifactsFileView readme />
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
  const shown = items.slice(0, SWITCHER_LIMIT);
  const several = namespaces.length > 1;
  return (
    <>
      {shown.map((repo) => {
        const selected =
          repo.name === current && (!several || repo.namespace === namespace);
        return (
          <DropdownMenu.Item
            key={`${repo.namespace ?? ""}/${repo.name}`}
            selected={selected}
            onClick={() => {
              if (!selected) {
                navigate({ namespace: repo.namespace, repo: repo.name });
              }
            }}
          >
            <span className="flex max-w-72 min-w-0 items-baseline gap-2">
              <span className="min-w-0 truncate">{repo.name}</span>
              {several && repo.namespace && (
                // Gives way slower than the name, as the row badge does.
                <span className="min-w-0 shrink-[0.2] truncate text-kumo-subtle">
                  {repo.namespace}
                </span>
              )}
            </span>
          </DropdownMenu.Item>
        );
      })}
      {(items.length > shown.length || repos?.data?.hasMore) && (
        <>
          <DropdownMenu.Separator />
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
   * the name switches repository (with `repos`). Default `true`.
   */
  back?: boolean;
  /**
   * Replaces the ⋮ menu and Clone. Compose the action parts with your own
   * Kumo Button props: `<Artifacts.CloneButton variant="secondary" />`.
   */
  actions?: ReactNode;
}

/**
 * `Repositories / repo` crumbs with the ⋮ menu and Clone on their row, then
 * the namespace (with several), the name and the description.
 */
export function ArtifactsRepoHeader({
  back = true,
  actions,
  className,
  render,
}: ArtifactsRepoHeaderProps) {
  const { location, props, labels, namespace, namespaces } = useArtifacts();
  if (!location) return null;
  const info = props.repo?.data;
  const name = location.repo;
  const actionButtons = (
    // Pushed right, since the title block stops at its readable width.
    <div className="ml-auto flex shrink-0 items-center gap-2">
      {actions ?? (
        <>
          <ArtifactsRepoMenu />
          {/* Below `sm`, Clone is in the ⋮ menu. */}
          <ArtifactsCloneButton className="max-sm:hidden" />
        </>
      )}
    </div>
  );

  return renderPart("div", {
    render,
    className,
    baseClassName: "grid gap-2 px-4 pt-3 pb-2",
    state: { repo: name },
    props: {
      "data-artifacts-part": "repo-header",
      children: (
        <>
          {back && (
            // The actions share the crumbs' row, so the title below gets the
            // full width; the crumbs truncate before the actions shrink.
            <div className="flex min-w-0 items-center gap-3">
              {/* `Repositories / repo`: the first leads back to the list, the
                name switches repository across namespaces. */}
              <nav
                aria-label={labels.repositoryCrumbs}
                // Pulled left so the ghost text lines up with the title below.
                className="-ml-2 flex min-w-0 flex-1 items-center gap-0.5"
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
              {actionButtons}
            </div>
          )}
          <div className="flex items-start gap-3">
            {/* A readable measure: the title truncates and the description
              wraps in full at this width. */}
            <div className="grid max-w-xl min-w-0 flex-1 gap-0.5">
              {namespaces.length > 1 && namespace && (
                // The namespace as an eyebrow over the name, as plain text.
                <p className="m-0 truncate text-xs text-kumo-subtle">
                  <span className="sr-only">{labels.namespace} </span>
                  {namespace}
                </p>
              )}
              {/* One line; the full name on hover, as GitHub's repo title does. */}
              <h2 className={TITLE_CLASSES} title={name}>
                <span className="truncate">{name}</span>
              </h2>
              {!info && !props.repo?.error && props.has.repo && (
                <ArtifactsSkeletonText
                  size="sm"
                  width={100}
                  className="w-72 max-w-full"
                />
              )}
              {info?.description && (
                <p className="m-0 text-sm break-words text-kumo-subtle">
                  {info.description}
                </p>
              )}
            </div>
            {/* Without crumbs, the actions stay beside the title. */}
            {!back && actionButtons}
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

/**
 * The header's ⋮ menu: Fork and Delete (with `onForkRepo`, `onDeleteRepo`),
 * and below `sm` Clone, each opening a dialog.
 */
export function ArtifactsRepoMenu({ className }: { className?: string }) {
  const { location, props, labels } = useArtifacts();
  const [dialog, setDialog] = useState<"fork" | "delete" | "clone" | null>(
    null,
  );
  const trigger = useRef<HTMLButtonElement>(null);
  if (!location) return null;
  // Clone is in the menu below `sm` only; with nothing else, so is the menu.
  const actions = Boolean(props.onForkRepo || props.onDeleteRepo);
  const onOpenChange = (open: boolean) => !open && setDialog(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenu.Trigger
          render={
            <Button
              ref={trigger}
              size="sm"
              shape="square"
              variant="ghost"
              className={cn(!actions && "sm:hidden", className)}
              icon={<DotsThreeVerticalIcon weight="bold" />}
              aria-label={labels.repositoryActions}
              title={labels.repositoryActions}
            />
          }
        />
        <DropdownMenu.Content>
          <DropdownMenu.Item
            icon={TerminalIcon}
            className="sm:hidden"
            disabled={!props.repo?.data}
            onClick={() => setDialog("clone")}
          >
            {labels.clone}
          </DropdownMenu.Item>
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
      {props.onForkRepo && (
        <ForkDialog
          open={dialog === "fork"}
          onOpenChange={onOpenChange}
          finalFocus={trigger}
        />
      )}
      <Dialog.Root
        open={dialog === "clone"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <Dialog size="lg" className="grid gap-3 p-6" finalFocus={trigger}>
          <Dialog.Title className={DIALOG_TITLE_CLASSES}>
            {labels.cloneTitle(location.repo)}
          </Dialog.Title>
          <CloneBody />
        </Dialog>
      </Dialog.Root>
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

/** Asks to confirm, as Kumo's alert dialog: an outside click does not close it. */
function DeleteDialog({ open, onOpenChange, finalFocus }: ActionDialogProps) {
  const { location, props, labels, navigate, target } = useArtifacts();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const name = location?.repo ?? "";

  const remove = async () => {
    if (!props.onDeleteRepo || !target) return;
    setPending(true);
    setError(undefined);
    try {
      await props.onDeleteRepo(name, target);
      setPending(false);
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
        if (!next) setError(undefined);
        onOpenChange(next);
      }}
    >
      <Dialog className="grid gap-4 p-6" finalFocus={finalFocus}>
        <div className="grid gap-1">
          <Dialog.Title className={DIALOG_TITLE_CLASSES}>
            {labels.deleteTitle(name)}
          </Dialog.Title>
          <Dialog.Description className="m-0 text-sm text-kumo-subtle">
            {labels.deleteDescription}
          </Dialog.Description>
        </div>
        {error && (
          <Banner
            variant="error"
            title={labels.deleteFailed}
            description={error}
          />
        )}
        <div className="flex justify-end gap-2">
          <Dialog.Close render={<Button disabled={pending} />}>
            {labels.keepRepository}
          </Dialog.Close>
          <Button variant="destructive" loading={pending} onClick={remove}>
            {labels.deleteRepository}
          </Button>
        </div>
      </Dialog>
    </Dialog.Root>
  );
}

// =============================================================================
// CloneButton: Git, CLI, Set up with agent
// =============================================================================

type CloneTab = "git" | "cli" | "agent";

/** A multi-line command or prompt with a copy button. Kumo's ClipboardText is one line. */
function CopyBlock({ text, label }: { text: string; label: string }) {
  const labels = useLabels();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <div className="grid gap-2">
      <pre
        // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region must take focus so keyboard users can scroll it
        tabIndex={0}
        className="m-0 max-h-48 overflow-auto rounded-md bg-kumo-recessed p-2.5 font-mono text-xs break-all whitespace-pre-wrap text-kumo-default ring ring-kumo-hairline"
      >
        {text}
      </pre>
      <Button
        size="sm"
        icon={copied ? <CheckIcon /> : <CopyIcon />}
        className="justify-self-start"
        onClick={() => {
          void navigator.clipboard.writeText(text).then(
            () => {
              setCopied(true);
              clearTimeout(timer.current);
              timer.current = setTimeout(() => setCopied(false), 1600);
            },
            // Clipboard access denied: the text stays selectable above.
            () => {},
          );
        }}
      >
        {copied ? labels.copied : label}
      </Button>
    </div>
  );
}

function ClonePanel({ repo }: { repo: ArtifactsRepo }) {
  const { props, labels, target, namespace } = useArtifacts();
  const { onCreateToken, allowWriteTokens, getCloneCommands } = props;
  const [tab, setTab] = useState<CloneTab>("git");
  const [scope, setScope] = useState<ArtifactsTokenScope>("read");
  const [token, setToken] = useState<ArtifactsNewToken>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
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

  const input = { repo, remote, namespace: namespace ?? undefined, token };
  // The default commands never hold the token: they read $ARTIFACTS_TOKEN.
  const commands = {
    ...defaultCloneCommands(input),
    ...getCloneCommands?.(input),
  };

  const generate = async () => {
    if (!onCreateToken || !target) return;
    setPending(true);
    setError(undefined);
    try {
      setToken(await onCreateToken(scope, target));
    } catch (cause) {
      setError(errorText(cause, labels.somethingWentWrong));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <Tabs
        variant="segmented"
        size="sm"
        aria-label={labels.howToClone}
        value={tab}
        onValueChange={(next) =>
          setTab(next === "cli" || next === "agent" ? next : "git")
        }
        tabs={[
          { value: "git", label: labels.cloneGit },
          { value: "cli", label: labels.cloneCli },
          { value: "agent", label: labels.cloneAgent },
        ]}
      />
      {tab === "git" && (
        <>
          <div className="grid gap-1">
            <span className="text-xs font-medium text-kumo-default">
              {labels.gitRemote}
            </span>
            <ClipboardText text={remote} size="sm" />
          </div>
          <div className="grid gap-1">
            <span className="text-xs font-medium text-kumo-default">
              {labels.cloneHeading}
            </span>
            <CopyBlock text={commands.git} label={labels.copyCommand} />
            <span className="text-xs text-kumo-subtle">
              {labels.tokenFromEnv}
            </span>
          </div>
          {onCreateToken &&
            (token ? (
              <div className="grid gap-1">
                <span className="text-xs font-medium text-kumo-default">
                  {labels.tokenHeading(token.scope)}
                </span>
                <ClipboardText text={token.plaintext} size="sm" />
                <span className="text-xs text-kumo-subtle">
                  {labels.tokenShownOnce(
                    new Date(token.expires_at).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    }),
                  )}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {allowWriteTokens && (
                  <Tabs
                    variant="segmented"
                    size="sm"
                    aria-label={labels.tokenAccess}
                    value={scope}
                    onValueChange={(next) =>
                      setScope(next === "write" ? "write" : "read")
                    }
                    tabs={[
                      { value: "read", label: labels.readOnlyToken },
                      { value: "write", label: labels.readWriteToken },
                    ]}
                  />
                )}
                <span className="flex-1" />
                <Button size="sm" loading={pending} onClick={generate}>
                  {labels.getCloneCommand}
                </Button>
              </div>
            ))}
          {error && (
            <Banner
              variant="error"
              title={labels.tokenFailed}
              description={error}
            />
          )}
        </>
      )}
      {tab === "cli" && (
        <>
          <span className="text-xs text-kumo-subtle">{labels.cliNote}</span>
          <CopyBlock text={commands.cli} label={labels.copyCommand} />
        </>
      )}
      {tab === "agent" && (
        <>
          <span className="text-xs text-kumo-subtle">{labels.agentNote}</span>
          <CopyBlock text={commands.agent} label={labels.copyPrompt} />
        </>
      )}
    </>
  );
}

/**
 * Clone, in a popover: Git (the remote, and a fresh token when
 * `onCreateToken` is given), the `cf` CLI, or a prompt for a coding agent.
 */
export function ArtifactsCloneButton({
  variant = "primary",
  size = "sm",
  className,
  label,
}: ArtifactsActionButtonProps) {
  const { location, props, labels } = useArtifacts();
  if (!location) return null;
  const repo = props.repo;

  return (
    <Popover.Root>
      <Popover.Trigger
        render={
          <Button
            variant={variant}
            size={size}
            className={className}
            icon={<TerminalIcon />}
            disabled={!repo?.data}
          />
        }
      >
        {label ?? labels.clone}
      </Popover.Trigger>
      <Popover.Content
        side="bottom"
        align="end"
        className="grid w-[min(30rem,calc(100vw-2rem))] gap-3 p-4"
      >
        <Popover.Title className="text-sm font-semibold">
          {labels.cloneTitle(location.repo)}
        </Popover.Title>
        <CloneBody />
      </Popover.Content>
    </Popover.Root>
  );
}

/** The clone panel once the repository has loaded. */
function CloneBody() {
  const { props } = useArtifacts();
  const repo = props.repo;
  return repo?.data ? (
    // Keyed by repo, so a token minted for one never shows for the next.
    <ClonePanel key={repo.data.name} repo={repo.data} />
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
    // Kumo's underline tabs pad only below; this matches it above.
    baseClassName: "pt-2",
    state: { tab: location.tab },
    props: {
      "data-artifacts-part": "repo-tabs",
      children: (
        <Tabs
          variant="underline"
          aria-label={labels.repositoryTabs}
          listClassName="px-3"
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

interface RefGroup {
  value: string;
  items: string[];
}

/**
 * Branch and tag picker, as a Kumo `Combobox`: search the branches and
 * tags, or type any branch, tag or commit hash and press Enter. Shows the
 * default branch when `location.ref` is empty.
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
  const { location, props, labels, navigate } = useArtifacts();
  const [query, setQuery] = useState("");
  if (!location) return null;
  const refs = props.refs?.data;
  const refsError = props.refs?.error;
  const defaultBranch =
    refs?.defaultBranch ?? props.repo?.data?.default_branch ?? "main";
  const current = location.ref || defaultBranch;
  const branches = refs?.branches.length
    ? refs.branches.map((ref) => ref.name)
    : [defaultBranch];
  const tags = refs?.tags.map((ref) => ref.name) ?? [];
  const known = new Set([...branches, ...tags]);
  const typed = query.trim();

  const groups: RefGroup[] = [{ value: labels.branches, items: branches }];
  if (tags.length > 0) groups.push({ value: labels.tags, items: tags });
  if (!known.has(current)) {
    groups.push({ value: labels.commitRef, items: [current] });
  }
  // Anything typed can be opened: a commit hash, or a ref not listed.
  if (typed && !known.has(typed) && typed !== current) {
    groups.push({ value: labels.goTo, items: [typed] });
  }

  const open = (next: string) => {
    if (!next || next === current) return;
    navigate(
      {
        repo: location.repo,
        tab: location.tab,
        ref: next === defaultBranch ? "" : next,
      },
      { focus: false },
    );
  };

  return (
    <div className={cn("w-44 min-w-0", className)}>
      <Combobox
        items={groups}
        value={current}
        size="sm"
        // Enter opens the top match, including a typed ref or hash.
        autoHighlight
        open={popupOpen}
        onOpenChange={(next: boolean) => onOpenChange?.(next)}
        inputValue={query}
        onInputValueChange={(next: string) => setQuery(next)}
        onValueChange={(next) => {
          if (typeof next === "string") open(next);
          setQuery("");
        }}
        itemToStringLabel={(value: unknown) => refLabel(String(value))}
      >
        <Combobox.TriggerValue
          className="w-full"
          aria-label={labels.branchOrTag}
        >
          {(value: unknown) => (
            <span className="flex min-w-0 items-center gap-1.5">
              <GitBranchIcon className="size-3.5 shrink-0 text-kumo-subtle" />
              <span className="truncate font-mono text-xs">
                {refLabel(typeof value === "string" ? value : current)}
              </span>
            </span>
          )}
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
                  props.refs?.refetch ? (
                    <Banner.Action
                      variant="secondary"
                      onClick={props.refs.refetch}
                    >
                      {labels.tryAgain}
                    </Banner.Action>
                  ) : undefined
                }
              />
            </div>
          )}
          <Combobox.Empty>{labels.noRefMatches}</Combobox.Empty>
          <Combobox.List>
            {(group: RefGroup) => (
              <Combobox.Group key={group.value} items={group.items}>
                <Combobox.GroupLabel>{group.value}</Combobox.GroupLabel>
                <Combobox.Collection>
                  {(name: string) => (
                    <Combobox.Item key={`${group.value}:${name}`} value={name}>
                      <span className="truncate font-mono text-xs">
                        {group.value === labels.goTo
                          ? labels.goToRef(refLabel(name))
                          : refLabel(name)}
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

/** The Finder's first match, for Enter and Arrow Down in the path bar's search. */
const firstFinderResult = (from: HTMLElement) =>
  from
    .closest("[data-artifacts-root]")
    ?.querySelector<HTMLElement>(
      '[data-artifacts-part="finder"] [data-artifacts-row]',
    );

/**
 * Under the tabs: the ref picker, then on the files tab the breadcrumbs
 * (below the root) and Find a file (when the root has `paths`).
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
    baseClassName: BAR_CLASSES,
    state: { tab: location.tab },
    props: {
      "data-artifacts-part": "path-bar",
      children: (
        <>
          {/* Searching shrinks the picker to a branch button, as in the explorer. */}
          <div
            className={cn(
              "-m-px shrink-0 overflow-hidden p-px",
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
          {/* The header names the repository, so the path shows only below the root. */}
          {files && deep && !searching && (
            <ArtifactsBreadcrumbs className="flex-1" />
          )}
          {files && props.has.paths && (
            <ArtifactsSearchMorph
              className="ml-auto"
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
                if (event.key === "Enter")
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
