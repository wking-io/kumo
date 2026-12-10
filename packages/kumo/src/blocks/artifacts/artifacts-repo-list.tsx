import {
  useMemo,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import {
  BookBookmarkIcon,
  CaretRightIcon,
  CaretUpDownIcon,
  GitForkIcon,
  MagnifyingGlassIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { Badge } from "../../components/badge";
import { Banner } from "../../components/banner";
import {
  Button,
  LinkButton,
  type ButtonProps,
  type LinkButtonProps,
} from "../../components/button";
import { DropdownMenu } from "../../components/dropdown";
import { Input } from "../../components/input";
import { Select } from "../../components/select";
import { LayerCard } from "../../components/layer-card";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsLink,
  ArtifactsSearchMorph,
  ArtifactsSkeleton,
  ArtifactsSkeletonRows,
  ArtifactsSkeletonShape,
  ArtifactsSkeletonText,
  SKELETON_WIDTHS,
  INTERACTIVE_ROW_CLASSES,
  LIST_CLASSES,
  onRowKeyDown,
  renderPart,
  resourceState,
  ROW_CLASSES,
  statusOf,
  useArrivalFocus,
  useArtifacts,
  useNeed,
  type ArtifactsStatus,
  type PartProps,
  STATIC_BADGE_CLASSES,
} from "./artifacts-context";
import type { ArtifactsRepo } from "./artifacts-types";
import { toMillis } from "./artifacts-utils";

/** Card header, after the reference's `.cfa-header`. */
export const HEADER_CLASSES =
  "flex flex-wrap items-center gap-3 border-b border-kumo-hairline px-4 py-3";
export const TITLE_CLASSES =
  "m-0 flex min-w-0 items-center gap-2 text-base font-semibold text-kumo-default";
/** Centered footer button, after `.cfa-footer`. */
export const FOOTER_CLASSES =
  "flex justify-center border-t border-kumo-hairline p-2.5";

// =============================================================================
// RepoList
// =============================================================================

export interface ArtifactsRepoListState {
  status: ArtifactsStatus;
  /** The filter box has text. */
  filtered: boolean;
}

export interface ArtifactsRepoListProps extends PartProps<ArtifactsRepoListState> {
  /** Shown in the header. Default: the root's `title`, else `"Repositories"`. */
  title?: string;
}

/** The repositories, with a filter box, "New repository" and Load more. Reads `repos`. */
export function ArtifactsRepoList({
  title,
  className,
  render,
}: ArtifactsRepoListProps) {
  const { props, labels, namespaces, namespace } = useArtifacts();
  const { repos, onCreateRepo } = props;
  const switching = namespaces.length > 1;
  const [filter, setFilter] = useState("");
  const [filtering, setFiltering] = useState(false);
  useNeed("repos");
  const items = repos?.data?.items;
  const hasMore = repos?.data?.hasMore ?? false;
  // Without a total, a count of the first page would understate it.
  const total =
    repos?.data?.totalCount ?? (hasMore ? undefined : items?.length) ?? 0;
  const query = filter.trim().toLowerCase();

  const visible = useMemo(() => {
    if (!items || !query) return items ?? [];
    return items.filter(
      (repo) =>
        repo.name.toLowerCase().includes(query) ||
        repo.description?.toLowerCase().includes(query),
    );
  }, [items, query]);

  const status = statusOf(repos, (data) => data.items.length === 0);
  const state = { status, filtered: query !== "" };
  const focus = useArrivalFocus(status !== "loading" || !props.has.repos);

  const body = !props.has.repos ? (
    resourceState(undefined, { title: "", configured: false })
  ) : repos?.error && !items?.length ? (
    <ArtifactsErrorBanner
      title={labels.loadRepositoriesFailed}
      error={repos.error}
      onRetry={repos.refetch}
    />
  ) : !items ? (
    <ArtifactsSkeleton>
      <ArtifactsSkeletonRows count={6} row={RepoRowSkeleton} />
    </ArtifactsSkeleton>
  ) : items.length === 0 ? (
    <ArtifactsEmpty
      icon={<BookBookmarkIcon size={32} />}
      title={labels.noRepositories}
      description={
        onCreateRepo
          ? labels.noRepositoriesCanCreate
          : labels.noRepositoriesHint
      }
    />
  ) : visible.length === 0 ? (
    <ArtifactsEmpty
      icon={<MagnifyingGlassIcon size={32} />}
      title={labels.noRepositoryMatches(filter.trim())}
    />
  ) : (
    <ul className={LIST_CLASSES} data-artifacts-rows="">
      {visible.map((repo) => (
        <li key={`${repo.namespace ?? ""}/${repo.name}`}>
          <RepoRow repo={repo} />
        </li>
      ))}
    </ul>
  );

  return renderPart(LayerCard, {
    render,
    className,
    state,
    props: {
      ...focus,
      className: "outline-none",
      "data-artifacts-part": "repo-list",
      "data-status": status,
      children: (
        <>
          <div className={HEADER_CLASSES}>
            <h2 className={TITLE_CLASSES}>
              {switching ? (
                // With several namespaces the title says which, and switches.
                <ArtifactsNamespaceSwitcher
                  render={
                    <Button
                      variant="ghost"
                      size="sm"
                      // Pulled left so the text lines up with the rows.
                      className="-ml-2 min-w-0 shrink text-base font-semibold"
                      title={labels.switchNamespace}
                    />
                  }
                >
                  <span className="truncate">
                    {namespace ?? labels.allNamespaces}
                  </span>
                  <CaretUpDownIcon className="size-3.5 shrink-0 text-kumo-subtle" />
                </ArtifactsNamespaceSwitcher>
              ) : (
                <span className="truncate">
                  {title ?? props.title ?? labels.repositories}
                </span>
              )}
              {total > 0 && <Badge variant="secondary">{total}</Badge>}
            </h2>
            <span className="flex-1" />
            {/* Shown (disabled) while loading, so it doesn't pop in. */}
            {(!items || items.length > 0) && (
              <ArtifactsSearchMorph
                openClassName="w-44 sm:w-64"
                disabled={!items}
                open={filtering || filter !== ""}
                onOpenChange={setFiltering}
                value={filter}
                onValueChange={setFilter}
                label={labels.filterRepositories}
                placeholder={
                  hasMore
                    ? labels.filterLoadedRepositories
                    : labels.filterRepositories
                }
                cancelLabel={labels.cancelSearch}
              />
            )}
            {onCreateRepo && (
              <ArtifactsLink
                to={{ view: "create" }}
                // A Kumo primary Button, or a LinkButton when the root has `getHref`.
                render={({ className: _link, ...link }) =>
                  link.href === undefined ? (
                    <Button
                      {...(link as ButtonProps)}
                      variant="primary"
                      size="sm"
                      icon={PlusIcon}
                    />
                  ) : (
                    <LinkButton
                      {...(link as LinkButtonProps)}
                      variant="primary"
                      size="sm"
                      icon={PlusIcon}
                    />
                  )
                }
              >
                {labels.newRepository}
              </ArtifactsLink>
            )}
          </div>
          {repos?.error && (items?.length ?? 0) > 0 && (
            <ArtifactsErrorBanner
              title={labels.loadMoreRepositoriesFailed}
              error={repos.error}
              onRetry={repos.loadMore ?? repos.refetch}
            />
          )}
          {body}
          {hasMore && repos?.loadMore && (
            <div className={FOOTER_CLASSES}>
              <Button
                size="sm"
                loading={repos.isFetching}
                onClick={repos.loadMore}
              >
                {labels.loadMore}
              </Button>
            </div>
          )}
        </>
      ),
    },
  });
}
ArtifactsRepoList.displayName = "Artifacts.RepoList";

/** RepoRow's loading look: the same row, with bars for the name, description and pushed time. */
function RepoRowSkeleton(index: number) {
  const width = SKELETON_WIDTHS[index % SKELETON_WIDTHS.length];
  const delay = index * 0.08;
  return (
    <div className={ROW_CLASSES}>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <ArtifactsSkeletonText width={width / 2} delay={delay} />
        <ArtifactsSkeletonText size="xs" width={width} delay={delay} />
      </span>
      <ArtifactsSkeletonText
        size="xs"
        width={100}
        delay={delay}
        className="w-20 shrink-0"
      />
      <ArtifactsSkeletonShape className="size-3.5 rounded-sm" delay={delay} />
    </div>
  );
}

/**
 * A menu of the root's namespaces and "All namespaces", opened by `render`.
 * Picking one opens its repository list.
 */
export function ArtifactsNamespaceSwitcher({
  render,
  children,
}: {
  render: ReactElement;
  children: ReactNode;
}) {
  const { namespaces, namespace, location, labels, navigate } = useArtifacts();
  // In a repository, its namespace is picked; "All" is only on the list.
  const all = !location && namespace === null;
  return (
    <DropdownMenu>
      <DropdownMenu.Trigger render={render}>{children}</DropdownMenu.Trigger>
      <DropdownMenu.Content align="start">
        <DropdownMenu.Item
          selected={all}
          onClick={() => {
            if (!all) navigate(null);
          }}
        >
          {labels.allNamespaces}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        {namespaces.map((name) => (
          <DropdownMenu.Item
            key={name}
            selected={!all && name === namespace}
            onClick={() => navigate({ view: "list", namespace: name })}
          >
            <span className="max-w-80 truncate">{name}</span>
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu>
  );
}

function RepoRow({ repo }: { repo: ArtifactsRepo }) {
  const { labels, namespaces, namespace } = useArtifacts();
  // Across namespaces, each row says which one it is in.
  const across = namespaces.length > 1 && namespace === null;
  return (
    <ArtifactsLink
      to={{ namespace: repo.namespace, repo: repo.name }}
      data-artifacts-row=""
      onKeyDown={onRowKeyDown}
      className={`${ROW_CLASSES} ${INTERACTIVE_ROW_CLASSES}`}
    >
      <span className="grid min-w-0 flex-1 gap-0.5">
        {/* One line tall, so a row with badges is as tall as one without. */}
        <span className="flex h-lh min-w-0 items-center gap-2">
          {/* The name wins the room; a long source badge truncates instead. */}
          <span className="max-w-full shrink-0 truncate font-medium">
            {across && repo.namespace && (
              <span className="font-normal text-kumo-subtle">
                {repo.namespace} /{" "}
              </span>
            )}
            {repo.name}
          </span>
          {repo.source && (
            <Badge
              variant="outline"
              className={cn(STATIC_BADGE_CLASSES, "min-w-0 shrink")}
            >
              <span title={labels.fromSource(repo.source)} className="truncate">
                <GitForkIcon className="mr-1 inline size-3" />
                {repo.source}
              </span>
            </Badge>
          )}
        </span>
        {repo.description && (
          <span className="truncate text-xs text-kumo-subtle">
            {repo.description}
          </span>
        )}
      </span>
      <span
        className="shrink-0 text-xs whitespace-nowrap text-kumo-subtle"
        suppressHydrationWarning
      >
        {repo.last_push_at
          ? labels.pushed(labels.timeAgo(toMillis(repo.last_push_at)))
          : labels.noPushes}
      </span>
      <CaretRightIcon className="size-3.5 shrink-0 text-kumo-subtle" />
    </ArtifactsLink>
  );
}

// =============================================================================
// CreateRepo
// =============================================================================

/** Repository names: a letter or digit, then letters, digits, `.`, `_` or `-`. */
export const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
/** The API's limits (`maxLength` in `POST /repos` and `/fork`). */
export const NAME_MAX_LENGTH = 256;
export const DESCRIPTION_MAX_LENGTH = 1024;

export interface ArtifactsCreateRepoState {
  mode: "empty" | "import";
  pending: boolean;
}

export type ArtifactsCreateRepoProps = PartProps<ArtifactsCreateRepoState>;

/**
 * A form that creates an empty repository or imports one from an HTTPS git
 * remote. Submits to `onCreateRepo`, then opens the new repository.
 */
export function ArtifactsCreateRepo({
  className,
  render,
}: ArtifactsCreateRepoProps) {
  const { props, labels, navigate, setCreating, creating, namespaces } =
    useArtifacts();
  const { onCreateRepo, allowImport = true } = props;
  const start =
    props.location?.view === "create" ? props.location.mode : undefined;
  const [namespace, setNamespace] = useState(
    (props.location?.view === "create" && props.location.namespace) ||
      (namespaces[0] ?? ""),
  );
  const [mode, setMode] = useState<"empty" | "import">(
    start === "import" && allowImport ? "import" : "empty",
  );
  const focus = useArrivalFocus(creating);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [branch, setBranch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const trimmedName = name.trim();
  const nameError =
    trimmedName && !NAME_PATTERN.test(trimmedName)
      ? labels.nameRule
      : undefined;
  const urlError =
    url.trim() && !/^https:\/\/.+/.test(url.trim())
      ? labels.sourceUrlRule
      : undefined;
  const canSubmit =
    Boolean(onCreateRepo) &&
    !pending &&
    NAME_PATTERN.test(trimmedName) &&
    (mode === "empty" || (/^https:\/\/.+/.test(url.trim()) && !urlError));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !onCreateRepo) return;
    setPending(true);
    setError(undefined);
    try {
      const created = await onCreateRepo({
        mode,
        namespace,
        name: trimmedName,
        description: description.trim() || undefined,
        ...(mode === "import"
          ? { url: url.trim(), branch: branch.trim() || undefined }
          : {}),
      });
      props.repos?.refetch?.();
      navigate({
        ...(namespaces.length > 1 && { namespace }),
        repo: created.name,
      });
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : labels.somethingWentWrong,
      );
      setPending(false);
    }
  };

  return renderPart(LayerCard, {
    render,
    className,
    state: { mode, pending },
    props: {
      ...focus,
      className: "outline-none",
      "data-artifacts-part": "create-repo",
      children: (
        <>
          <div className={HEADER_CLASSES}>
            <h2 className={TITLE_CLASSES}>{labels.newRepository}</h2>
            <span className="flex-1" />
            {allowImport && (
              <Tabs
                variant="segmented"
                size="sm"
                aria-label={labels.howToStart}
                value={mode}
                onValueChange={(next) =>
                  setMode(next === "import" ? "import" : "empty")
                }
                tabs={[
                  // Settle the request before switching what it creates.
                  {
                    value: "empty",
                    label: labels.startEmpty,
                    disabled: pending,
                  },
                  {
                    value: "import",
                    label: labels.startImport,
                    disabled: pending,
                  },
                ]}
              />
            )}
          </div>
          <form className="grid gap-4 p-4" onSubmit={submit} noValidate>
            {namespaces.length > 1 && (
              <Select
                label={labels.namespace}
                className="w-full"
                value={namespace}
                disabled={pending}
                onValueChange={(value) => setNamespace(String(value))}
                items={namespaces.map((ns) => ({ label: ns, value: ns }))}
              />
            )}
            {mode === "import" && (
              <>
                <Input
                  label={labels.sourceUrl}
                  type="url"
                  required
                  placeholder="https://github.com/owner/repo"
                  value={url}
                  error={urlError}
                  onChange={(event) => setUrl(event.target.value)}
                />
                <Input
                  label={labels.branch}
                  required={false}
                  placeholder={labels.branchPlaceholder}
                  value={branch}
                  onChange={(event) => setBranch(event.target.value)}
                />
              </>
            )}
            <Input
              label={labels.name}
              data-artifacts-focus=""
              required
              autoComplete="off"
              spellCheck={false}
              placeholder="my-repo"
              maxLength={NAME_MAX_LENGTH}
              value={name}
              error={nameError}
              onChange={(event) => setName(event.target.value)}
            />
            <Input
              label={labels.description}
              required={false}
              maxLength={DESCRIPTION_MAX_LENGTH}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            {error && (
              <Banner
                variant="error"
                title={
                  mode === "import" ? labels.importFailed : labels.createFailed
                }
                description={error}
              />
            )}
            <div className="flex justify-end gap-2">
              {/* The request can't be undone once sent, so Cancel waits for it. */}
              <Button
                type="button"
                disabled={pending}
                onClick={() => setCreating(false)}
              >
                {labels.cancel}
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={pending}
                disabled={!canSubmit}
              >
                {mode === "import"
                  ? labels.importRepository
                  : labels.createRepository}
              </Button>
            </div>
          </form>
        </>
      ),
    },
  });
}
ArtifactsCreateRepo.displayName = "Artifacts.CreateRepo";
