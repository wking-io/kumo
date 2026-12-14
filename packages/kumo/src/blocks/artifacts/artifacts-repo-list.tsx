import {
  BookBookmarkIcon,
  CaretRightIcon,
  MagnifyingGlassIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Badge } from "../../components/badge";
import { Banner } from "../../components/banner";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import { LayerCard } from "../../components/layer-card";
import { Select } from "../../components/select";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import {
  ArtifactsLink,
  useArrivalFocus,
  useArtifactsView,
} from "./artifacts-context";
import { useRepositories, useRepositorySearch } from "./artifacts-data";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsSearchMorph,
  ArtifactsSkeleton,
  ArtifactsSkeletonRows,
  ArtifactsSkeletonShape,
  ArtifactsSkeletonText,
  ArtifactsListFooter,
  HEADER_CLASSES,
  INTERACTIVE_ROW_CLASSES,
  LIST_CLASSES,
  onRowKeyDown,
  ROW_CLASSES,
  SKELETON_WIDTHS,
  staleListError,
  STATIC_BADGE_CLASSES,
  statusOf,
  TITLE_CLASSES,
} from "./artifacts-shared";
import type { ArtifactsRepo } from "./artifacts-types";
import {
  DESCRIPTION_MAX_LENGTH,
  httpsRemote,
  NAME_MAX_LENGTH,
  NAME_PATTERN,
  toMillis,
} from "./artifacts-utils";

// =============================================================================
// RepoList
// =============================================================================

/**
 * The repository list uses `searchRepos` for paginated search when supplied.
 * Otherwise the filter matches names, descriptions and visible namespaces locally.
 */
export function ArtifactsRepoList() {
  const { props, labels, namespaces, generation } = useArtifactsView();
  const several = namespaces.length > 1;
  const canCreate = Boolean(props.onCreateRepo || props.onImportRepo);
  const importOnly = !props.onCreateRepo && Boolean(props.onImportRepo);
  const [filter, setFilter] = useState("");
  const [filtering, setFiltering] = useState(false);
  const filterOpen = filtering || filter !== "";
  const query = filter.trim();
  const remoteQuery = props.searchRepos ? query : "";
  const list = useRepositories(
    props.repos,
    namespaces,
    generation,
    !!remoteQuery,
  );
  const search = useRepositorySearch(
    props.searchRepos,
    namespaces,
    remoteQuery,
    generation,
  );
  const repos = remoteQuery ? search : list;
  const items = repos?.data?.items;
  const hasMore = repos?.data?.hasMore ?? false;
  const localFilter = query !== "" && !props.searchRepos;
  const visible = useMemo(() => {
    if (!items || !localFilter) return items ?? [];
    const term = query.toLowerCase();
    return items.filter(
      (repo) =>
        repo.name.toLowerCase().includes(term) ||
        repo.description?.toLowerCase().includes(term) ||
        (several && repo.namespace?.toLowerCase().includes(term)),
    );
  }, [items, localFilter, query, several]);

  // An unfiltered count or cursor says nothing about the remaining matches.
  const total = localFilter
    ? visible.length
    : (repos?.data?.totalCount ?? (hasMore ? 0 : visible.length));
  const canPage =
    hasMore &&
    !localFilter &&
    visible.length > 0 &&
    (repos?.data?.totalCount === undefined ||
      visible.length < repos.data.totalCount);

  const status = statusOf(repos, () => visible.length === 0);
  const focus = useArrivalFocus(status !== "loading" || !props.repos);

  const body = !props.repos ? (
    <ArtifactsEmpty
      title={labels.notAvailable}
      description={labels.notAvailableHint}
    />
  ) : repos?.error && !items?.length ? (
    <ArtifactsErrorBanner
      title={labels.loadRepositoriesFailed}
      error={repos.error}
      onRetry={repos.retry}
      retrying={repos.isFetching}
    />
  ) : !items ? (
    <ArtifactsSkeleton>
      <ArtifactsSkeletonRows count={6} row={RepoRowSkeleton} />
    </ArtifactsSkeleton>
  ) : items.length === 0 && !query ? (
    <ArtifactsEmpty
      icon={<BookBookmarkIcon size={32} />}
      title={labels.noRepositories}
      description={
        props.onCreateRepo && props.onImportRepo
          ? labels.noRepositoriesCanCreate
          : !canCreate
            ? labels.noRepositoriesHint
            : undefined
      }
    />
  ) : visible.length === 0 ? (
    <ArtifactsEmpty
      icon={<MagnifyingGlassIcon size={32} />}
      title={
        localFilter && hasMore
          ? labels.noLoadedRepositoryMatches(query)
          : labels.noRepositoryMatches(query)
      }
    />
  ) : (
    <ul className={LIST_CLASSES} data-artifacts-rows="">
      {visible.map((repo) => (
        <li key={`${repo.namespace ?? ""}/${repo.name}`}>
          <RepoRow repo={repo} showNamespace={several} />
        </li>
      ))}
    </ul>
  );

  return (
    <LayerCard
      {...focus}
      data-artifacts-part="repo-list"
      data-status={status}
      className="text-pretty outline-none"
    >
      <div
        className={cn(
          HEADER_CLASSES,
          "flex-nowrap @max-[360px]/artifacts:gap-1.5",
        )}
      >
        <h2
          className={cn(
            TITLE_CLASSES,
            filterOpen && "@max-[640px]/artifacts:hidden",
          )}
        >
          <span className="truncate">{labels.repositories}</span>
          {total > 0 && <Badge variant="secondary">{total}</Badge>}
        </h2>
        <span
          className={cn(
            "flex-1",
            filterOpen && "@max-[640px]/artifacts:hidden",
          )}
        />
        {/* Shown (disabled) while loading, so it doesn't pop in. */}
        {(filterOpen || !items || items.length > 0) && (
          <ArtifactsSearchMorph
            openClassName="min-w-0 flex-1 @min-[640px]/artifacts:w-64 @min-[640px]/artifacts:flex-none"
            disabled={!items && !filterOpen}
            open={filterOpen}
            onOpenChange={setFiltering}
            value={filter}
            onValueChange={setFilter}
            label={labels.filterRepositories}
            placeholder={
              hasMore && !props.searchRepos
                ? labels.filterLoadedRepositories
                : several
                  ? labels.filterByNameOrNamespace
                  : labels.filterRepositories
            }
            cancelLabel={labels.cancelSearch}
          />
        )}
        {canCreate && (
          <ArtifactsLink
            to={
              importOnly
                ? { view: "create", mode: "import" }
                : { view: "create" }
            }
            button={{
              size: "sm",
              variant: "primary",
              icon: <PlusIcon aria-hidden />,
            }}
          >
            {importOnly ? labels.importRepository : labels.newRepository}
          </ArtifactsLink>
        )}
      </div>
      {staleListError(repos, labels.loadRepositoriesFailed)}
      {body}
      {canPage && (
        <ArtifactsListFooter
          list={repos}
          title={labels.loadMoreRepositoriesFailed}
        />
      )}
    </LayerCard>
  );
}

/** RepoRow's loading look: the same row, with bars for the name, description and pushed time. */
function RepoRowSkeleton(index: number) {
  const width = SKELETON_WIDTHS[index % SKELETON_WIDTHS.length]!;
  const delay = index * 0.08;
  return (
    <div className={ROW_CLASSES}>
      <span className="grid min-w-0 flex-1 gap-0.5 @min-[640px]/artifacts:mr-10">
        <ArtifactsSkeletonText width={width / 2} delay={delay} />
        <ArtifactsSkeletonText size="xs" width={width} delay={delay} />
      </span>
      <ArtifactsSkeletonText
        size="xs"
        width={100}
        delay={delay}
        className="w-20 shrink-0 @max-[640px]/artifacts:hidden"
      />
      <ArtifactsSkeletonShape className="size-3.5 rounded-sm" delay={delay} />
    </div>
  );
}

/** A repository's namespace as a grey Badge, after its name in a row. */
function ArtifactsNamespaceBadge({ namespace }: { namespace: string }) {
  const { labels } = useArtifactsView();
  return (
    <Badge
      variant="secondary"
      className={`${STATIC_BADGE_CLASSES} min-w-0 shrink-[0.2]`}
    >
      <span className="sr-only">{labels.namespace} </span>
      <span className="min-w-0 truncate">{namespace}</span>
    </Badge>
  );
}

function RepoRow({
  repo,
  showNamespace,
}: {
  repo: ArtifactsRepo;
  showNamespace: boolean;
}) {
  const { labels } = useArtifactsView();
  return (
    <ArtifactsLink
      to={{ namespace: repo.namespace, repo: repo.name }}
      data-artifacts-row=""
      onKeyDown={onRowKeyDown}
      className={`${ROW_CLASSES} ${INTERACTIVE_ROW_CLASSES}`}
    >
      {/* Extra room before "Pushed …", so a long name or description never runs into it. */}
      <span className="mr-4 grid min-w-0 flex-1 gap-0.5 @min-[640px]/artifacts:mr-10">
        {/* One line tall, so a row with a badge is as tall as one without.
          Name and description stop at a readable width, however wide the row. */}
        <span className="flex h-lh max-w-xl min-w-0 items-center gap-2">
          {/* Both truncate when crowded; the badge gives way five times slower. */}
          <span className="min-w-0 truncate font-medium">{repo.name}</span>
          {showNamespace && repo.namespace && (
            <ArtifactsNamespaceBadge namespace={repo.namespace} />
          )}
        </span>
        {repo.description && (
          <span className="max-w-xl truncate text-xs text-kumo-subtle">
            {repo.description}
          </span>
        )}
      </span>
      <span
        className="shrink-0 text-xs whitespace-nowrap text-kumo-subtle @max-[640px]/artifacts:hidden"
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

export type ArtifactsCreateRepoProps = { className?: string };

/**
 * A form that creates an empty repository or imports one from an HTTPS git
 * remote. Each action is available when its callback is supplied.
 */
export function ArtifactsCreateRepo({ className }: ArtifactsCreateRepoProps) {
  const {
    props,
    labels,
    navigate,
    setCreating,
    creating,
    createLocation,
    namespaces,
  } = useArtifactsView();
  const { onCreateRepo, onImportRepo } = props;
  const submission = useRef<symbol | null>(null);
  const namespace = createLocation?.namespace ?? namespaces[0] ?? "";
  const mode =
    onImportRepo && (createLocation?.mode === "import" || !onCreateRepo)
      ? "import"
      : "empty";
  const submitRepo = mode === "import" ? onImportRepo : onCreateRepo;
  const change = (nextMode: "empty" | "import", nextNamespace: string) =>
    navigate(
      {
        view: "create",
        mode: nextMode,
        ...(namespaces.length > 1 && { namespace: nextNamespace }),
      },
      { focus: false },
    );
  const focus = useArrivalFocus(creating);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [branch, setBranch] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  // A controlled Back or namespace change can replace the route during submit.
  // Keep the draft, but a result from the old route no longer owns this form.
  useEffect(() => {
    setPending(false);
    setError(undefined);
    return () => {
      submission.current = null;
    };
  }, [namespace, mode]);

  const trimmedName = name.trim();
  const nameError =
    trimmedName && !NAME_PATTERN.test(trimmedName)
      ? labels.nameRule
      : undefined;
  const trimmedUrl = url.trim();
  const remote = httpsRemote(trimmedUrl);
  const urlError = trimmedUrl && !remote ? labels.sourceUrlRule : undefined;
  const canSubmit =
    Boolean(submitRepo) &&
    !pending &&
    NAME_PATTERN.test(trimmedName) &&
    (mode === "empty" || remote !== null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSubmit || !submitRepo) return;
    const request = Symbol();
    submission.current = request;
    setPending(true);
    setError(undefined);
    try {
      const created = await submitRepo({
        mode,
        namespace,
        name: trimmedName,
        description: description.trim() || undefined,
        ...(mode === "import"
          ? { url: trimmedUrl, branch: branch.trim() || undefined }
          : {}),
      });
      if (submission.current !== request) return;
      navigate({
        ...(namespaces.length > 1 && { namespace }),
        repo: created.name,
      });
    } catch (cause) {
      if (submission.current !== request) return;
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : labels.somethingWentWrong,
      );
      setPending(false);
    }
  };

  if (!submitRepo) {
    return (
      <ArtifactsEmpty
        title={labels.notAvailable}
        contents={
          <ArtifactsLink to={null}>{labels.backToRepositories}</ArtifactsLink>
        }
      />
    );
  }

  return (
    <LayerCard
      {...focus}
      data-artifacts-part="create-repo"
      className={cn("outline-none", className)}
    >
      <div className={HEADER_CLASSES}>
        <h2 className={TITLE_CLASSES}>{labels.newRepository}</h2>
        <span className="flex-1" />
        {onImportRepo && onCreateRepo && (
          <Tabs
            variant="segmented"
            size="sm"
            aria-label={labels.howToStart}
            value={mode}
            onValueChange={(next) =>
              change(next === "import" ? "import" : "empty", namespace)
            }
            tabs={[
              // Settle the request before switching what it creates.
              {
                value: "empty",
                label: labels.startEmpty,
                disabled: pending,
                className: "text-kumo-default",
              },
              {
                value: "import",
                label: labels.startImport,
                disabled: pending,
                className: "text-kumo-default",
              },
            ]}
          />
        )}
      </div>
      <form className="grid gap-4 p-4 text-pretty" onSubmit={submit} noValidate>
        {namespaces.length > 1 && (
          <Select
            label={labels.namespace}
            className="w-full"
            value={namespace}
            disabled={pending}
            onValueChange={(value) => {
              if (value != null) change(mode, value);
            }}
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
              {...(urlError && { error: urlError })}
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
          {...(nameError && { error: nameError })}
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
    </LayerCard>
  );
}
