import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeftIcon,
  BookBookmarkIcon,
  CheckIcon,
  CopyIcon,
  FolderIcon,
  GitBranchIcon,
  GitCommitIcon,
  GitForkIcon,
  LockSimpleIcon,
  MagnifyingGlassIcon,
  TerminalWindowIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { Badge } from "../../components/badge";
import { Banner } from "../../components/banner";
import { Breadcrumbs } from "../../components/breadcrumbs";
import {
  Button,
  buttonVariants,
  type ButtonProps,
} from "../../components/button";
import { ClipboardText } from "../../components/clipboard-text";
import { Input } from "../../components/input";
import { LayerCard } from "../../components/layer-card";
import { Loader } from "../../components/loader";
import { Popover } from "../../components/popover";
import { Select } from "../../components/select";
import { Tabs } from "../../components/tabs";
import { useLinkComponent } from "../../utils/link-provider";
import {
  ArtifactsErrorBanner,
  ArtifactsLink,
  renderPart,
  useArtifacts,
  useLabels,
  type PartProps,
} from "./artifacts-context";
import { ArtifactsCommits, ArtifactsCommitView } from "./artifacts-commits";
import {
  ArtifactsFiles,
  ArtifactsFileView,
  ArtifactsFinder,
} from "./artifacts-files";
import { HEADER_CLASSES, TITLE_CLASSES } from "./artifacts-repo-list";
import { ArtifactsTokens } from "./artifacts-tokens";
import type {
  ArtifactsNewToken,
  ArtifactsRepo,
  ArtifactsTab,
  ArtifactsTokenScope,
} from "./artifacts-types";
import { defaultCloneCommands, refLabel } from "./artifacts-utils";

const BAR_CLASSES =
  "flex min-h-11 flex-wrap items-center gap-2 border-b border-kumo-hairline px-4 py-1.5";

function errorText(cause: unknown) {
  return cause instanceof Error && cause.message
    ? cause.message
    : "Something went wrong.";
}

// =============================================================================
// RepoBrowser: the default layout of one repository
// =============================================================================

export interface ArtifactsRepoBrowserState {
  repo: string;
  tab: ArtifactsTab;
}

export type ArtifactsRepoBrowserProps = PartProps<ArtifactsRepoBrowserState>;

/**
 * One repository: header, tabs, the path bar, then files, a file, the
 * finder, commits, one commit or tokens. Compose the parts yourself for
 * another layout.
 */
export function ArtifactsRepoBrowser({
  className,
  render,
}: ArtifactsRepoBrowserProps) {
  const { location, props, labels, finderOpen } = useArtifacts();
  if (!location) return null;
  const { repo } = props;

  const content =
    location.tab === "tokens" ? (
      <ArtifactsTokens />
    ) : location.tab === "commits" && location.commit ? (
      <ArtifactsCommitView />
    ) : location.tab === "commits" ? (
      <ArtifactsCommits />
    ) : finderOpen ? (
      <ArtifactsFinder />
    ) : location.file ? (
      <ArtifactsFileView />
    ) : (
      <ArtifactsFiles />
    );

  return renderPart(LayerCard, {
    render,
    className,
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
              <ArtifactsLink
                to={null}
                className={buttonVariants({ size: "sm", variant: "ghost" })}
              >
                {labels.backToRepositories}
              </ArtifactsLink>
            }
          />
        ) : (
          <>
            <ArtifactsRepoHeader />
            <ArtifactsRepoTabs />
            <ArtifactsPathBar />
            {content}
          </>
        ),
    },
  });
}
ArtifactsRepoBrowser.displayName = "Artifacts.RepoBrowser";

// =============================================================================
// RepoHeader
// =============================================================================

export interface ArtifactsRepoHeaderState {
  readOnly: boolean;
}

export interface ArtifactsRepoHeaderProps extends PartProps<ArtifactsRepoHeaderState> {
  /** Show the back arrow to the repository list. Default `true`. */
  back?: boolean;
  /**
   * Replaces Fork, Delete and Clone. Compose the action parts with your own
   * Kumo Button props: `<Artifacts.CloneButton variant="secondary" />`.
   */
  actions?: ReactNode;
}

/** Back arrow, name, badges and description, then Fork, Delete and Clone. */
export function ArtifactsRepoHeader({
  back = true,
  actions,
  className,
  render,
}: ArtifactsRepoHeaderProps) {
  const { location, props, labels } = useArtifacts();
  if (!location) return null;
  const info = props.repo?.data;
  const name = location.repo;

  return renderPart("div", {
    render,
    className,
    baseClassName: HEADER_CLASSES,
    state: { readOnly: Boolean(info?.read_only) },
    props: {
      "data-artifacts-part": "repo-header",
      children: (
        <>
          {back && (
            <ArtifactsLink
              to={null}
              aria-label={labels.backToRepositories}
              title={labels.backToRepositories}
              className={buttonVariants({
                variant: "ghost",
                size: "sm",
                shape: "square",
              })}
            >
              <ArrowLeftIcon />
            </ArtifactsLink>
          )}
          <div className="min-w-0 flex-[1_1_200px]">
            <h2 className={TITLE_CLASSES}>
              <BookBookmarkIcon className="size-4 shrink-0" />
              <span className="truncate">{name}</span>
              {info?.read_only && (
                <Badge variant="outline">
                  <LockSimpleIcon className="mr-1 inline size-3" />
                  {labels.readOnly}
                </Badge>
              )}
            </h2>
            {info && (info.description || info.source) && (
              <p className="m-0 truncate text-xs text-kumo-subtle">
                {info.description}
                {info.description && info.source && " · "}
                {info.source && labels.fromSource(info.source)}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {actions ?? (
              <>
                {props.onForkRepo && <ArtifactsForkButton />}
                {props.onDeleteRepo && <ArtifactsDeleteButton />}
                <ArtifactsCloneButton />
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

/** Fork, in a popover that asks for the new name. Calls `onForkRepo`, then opens the fork. */
export function ArtifactsForkButton({
  variant,
  size = "sm",
  className,
  label,
}: ArtifactsActionButtonProps) {
  const { location, props, labels, navigate } = useArtifacts();
  const source = location?.repo ?? "";
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(`${source}-fork`);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  if (!props.onForkRepo || !location) return null;
  const onForkRepo = props.onForkRepo;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || pending) return;
    setPending(true);
    setError(undefined);
    try {
      const fork = await onForkRepo(name.trim());
      setOpen(false);
      props.repos?.refetch?.();
      navigate({ repo: fork.name });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setPending(false);
    }
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => !pending && setOpen(next)}
    >
      <Popover.Trigger
        render={
          <Button
            size={size}
            variant={variant}
            className={className}
            icon={<GitForkIcon />}
          />
        }
      >
        {label ?? labels.fork}
      </Popover.Trigger>
      <Popover.Content side="bottom" align="end" className="w-80 p-4">
        <form className="grid gap-3" onSubmit={submit}>
          <Popover.Title className="text-sm font-semibold">
            {labels.forkTitle(source)}
          </Popover.Title>
          <Input
            label={labels.forkName}
            size="sm"
            required
            spellCheck={false}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          {error && (
            <Banner
              variant="error"
              title={labels.forkFailed}
              description={error}
            />
          )}
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={pending}
              disabled={!name.trim()}
            >
              {labels.forkRepository}
            </Button>
          </div>
        </form>
      </Popover.Content>
    </Popover.Root>
  );
}
ArtifactsForkButton.displayName = "Artifacts.ForkButton";

/** Delete, in a popover that asks to confirm. Calls `onDeleteRepo`, then goes back to the list. */
export function ArtifactsDeleteButton({
  variant = "secondary-destructive",
  size = "sm",
  className,
  label,
}: ArtifactsActionButtonProps) {
  const { location, props, labels, navigate } = useArtifacts();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  if (!props.onDeleteRepo || !location) return null;
  const { onDeleteRepo } = props;
  const name = location.repo;

  const remove = async () => {
    setPending(true);
    setError(undefined);
    try {
      await onDeleteRepo(name);
      setOpen(false);
      props.repos?.refetch?.();
      navigate(null);
    } catch (cause) {
      setError(errorText(cause));
      setPending(false);
    }
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => !pending && setOpen(next)}
    >
      <Popover.Trigger
        render={
          label ? (
            <Button
              size={size}
              variant={variant}
              className={className}
              icon={<TrashIcon />}
            />
          ) : (
            <Button
              size={size}
              shape="square"
              variant={variant}
              className={className}
              icon={<TrashIcon />}
              aria-label={labels.deleteLabel(name)}
            />
          )
        }
      >
        {label}
      </Popover.Trigger>
      <Popover.Content
        side="bottom"
        align="end"
        className="grid w-80 gap-3 p-4"
      >
        <div>
          <Popover.Title className="text-sm font-semibold">
            {labels.deleteTitle(name)}
          </Popover.Title>
          <Popover.Description className="text-xs text-kumo-subtle">
            {labels.deleteDescription}
          </Popover.Description>
        </div>
        {error && (
          <Banner
            variant="error"
            title={labels.deleteFailed}
            description={error}
          />
        )}
        <div className="flex justify-end gap-2">
          <Popover.Close render={<Button size="sm" disabled={pending} />}>
            {labels.keepRepository}
          </Popover.Close>
          <Button
            size="sm"
            variant="destructive"
            loading={pending}
            onClick={remove}
          >
            {labels.deleteRepository}
          </Button>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}
ArtifactsDeleteButton.displayName = "Artifacts.DeleteButton";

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
  const { props, labels } = useArtifacts();
  const { onCreateToken, allowWriteTokens, getCloneCommands, namespace } =
    props;
  const [tab, setTab] = useState<CloneTab>("git");
  const [scope, setScope] = useState<ArtifactsTokenScope>("read");
  const [token, setToken] = useState<ArtifactsNewToken>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const remote = repo.remote;

  if (!remote) {
    return (
      <Banner
        variant="error"
        title={labels.noRemote}
        description={labels.noRemoteDescription}
      />
    );
  }

  const input = { repo, remote, namespace, token };
  const commands = {
    ...defaultCloneCommands(input),
    ...getCloneCommands?.(input),
  };

  const generate = async () => {
    if (!onCreateToken) return;
    setPending(true);
    setError(undefined);
    try {
      setToken(await onCreateToken(scope));
    } catch (cause) {
      setError(errorText(cause));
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
          {onCreateToken && !token ? (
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
              <Button
                variant="primary"
                size="sm"
                loading={pending}
                onClick={generate}
              >
                {labels.getCloneCommand}
              </Button>
            </div>
          ) : (
            <div className="grid gap-1">
              <span className="text-xs font-medium text-kumo-default">
                {token
                  ? labels.cloneWithToken(token.scope)
                  : labels.cloneHeading}
              </span>
              <CopyBlock text={commands.git} label={labels.copyCommand} />
              <span className="text-xs text-kumo-subtle">
                {token
                  ? labels.tokenShownOnce(
                      new Date(token.expires_at).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      }),
                    )
                  : labels.tokenFromEnv}
              </span>
            </div>
          )}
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
            icon={<TerminalWindowIcon />}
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
        {repo?.data ? (
          <ClonePanel repo={repo.data} />
        ) : repo?.error ? (
          <Banner variant="error" description={repo.error.message} />
        ) : (
          <Loader />
        )}
      </Popover.Content>
    </Popover.Root>
  );
}
ArtifactsCloneButton.displayName = "Artifacts.CloneButton";

// =============================================================================
// RepoTabs: Files, Commits, Tokens
// =============================================================================

/** Files, Commits and (when the root has `tokens`) Tokens, as Kumo underline tabs. */
export function ArtifactsRepoTabs({ className }: { className?: string }) {
  const { location, navigate, hrefFor, props, labels } = useArtifacts();
  const LinkComponent = useLinkComponent();
  if (!location) return null;

  const items: {
    value: ArtifactsTab;
    label: string;
    icon: typeof FolderIcon;
  }[] = [
    { value: "files", label: labels.files, icon: FolderIcon },
    { value: "commits", label: labels.commits, icon: GitCommitIcon },
  ];
  if (props.hasTokens) {
    items.push({ value: "tokens", label: labels.tokens, icon: LockSimpleIcon });
  }

  const target = (tab: ArtifactsTab) => ({
    repo: location.repo,
    ref: location.ref,
    tab,
  });

  return (
    <Tabs
      variant="underline"
      aria-label={labels.repositoryTabs}
      className={className}
      listClassName="px-3"
      value={location.tab}
      onValueChange={(tab) => {
        if (tab !== location.tab) navigate(target(tab as ArtifactsTab));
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
                  if (modified) return;
                  event.preventDefault();
                  tabProps.onClick?.(event);
                }}
              />
            ),
          }),
        };
      })}
    />
  );
}
ArtifactsRepoTabs.displayName = "Artifacts.RepoTabs";

// =============================================================================
// PathBar: breadcrumbs, Find a file, the ref picker
// =============================================================================

const CRUMB_LINK =
  "flex shrink-0 items-center gap-1 whitespace-nowrap text-kumo-subtle no-underline hover:text-kumo-default";

/** The path as Kumo breadcrumbs, from the repository root. */
export function ArtifactsBreadcrumbs() {
  const { location, labels } = useArtifacts();
  if (!location) return null;
  const crumbs = (location.file ?? location.path).split("/").filter(Boolean);
  const root = { repo: location.repo, ref: location.ref };

  return (
    <Breadcrumbs size="sm" aria-label={labels.path} className="min-w-0 flex-1">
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
 * Branch and tag picker, as a Kumo `Select`. Shows the default branch when
 * `location.ref` is empty, and a commit hash short when browsing a commit.
 */
export function ArtifactsRefPicker({ className }: { className?: string }) {
  const { location, props, labels, navigate } = useArtifacts();
  if (!location) return null;
  const refs = props.refs?.data;
  const defaultBranch =
    refs?.defaultBranch ?? props.repo?.data?.default_branch ?? "main";
  const current = location.ref || defaultBranch;
  const branches = refs?.branches.length
    ? refs.branches
    : [{ name: defaultBranch, hash: "" }];
  const tags = refs?.tags ?? [];
  const known = [...branches, ...tags].some((ref) => ref.name === current);

  return (
    <Select
      aria-label={labels.branchOrTag}
      size="sm"
      className={className ?? "w-44"}
      value={current}
      loading={props.refs?.isLoading && !refs}
      onValueChange={(next) => {
        if (typeof next !== "string" || next === current) return;
        navigate({
          repo: location.repo,
          tab: location.tab,
          ref: next === defaultBranch ? "" : next,
        });
      }}
      renderValue={(value) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <GitBranchIcon className="size-3.5 shrink-0 text-kumo-subtle" />
          <span className="truncate font-mono text-xs">{refLabel(value)}</span>
        </span>
      )}
    >
      <Select.Group>
        <Select.GroupLabel>{labels.branches}</Select.GroupLabel>
        {branches.map((branch) => (
          <Select.Option key={`b:${branch.name}`} value={branch.name}>
            <span className="font-mono text-xs">{branch.name}</span>
          </Select.Option>
        ))}
      </Select.Group>
      {tags.length > 0 && (
        <Select.Group>
          <Select.GroupLabel>{labels.tags}</Select.GroupLabel>
          {tags.map((tag) => (
            <Select.Option key={`t:${tag.name}`} value={tag.name}>
              <span className="font-mono text-xs">{tag.name}</span>
            </Select.Option>
          ))}
        </Select.Group>
      )}
      {!known && (
        <Select.Group>
          <Select.GroupLabel>{labels.commitRef}</Select.GroupLabel>
          <Select.Option value={current}>
            <span className="font-mono text-xs">{refLabel(current)}</span>
          </Select.Option>
        </Select.Group>
      )}
    </Select>
  );
}
ArtifactsRefPicker.displayName = "Artifacts.RefPicker";

/** Under the tabs: breadcrumbs and Find a file on the files tab, and the ref picker. */
export function ArtifactsPathBar({ className }: { className?: string }) {
  const { location, labels, finderOpen, setFinderOpen } = useArtifacts();
  if (!location || location.tab === "tokens") return null;
  const files = location.tab === "files";

  return (
    <div
      className={`${BAR_CLASSES} ${className ?? ""}`}
      data-artifacts-part="path-bar"
    >
      {files ? <ArtifactsBreadcrumbs /> : <span className="flex-1" />}
      {files && (
        <Button
          size="sm"
          shape="square"
          variant={finderOpen ? "secondary" : "ghost"}
          icon={<MagnifyingGlassIcon />}
          aria-label={labels.findFile}
          title={labels.findFile}
          aria-pressed={finderOpen}
          onClick={() => setFinderOpen(!finderOpen)}
        />
      )}
      <ArtifactsRefPicker />
    </div>
  );
}
ArtifactsPathBar.displayName = "Artifacts.PathBar";
