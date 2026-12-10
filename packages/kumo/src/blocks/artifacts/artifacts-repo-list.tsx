import { useMemo, useState, type FormEvent } from "react";
import {
  BookBookmarkIcon,
  CaretRightIcon,
  GitForkIcon,
  LockSimpleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { Badge } from "../../components/badge";
import { Banner } from "../../components/banner";
import { Button } from "../../components/button";
import { Checkbox } from "../../components/checkbox";
import { Input } from "../../components/input";
import { InputGroup } from "../../components/input-group";
import { LayerCard } from "../../components/layer-card";
import { Tabs } from "../../components/tabs";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsLink,
  ArtifactsLoading,
  INTERACTIVE_ROW_CLASSES,
  LIST_CLASSES,
  onRowKeyDown,
  renderPart,
  ROW_CLASSES,
  statusOf,
  useArtifacts,
  type ArtifactsStatus,
  type PartProps,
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
  const { props, labels, setCreating } = useArtifacts();
  const { repos, onCreateRepo } = props;
  const [filter, setFilter] = useState("");
  const items = repos?.data?.items;
  const hasMore = repos?.data?.hasMore ?? false;
  const total = repos?.data?.totalCount ?? items?.length ?? 0;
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

  const body =
    repos?.error && !items?.length ? (
      <ArtifactsErrorBanner
        title={labels.loadRepositoriesFailed}
        error={repos.error}
        onRetry={repos.refetch}
      />
    ) : !items ? (
      <ArtifactsLoading />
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
      "data-artifacts-part": "repo-list",
      "data-status": status,
      children: (
        <>
          <div className={HEADER_CLASSES}>
            <h2 className={TITLE_CLASSES}>
              <span className="truncate">
                {title ?? props.title ?? labels.repositories}
              </span>
              {total > 0 && <Badge variant="secondary">{total}</Badge>}
            </h2>
            <span className="flex-1" />
            {(items?.length ?? 0) > 0 && (
              <InputGroup size="sm" className="w-full sm:w-64">
                <InputGroup.Addon align="start">
                  <MagnifyingGlassIcon className="size-3.5 text-kumo-subtle" />
                </InputGroup.Addon>
                <InputGroup.Input
                  type="search"
                  aria-label={labels.filterRepositories}
                  placeholder={
                    hasMore
                      ? labels.filterLoadedRepositories
                      : labels.filterRepositories
                  }
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                />
              </InputGroup>
            )}
            {onCreateRepo && (
              <Button
                variant="primary"
                size="sm"
                icon={<PlusIcon />}
                onClick={() => setCreating(true)}
              >
                {labels.newRepository}
              </Button>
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

function RepoRow({ repo }: { repo: ArtifactsRepo }) {
  const { labels } = useArtifacts();
  return (
    <ArtifactsLink
      to={{ repo: repo.name }}
      data-artifacts-row=""
      onKeyDown={onRowKeyDown}
      className={`${ROW_CLASSES} ${INTERACTIVE_ROW_CLASSES}`}
    >
      <BookBookmarkIcon className="size-4 shrink-0 text-kumo-subtle" />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{repo.name}</span>
          {repo.read_only && (
            <Badge variant="outline">
              <LockSimpleIcon className="mr-1 inline size-3" />
              {labels.readOnly}
            </Badge>
          )}
          {repo.source && (
            <Badge variant="outline">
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
      <span className="shrink-0 text-xs whitespace-nowrap text-kumo-subtle">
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

const NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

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
  const { props, labels, navigate, setCreating } = useArtifacts();
  const { onCreateRepo, allowImport = true } = props;
  const [mode, setMode] = useState<"empty" | "import">("empty");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [branch, setBranch] = useState("");
  const [readOnly, setReadOnly] = useState(false);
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
        name: trimmedName,
        description: description.trim() || undefined,
        readOnly,
        ...(mode === "import"
          ? { url: url.trim(), branch: branch.trim() || undefined }
          : {}),
      });
      props.repos?.refetch?.();
      navigate({ repo: created.name });
    } catch (cause) {
      setError(
        cause instanceof Error && cause.message
          ? cause.message
          : "Something went wrong.",
      );
      setPending(false);
    }
  };

  return renderPart(LayerCard, {
    render,
    className,
    state: { mode, pending },
    props: {
      "data-artifacts-part": "create-repo",
      children: (
        <>
          <div className={HEADER_CLASSES}>
            <h2 className={TITLE_CLASSES}>
              <BookBookmarkIcon className="size-4 shrink-0" />
              <span>{labels.newRepository}</span>
            </h2>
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
                  { value: "empty", label: labels.startEmpty },
                  { value: "import", label: labels.startImport },
                ]}
              />
            )}
          </div>
          <form className="grid gap-4 p-4" onSubmit={submit} noValidate>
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
              required
              autoComplete="off"
              spellCheck={false}
              placeholder="my-repo"
              value={name}
              error={nameError}
              onChange={(event) => setName(event.target.value)}
            />
            <Input
              label={labels.description}
              required={false}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
            <Checkbox
              label={labels.readOnly}
              checked={readOnly}
              onCheckedChange={(checked) => setReadOnly(checked)}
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
              <Button type="button" onClick={() => setCreating(false)}>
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
