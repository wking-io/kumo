import { useEffect, useState, type ReactNode } from "react";
import { CodeIcon, GitCommitIcon, RobotIcon } from "@phosphor-icons/react";
import { Badge } from "../../components/badge";
import { Button, buttonVariants } from "../../components/button";
import { Link } from "../../components/link";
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
  staleListError,
  statusOf,
  useArrivalFocus,
  useArtifacts,
  useAuthor,
  useNeed,
  type ArtifactsShownAuthor,
  type ArtifactsStatus,
  type PartProps,
  STATIC_BADGE_CLASSES,
} from "./artifacts-context";
import { pagedListFailure } from "./artifacts-data";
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

/** Two letters fit from 24px; smaller avatars show one, and the colour tells people apart. */
function initialsOf(name: string, size: number) {
  const words = name.trim().split(/\s+/);
  const first = words[0]?.[0] ?? "";
  const last =
    words.length > 1 && size >= 24 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

/**
 * Badge's colour pairs, without red (it reads as an error). The same email
 * always gets the same one, so people are easy to tell apart in a list.
 */
const INITIALS_COLORS = [
  "bg-kumo-badge-blue text-white",
  "bg-kumo-badge-green text-white",
  "bg-kumo-badge-purple text-white",
  "bg-kumo-badge-teal text-white",
  "bg-kumo-badge-orange text-black",
];

function colorFor(email: string) {
  let hash = 0;
  for (const char of email.trim().toLowerCase()) {
    hash = (hash * 31 + char.charCodeAt(0)) | 0;
  }
  return INITIALS_COLORS[Math.abs(hash) % INITIALS_COLORS.length];
}

/** Photos this page has shown, so a remounted avatar shows its photo at once. */
const shownPhotos = new Set<string>();

/**
 * Whether `src` has loaded. Like Base UI's Avatar, the photo loads off
 * screen and replaces the fallback only once it has, so a slow or broken
 * URL never shows an empty circle.
 */
function usePhotoLoaded(src: string | undefined) {
  const [loaded, setLoaded] = useState<string | null>(null);
  useEffect(() => {
    if (!src || shownPhotos.has(src)) return undefined;
    let live = true;
    const image = new Image();
    image.referrerPolicy = "no-referrer";
    image.addEventListener("load", () => {
      shownPhotos.add(src);
      if (live) setLoaded(src);
    });
    image.src = src;
    return () => {
      live = false;
    };
  }, [src]);
  return Boolean(src && (loaded === src || shownPhotos.has(src)));
}

function AvatarView({
  person,
  author,
  size,
  label,
  className,
}: {
  person: ArtifactsPerson;
  author: ArtifactsShownAuthor;
  size: number;
  /** The accessible name; without it the avatar is hidden from assistive tech. */
  label?: string;
  className?: string;
}) {
  const photo = usePhotoLoaded(author.avatarUrl);
  return (
    <span
      {...(label
        ? { role: "img", "aria-label": label }
        : { "aria-hidden": true })}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold ring-1 ring-kumo-line",
        author.agent
          ? "bg-kumo-recessed text-kumo-default"
          : colorFor(person.email),
        className,
      )}
      // Never under 10px, so the initials stay readable.
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.45)),
      }}
    >
      {author.agent ? (
        <RobotIcon weight="fill" className="size-[65%]" />
      ) : (
        initialsOf(author.name, size)
      )}
      {photo && (
        <img
          src={author.avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover transition-opacity duration-150 motion-reduce:transition-none starting:opacity-0"
        />
      )}
    </span>
  );
}

/**
 * A round avatar: the photo once it loads, else a robot for agents, else
 * initials in a colour picked from the email. Reads `getAuthor` and
 * `loadAuthors`. Named for screen readers; `AuthorLabel` shows the name.
 */
export function ArtifactsAvatar({
  person,
  size = 18,
  decorative = false,
  className,
}: {
  person: ArtifactsPerson;
  /** Pixels. Default 18. */
  size?: number;
  /** Hide from assistive tech when an enclosing link already names the control. */
  decorative?: boolean;
  className?: string;
}) {
  const author = useAuthor(person);
  return (
    <AvatarView
      person={person}
      author={author}
      size={size}
      label={decorative ? undefined : author.name}
      className={className}
    />
  );
}
ArtifactsAvatar.displayName = "Artifacts.Avatar";

/**
 * Avatar, then the name (a link when the author has `href`), then an
 * a small "agent" label for agents.
 */
export function ArtifactsAuthorLabel({
  person,
  size = 18,
  className,
  nameClassName,
}: {
  person: ArtifactsPerson;
  size?: number;
  className?: string;
  /** On the name and agent label, to hide them where only the avatar fits. */
  nameClassName?: string;
}) {
  const { labels } = useArtifacts();
  const author = useAuthor(person);
  const nameClasses = "truncate font-medium text-kumo-default";
  return (
    <span
      className={cn(
        // One line tall: the avatar and agent label centre on the line
        // instead of making agent rows taller than the rest.
        "inline-flex h-lh min-w-0 items-center gap-1.5 align-middle",
        className,
      )}
    >
      {/* The name is next to it, so screen readers skip the avatar. */}
      <AvatarView person={person} author={author} size={size} />
      {author.href ? (
        <Link
          href={author.href}
          variant="current"
          title={person.email}
          // Above the head-commit row's stretched link.
          className={cn(nameClasses, "relative z-[1]", nameClassName)}
        >
          {author.name}
        </Link>
      ) : (
        <span className={cn(nameClasses, nameClassName)} title={person.email}>
          {author.name}
        </span>
      )}
      {author.agent && (
        // A quiet label, not a Badge: Kumo's one Badge size outweighed the
        // name. Phones keep the robot; the word stays for screen readers.
        <span
          data-artifacts-agent=""
          title={labels.agent}
          className={cn(
            "inline-flex flex-none items-center gap-0.5 text-xs text-kumo-subtle",
            nameClassName,
          )}
        >
          <RobotIcon aria-hidden className="size-3 flex-none" />
          <span className="max-sm:sr-only">{labels.agent}</span>
        </span>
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
      onRetry={pagedListFailure(commits)?.retry}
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
        {staleListError(commits, {
          initial: labels.loadCommitsFailed,
          more: labels.loadMoreCommitsFailed,
        })}
        <ul className={LIST_CLASSES} data-artifacts-rows="">
          {items?.map((commit) => (
            <li key={commit.hash}>
              <CommitRow commit={commit} />
            </li>
          ))}
        </ul>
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
