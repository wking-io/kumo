import { useState, type ReactNode } from "react";
import { CodeIcon, GitCommitIcon, RobotIcon } from "@phosphor-icons/react";
import { Badge } from "../../components/badge";
import { Button, buttonVariants } from "../../components/button";
import { cn } from "../../utils/cn";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsLink,
  ArtifactsSkeletonRows,
  ArtifactsSkeletonShape,
  ArtifactsSkeletonText,
  LIST_CLASSES,
  SKELETON_WIDTHS,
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
import { FOOTER_CLASSES } from "./artifacts-repo-list";
import type {
  ArtifactsChangedFile,
  ArtifactsCommit,
  ArtifactsCommitDetail,
  ArtifactsPerson,
  ArtifactsResource,
} from "./artifacts-types";
import { messageBody, shortHash, subject, toMillis } from "./artifacts-utils";

// =============================================================================
// Author: avatar, name, agent badge
// =============================================================================

function initialsOf(name: string) {
  const words = name.trim().split(/\s+/);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

/** A round avatar: the photo from `getAuthor`, a robot for agents, else initials. */
export function ArtifactsAvatar({
  person,
  size = 18,
  className,
}: {
  person: ArtifactsPerson;
  /** Pixels. Default 18. */
  size?: number;
  className?: string;
}) {
  const { props } = useArtifacts();
  const author = props.getAuthor?.(person);
  const [broken, setBroken] = useState(false);
  const base = cn(
    "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-kumo-line",
    className,
  );
  const style = { width: size, height: size };
  if (author?.agent) {
    return (
      <span
        aria-hidden
        className={cn(base, "bg-kumo-recessed text-kumo-default")}
        style={style}
      >
        <RobotIcon weight="fill" className="size-[65%]" />
      </span>
    );
  }
  if (author?.avatarUrl && !broken) {
    return (
      <img
        src={author.avatarUrl}
        alt=""
        className={cn(base, "object-cover")}
        style={style}
        onError={() => setBroken(true)}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(base, "bg-kumo-tint font-semibold text-kumo-default")}
      // Never under 10px, so the initials stay readable.
      style={{ ...style, fontSize: Math.max(10, Math.round(size * 0.45)) }}
    >
      {initialsOf(author?.name ?? person.name)}
    </span>
  );
}
ArtifactsAvatar.displayName = "Artifacts.Avatar";

/** Avatar, then the name, then an "agent" badge for agents. */
export function ArtifactsAuthorLabel({
  person,
  size,
  className,
  nameClassName,
}: {
  person: ArtifactsPerson;
  size?: number;
  className?: string;
  /** On the name and agent badge, to hide them where only the avatar fits. */
  nameClassName?: string;
}) {
  const { props, labels } = useArtifacts();
  const author = props.getAuthor?.(person);
  return (
    <span
      className={cn(
        // One line tall: the avatar and agent badge centre on the line
        // instead of making agent rows taller than the rest.
        "inline-flex h-lh min-w-0 items-center gap-1.5 align-middle",
        className,
      )}
    >
      <ArtifactsAvatar person={person} size={size} />
      <span
        className={cn("truncate font-medium text-kumo-default", nameClassName)}
        title={person.email}
      >
        {author?.name ?? person.name}
      </span>
      {author?.agent && (
        <Badge
          variant="outline"
          className={cn(STATIC_BADGE_CLASSES, nameClassName)}
        >
          {labels.agent}
        </Badge>
      )}
    </span>
  );
}
ArtifactsAuthorLabel.displayName = "Artifacts.AuthorLabel";

// =============================================================================
// Commits: the history
// =============================================================================

export interface ArtifactsCommitsState {
  status: ArtifactsStatus;
}

export type ArtifactsCommitsProps = PartProps<ArtifactsCommitsState>;

/** History at the current ref, newest first, with Load more. Reads `commits`. */
export function ArtifactsCommits({ className, render }: ArtifactsCommitsProps) {
  const { location, props, labels } = useArtifacts();
  const commits = props.commits;
  useNeed("commits");
  const status = statusOf(commits, (data) => data.items.length === 0);
  const focus = useArrivalFocus(status !== "loading" || !props.has.commits);
  if (!location) return null;
  const items = commits?.data?.items;

  const body: ReactNode = !props.has.commits ? (
    resourceState(undefined, { title: "", configured: false })
  ) : commits?.error && !items?.length ? (
    <ArtifactsErrorBanner
      title={labels.loadCommitsFailed}
      error={commits.error}
      onRetry={commits.refetch}
    />
  ) : (
    (resourceState(commits, {
      title: labels.loadCommitsFailed,
      skeleton: <ArtifactsSkeletonRows count={8} row={CommitRowSkeleton} />,
    }) ??
    (items?.length === 0 ? (
      <ArtifactsEmpty
        icon={<GitCommitIcon size={32} />}
        title={labels.noCommits}
        description={labels.noCommitsHint}
      />
    ) : (
      <>
        <ul className={LIST_CLASSES} data-artifacts-rows="">
          {items?.map((commit) => (
            <li key={commit.hash}>
              <CommitRow commit={commit} />
            </li>
          ))}
        </ul>
        {commits?.error && (
          <ArtifactsErrorBanner
            title={labels.loadMoreCommitsFailed}
            error={commits.error}
            onRetry={commits.loadMore ?? commits.refetch}
          />
        )}
        {commits?.data?.hasMore && commits.loadMore && (
          <div className={FOOTER_CLASSES}>
            <Button
              size="sm"
              loading={commits.isFetching}
              onClick={commits.loadMore}
            >
              {labels.loadMore}
            </Button>
          </div>
        )}
      </>
    )))
  );

  return renderPart("div", {
    render,
    className,
    state: { status },
    props: {
      ...focus,
      className: "outline-none",
      "data-artifacts-part": "commits",
      "data-status": status,
      children: body,
    },
  });
}
ArtifactsCommits.displayName = "Artifacts.Commits";

/** CommitRow's loading look: subject, author and time, hash, Browse files. */
function CommitRowSkeleton(index: number) {
  const width = SKELETON_WIDTHS[index % SKELETON_WIDTHS.length];
  const delay = index * 0.08;
  return (
    <div className={ROW_CLASSES}>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <ArtifactsSkeletonText width={width} delay={delay} />
        <span className="flex min-w-0 items-center gap-1 text-xs">
          <ArtifactsSkeletonShape
            className="size-4 rounded-full"
            delay={delay}
          />
          <ArtifactsSkeletonText
            size="xs"
            width={100}
            delay={delay}
            className="w-40 max-w-full"
          />
        </span>
      </span>
      <ArtifactsSkeletonText
        size="xs"
        width={100}
        delay={delay}
        className="w-14 shrink-0 max-sm:hidden"
      />
      <ArtifactsSkeletonShape
        className="size-6.5 rounded-md max-sm:hidden"
        delay={delay}
      />
    </div>
  );
}

function CommitRow({ commit }: { commit: ArtifactsCommit }) {
  const { location, labels } = useArtifacts();
  if (!location) return null;
  const short = shortHash(commit.hash);
  return (
    <div className={ROW_CLASSES}>
      <span className="grid min-w-0 flex-1 gap-0.5">
        <ArtifactsLink
          to={{
            repo: location.repo,
            ref: location.ref,
            tab: "commits",
            commit: commit.hash,
          }}
          data-artifacts-row=""
          onKeyDown={onRowKeyDown}
          // Phones wrap the message to two lines instead of cutting it short.
          className="max-w-full justify-self-start truncate font-medium text-kumo-default hover:underline focus-visible:underline focus-visible:outline-none max-sm:line-clamp-2 max-sm:whitespace-normal"
        >
          {subject(commit.message, labels.noMessage)}
        </ArtifactsLink>
        <span className="flex min-w-0 items-center gap-1 text-xs text-kumo-subtle">
          <ArtifactsAuthorLabel person={commit.author} size={16} />
          <span className="shrink-0" suppressHydrationWarning>
            {labels.committed(labels.timeAgo(toMillis(commit.committedAt)))}
          </span>
        </span>
      </span>
      {/* Phones give the author the room; the commit view has both. */}
      <span
        className="shrink-0 font-mono text-xs text-kumo-subtle max-sm:hidden"
        title={commit.hash}
      >
        {short}
      </span>
      <ArtifactsLink
        to={{ repo: location.repo, ref: commit.hash }}
        aria-label={labels.browseFilesAt(short)}
        title={labels.browseFilesAt(short)}
        className={cn(
          buttonVariants({
            size: "sm",
            shape: "square",
            variant: "ghost",
          }),
          "max-sm:hidden",
        )}
      >
        <CodeIcon aria-hidden />
      </ArtifactsLink>
    </div>
  );
}

/** CommitView's loading look: subject, author line, then the files section. */
function CommitViewSkeleton() {
  return (
    <>
      <div className="grid gap-1.5 border-b border-kumo-hairline px-4 pt-1.5 pb-3.5">
        <ArtifactsSkeletonText
          size="base"
          width={100}
          className="w-80 max-w-full"
        />
        <span className="flex h-lh items-center gap-1 text-xs">
          <ArtifactsSkeletonShape className="size-[18px] rounded-full" />
          <ArtifactsSkeletonText
            size="xs"
            width={100}
            className="w-56 max-w-full"
          />
        </span>
      </div>
      <div className="flex min-h-10 items-center border-b border-kumo-hairline bg-kumo-elevated px-4 text-xs">
        <ArtifactsSkeletonText size="xs" width={100} className="w-24" />
      </div>
      <ArtifactsSkeletonRows
        count={3}
        row={(index) => (
          <div className={ROW_CLASSES}>
            <ArtifactsSkeletonShape
              className="h-5 w-16 rounded-full"
              delay={index * 0.08}
            />
            <ArtifactsSkeletonText
              width={SKELETON_WIDTHS[index] / 2}
              delay={index * 0.08}
              className="flex-1"
            />
          </div>
        )}
      />
    </>
  );
}

// =============================================================================
// CommitView: one commit
// =============================================================================

const STATUS_BADGE = {
  added: "success",
  modified: "warning",
  deleted: "error",
  renamed: "info",
} as const;

export interface ArtifactsCommitViewState {
  status: ArtifactsStatus;
  /** The commit lists the files it touched. */
  hasFiles: boolean;
}

export type ArtifactsCommitViewProps = PartProps<ArtifactsCommitViewState>;

/**
 * One commit: its message, author, date and parent, and, when `commit.files`
 * is given, the files it touched as a list. Diffs are left out on purpose.
 * Reads `commit`.
 */
export function ArtifactsCommitView({
  className,
  render,
}: ArtifactsCommitViewProps) {
  const { location, props, labels } = useArtifacts();
  // Without a `commit` prop, show the commit from the loaded history,
  // without its files.
  const listed = props.commits?.data?.items.find(
    (item) => item.hash === location?.commit,
  );
  const resource: ArtifactsResource<ArtifactsCommitDetail> | undefined = props
    .has.commit
    ? props.commit
    : listed
      ? { data: { commit: listed } }
      : props.commits?.isLoading
        ? { isLoading: true }
        : undefined;
  const status = statusOf(resource);
  const focus = useArrivalFocus(status !== "loading" || !resource);
  if (!location?.commit) return null;
  const detail = resource?.data;
  const hash = detail?.commit.hash ?? location.commit;
  const back = {
    repo: location.repo,
    ref: location.ref,
    tab: "commits" as const,
  };

  const header = (
    <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
      <ArtifactsLink
        to={back}
        className="text-sm text-kumo-link hover:underline"
      >
        {labels.allCommits}
      </ArtifactsLink>
      <span className="flex-1" />
      <span className="font-mono text-xs text-kumo-subtle" title={hash}>
        {shortHash(hash)}
      </span>
      <ArtifactsLink
        to={{ repo: location.repo, ref: hash }}
        className={buttonVariants({ size: "sm" })}
      >
        {labels.browseFiles}
      </ArtifactsLink>
    </div>
  );

  let body: ReactNode = resource ? (
    resourceState(resource, {
      title: labels.loadCommitFailed,
      skeleton: <CommitViewSkeleton />,
    })
  ) : (
    <ArtifactsEmpty
      icon={<GitCommitIcon size={32} />}
      title={labels.commitNotLoaded}
      description={labels.commitNotLoadedHint}
    />
  );
  if (!body && detail) {
    const { commit, files, truncated, omittedFiles, parentMissing } = detail;
    const text = messageBody(commit.message);
    const parent = detail.parent?.hash ?? commit.parents?.[0];
    const committed = toMillis(commit.committedAt);
    body = (
      <>
        <div className="grid gap-1.5 border-b border-kumo-hairline px-4 pt-1.5 pb-3.5">
          <h3
            className="m-0 text-base font-semibold break-words text-kumo-default outline-none"
            tabIndex={-1}
            data-artifacts-focus=""
          >
            {subject(commit.message, labels.noMessage)}
          </h3>
          {text && (
            <pre className="m-0 font-sans text-sm break-words whitespace-pre-wrap text-kumo-subtle">
              {text}
            </pre>
          )}
          <span className="flex flex-wrap items-center gap-1 text-xs text-kumo-subtle">
            <ArtifactsAuthorLabel person={commit.author} size={18} />
            <time
              dateTime={new Date(committed).toISOString()}
              title={new Date(committed).toLocaleString()}
              suppressHydrationWarning
            >
              {labels.committed(labels.timeAgo(committed))}
            </time>
            <span aria-hidden>·</span>
            {parentMissing ? (
              <span>{labels.parentMissing}</span>
            ) : parent ? (
              <span>
                {labels.parent}{" "}
                <ArtifactsLink
                  to={{ ...back, commit: parent }}
                  className="font-mono text-kumo-link hover:underline"
                >
                  {shortHash(parent)}
                </ArtifactsLink>
                {(commit.parents?.length ?? 0) > 1 &&
                  ` +${(commit.parents?.length ?? 1) - 1}`}
              </span>
            ) : (
              <span>{labels.firstCommit}</span>
            )}
          </span>
        </div>
        {files && (
          <section
            aria-label={labels.filesChanged(files.length, Boolean(truncated))}
          >
            <div className="flex min-h-10 items-center border-b border-kumo-hairline bg-kumo-elevated px-4 text-xs font-semibold text-kumo-default">
              {labels.filesChanged(files.length, Boolean(truncated))}
            </div>
            {files.length === 0 ? (
              <p className="m-0 px-4 py-6 text-center text-sm text-kumo-subtle">
                {labels.noFilesChanged}
              </p>
            ) : (
              <ul className={LIST_CLASSES} data-artifacts-rows="">
                {files.map((file) => (
                  <li key={file.path}>
                    <ChangedFileRow
                      file={file}
                      hash={commit.hash}
                      parent={parent}
                    />
                  </li>
                ))}
              </ul>
            )}
            {(truncated || Boolean(omittedFiles)) && (
              <p className="m-0 border-t border-kumo-hairline px-4 py-3 text-sm text-kumo-subtle">
                {omittedFiles
                  ? labels.omittedFiles(omittedFiles)
                  : labels.tooManyFiles}
              </p>
            )}
          </section>
        )}
      </>
    );
  }

  return renderPart("div", {
    render,
    className,
    state: { status, hasFiles: Boolean(detail?.files) },
    props: {
      ...focus,
      className: "outline-none",
      "data-artifacts-part": "commit-view",
      "data-status": status,
      children: (
        <>
          {header}
          {body}
        </>
      ),
    },
  });
}
ArtifactsCommitView.displayName = "Artifacts.CommitView";

function ChangedFileRow({
  file,
  hash,
  parent,
}: {
  file: ArtifactsChangedFile;
  hash: string;
  parent: string | undefined;
}) {
  const { location, labels } = useArtifacts();
  if (!location) return null;
  // A deleted file still exists at the parent, so open it there.
  const at = file.status === "deleted" ? parent : hash;
  const name = file.oldPath ? `${file.oldPath} → ${file.path}` : file.path;
  return (
    <div className={ROW_CLASSES}>
      <Badge
        variant={STATUS_BADGE[file.status]}
        className={STATIC_BADGE_CLASSES}
      >
        {labels.fileStatus[file.status]}
      </Badge>
      {at ? (
        <ArtifactsLink
          to={{
            repo: location.repo,
            ref: at,
            file:
              file.status === "deleted"
                ? (file.oldPath ?? file.path)
                : file.path,
          }}
          data-artifacts-row=""
          onKeyDown={onRowKeyDown}
          className="min-w-0 truncate font-mono text-xs text-kumo-default hover:underline focus-visible:underline focus-visible:outline-none"
        >
          {name}
        </ArtifactsLink>
      ) : (
        <span className="min-w-0 truncate font-mono text-xs">{name}</span>
      )}
    </div>
  );
}
