import {
  CheckIcon,
  CopyIcon,
  DownloadSimpleIcon,
  FileIcon,
  FileTextIcon,
  FolderIcon,
  MagnifyingGlassIcon,
  TerminalIcon,
} from "@phosphor-icons/react";
import {
  memo,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Badge } from "../../components/badge";
import { Button } from "../../components/button";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import { CodeView } from "./artifacts-code";
import { ArtifactsAuthorLabel, ArtifactsAvatar } from "./artifacts-commits";
import {
  ArtifactsLink,
  useArrivalFocus,
  useArtifactsView,
  useArtifacts,
} from "./artifacts-context";
import { useLabels } from "./artifacts-labels";
import {
  ArtifactsMarkdown,
  fileByteSize,
  findPreview,
  MAX_PREVIEW_BYTES,
  PreviewSlot,
  TooLargeToPreview,
  usePreviews,
} from "./artifacts-previews";
import { useCurrentRef } from "./artifacts-refs";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsFileLabel,
  ArtifactsSkeleton,
  ArtifactsSkeletonRows,
  ArtifactsSkeletonShape,
  ArtifactsSkeletonText,
  FOOTER_CLASSES,
  INTERACTIVE_ROW_CLASSES,
  LIST_CLASSES,
  onRowKeyDown,
  resourceState,
  ROW_CLASSES,
  SKELETON_WIDTHS,
  staleError,
  STATIC_BADGE_CLASSES,
  statusOf,
  useCopyText,
} from "./artifacts-shared";
import type {
  ArtifactsFile,
  ArtifactsLocation,
  ArtifactsTreeEntry,
} from "./artifacts-types";
import {
  baseName,
  findPaths,
  formatBytes,
  joinPath,
  parentPath,
  refLabel,
  shortHash,
  splitLines,
  subject,
  toMillis,
} from "./artifacts-utils";

/** Folders show this many entries, then "Show all". */
const MAX_ENTRIES = 1000;
/** The default viewer shows this many lines, then "Show all". */
const MAX_LINES = 5000;

/** A relative time; the server and the browser may disagree by a tick. */
function TimeAgo({
  time,
  compact = false,
  className,
}: {
  time: string | number;
  compact?: boolean;
  className?: string;
}) {
  const labels = useLabels();
  const ms = toMillis(time);
  return (
    <time
      dateTime={Number.isNaN(ms) ? undefined : new Date(ms).toISOString()}
      className={className}
      suppressHydrationWarning
    >
      {compact ? labels.shortTimeAgo(ms) : labels.timeAgo(ms)}
    </time>
  );
}

/** A section heading inside the card, after the reference's `.cfa-section-title`. */
const SECTION_TITLE_CLASSES =
  "flex min-h-10 items-center gap-2 border-b border-kumo-hairline bg-kumo-elevated px-4 py-1.5 text-xs font-semibold text-kumo-default";

export { TimeAgo as ArtifactsTimeAgo };

// =============================================================================
// Files: the open folder
// =============================================================================

export interface ArtifactsFilesProps {
  className?: string;
  /** Optional actions shown under the empty repository's text. */
  emptyActions?: ReactNode;
}

/**
 * The open folder: its head commit, its entries, then its README. Reads
 * `tree`, `commits` (for the head commit) and `file`.
 */
export function ArtifactsFiles({
  emptyActions,
  className,
}: ArtifactsFilesProps) {
  const { queries, location, props, labels, repoState } = useArtifactsView();
  const { tree } = queries;
  const [showAll, setShowAll] = useState<string | null>(null);
  const focus = useArrivalFocus(statusOf(tree) !== "loading" || !props.tree);
  if (!location) return null;
  const path = location.path;
  const { isEmptyRepo } = repoState;
  const status = isEmptyRepo
    ? "empty"
    : statusOf(tree, (entries) => entries.length === 0);

  let body: ReactNode;
  if (isEmptyRepo) {
    body = (
      <ArtifactsEmpty
        icon={<TerminalIcon size={32} />}
        title={labels.emptyRepository}
        description={
          props.onCreateToken ? labels.emptyRepositoryHint : undefined
        }
        contents={emptyActions}
      />
    );
  } else {
    const title = path ? labels.openFolderFailed(path) : labels.listFilesFailed;
    const entries = tree?.data ?? [];
    const capped =
      entries.length > MAX_ENTRIES && showAll !== path
        ? entries.slice(0, MAX_ENTRIES)
        : entries;
    body = resourceState(tree, {
      title,
      configured: Boolean(props.tree),
      skeleton: <FilesSkeleton head={Boolean(props.commits)} />,
    }) ?? (
      <>
        {staleError(tree, title)}
        <ArtifactsHeadCommit
          className="@min-[640px]/artifacts:hidden"
          avatarOnly
        />
        {entries.length === 0 ? (
          <ArtifactsEmpty
            icon={<FolderIcon size={32} />}
            title={labels.emptyFolder}
          />
        ) : (
          <ul className={LIST_CLASSES} data-artifacts-rows="">
            {capped.map((entry) => (
              <li key={entry.name}>
                <EntryRow entry={entry} folder={path} />
              </li>
            ))}
          </ul>
        )}
        {capped.length < entries.length && (
          <div className={FOOTER_CLASSES}>
            <Button size="sm" onClick={() => setShowAll(path)}>
              {labels.showAllEntries(entries.length)}
            </Button>
          </div>
        )}
        {Boolean(props.file) && <ReadmeSection />}
      </>
    );
  }

  return (
    <div
      {...focus}
      data-artifacts-part="files"
      data-status={status}
      className={cn("outline-none", className)}
    >
      {body}
    </div>
  );
}

/** The open folder's README: its title bar and rendered contents, or its loading and error states. */
function ReadmeSection() {
  const { queries, location, labels, repoState } = useArtifactsView();
  const previews = usePreviews();
  const readme = queries.file;
  const readmeData = readme?.data;
  const { readme: readmeEntry, readmePath } = repoState;
  const readmeFile = useMemo(
    () =>
      readmeData && readmePath
        ? { ...readmeData, path: readmePath }
        : undefined,
    [readmeData, readmePath],
  );
  const preview = useMemo(
    () => readmeFile && findPreview(previews, readmeFile),
    [previews, readmeFile],
  );
  if (!location || !readmeEntry || !readmePath) return null;
  const titleClasses = cn(SECTION_TITLE_CLASSES, "border-t");
  if (readme?.error && !readmeData) {
    return (
      <ArtifactsErrorBanner
        title={labels.readmeFailed(readmeEntry.name)}
        error={readme.error}
        onRetry={readme.refetch}
        retrying={readme.isFetching}
      />
    );
  }
  if (!readmeFile) {
    return (
      <ArtifactsSkeleton>
        <div className={titleClasses}>
          <FileTextIcon className="size-3.5 shrink-0" />
          <ArtifactsFileLabel name={readmeEntry.name} />
        </div>
        <div className="grid gap-2 px-6 py-5 text-sm">
          <ArtifactsSkeletonText size="base" width={40} />
          {SKELETON_WIDTHS.slice(0, 4).map((width, index) => (
            <ArtifactsSkeletonText
              key={index}
              width={width + 25}
              delay={index * 0.08}
            />
          ))}
        </div>
      </ArtifactsSkeleton>
    );
  }
  return (
    <section aria-label={readmeEntry.name}>
      <div className={titleClasses}>
        <FileTextIcon className="size-3.5 shrink-0" />
        <ArtifactsFileLabel name={readmeEntry.name} />
      </div>
      <PreviewSlot
        preview={preview}
        file={readmeFile}
        fallback={
          <ArtifactsMarkdown
            source={readmeFile.file.contents}
            path={readmeFile.path}
            // Markdown goes through the previews; without one, plain text.
            plain
          />
        }
      />
    </section>
  );
}

/**
 * @internal The current ref's latest commit as one row: author, message, hash and
 * time (below 640px: avatar, message and time). The whole row opens the
 * commit. Reads `commits`.
 */
export function ArtifactsHeadCommit({
  className,
  avatarOnly = false,
}: {
  className?: string;
  /** Phones hide the author name; skip rendering the hidden label when mobile-only. */
  avatarOnly?: boolean;
} = {}) {
  const { queries, location, labels } = useArtifactsView();
  const head = queries.commits?.data?.items[0];
  if (!location) return null;
  if (!head)
    return queries.commits?.isLoading ? (
      <HeadCommitSkeleton className={className} />
    ) : null;
  return (
    // The message link stretches over the row, so the whole row opens
    // the commit while only the message reacts on hover.
    <div className={cn(ROW_CLASSES, "relative text-xs", className)}>
      {/* Phones keep the avatar: the message gets the room. */}
      {avatarOnly ? (
        <ArtifactsAvatar person={head.author} size={18} decorative />
      ) : (
        <ArtifactsAuthorLabel
          person={head.author}
          nameClassName="@max-[640px]/artifacts:hidden"
        />
      )}
      <ArtifactsLink
        to={{
          repo: location.repo,
          ref: location.ref,
          tab: "commits",
          commit: head.hash,
        }}
        className="min-w-0 flex-1 cursor-pointer truncate text-kumo-subtle after:absolute after:inset-0 hover:text-kumo-default hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-kumo-brand focus-visible:after:ring-inset"
      >
        {subject(head.message, labels.noMessage)}
      </ArtifactsLink>
      {/* Narrow screens keep the message over the hash. */}
      {!avatarOnly && (
        <span className="hidden shrink-0 font-mono text-kumo-subtle @min-[640px]/artifacts:inline">
          {shortHash(head.hash)}
        </span>
      )}
      <TimeAgo
        time={head.committedAt}
        className="shrink-0 whitespace-nowrap text-kumo-subtle"
      />
    </div>
  );
}

/**
 * @internal The current ref's latest commit on the desktop path bar: an inline
 * line beside the branch picker at the root (`line`), or a compact chip beside
 * search when breadcrumbs take the middle (`chip`). Reads `commits`.
 */
export function ArtifactsBranchCommit({
  variant,
  className,
}: {
  variant: "line" | "chip";
  className?: string;
}) {
  const { queries, location, labels } = useArtifactsView();
  const currentRef = useCurrentRef();
  const head = queries.commits?.data?.items[0];
  if (!location || !head) return null;

  const target = {
    repo: location.repo,
    ref: location.ref,
    tab: "commits" as const,
    commit: head.hash,
  };
  const commitSubject = subject(head.message, labels.noMessage);

  if (variant === "chip") {
    const tooltip = labels.latestCommitOn(refLabel(currentRef), commitSubject);
    return (
      <ArtifactsLink
        to={target}
        title={tooltip}
        data-artifacts-branch-commit="chip"
        className={cn(
          "inline-flex h-6.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-kumo-hairline bg-kumo-elevated px-2 text-xs text-kumo-default transition-colors hover:bg-kumo-tint focus-visible:ring-2 focus-visible:ring-kumo-brand focus-visible:outline-none",
          className,
        )}
      >
        <ArtifactsAvatar person={head.author} size={16} decorative />
        <span className="font-mono">{shortHash(head.hash)}</span>
        <span aria-hidden className="text-kumo-inactive">
          ·
        </span>
        <TimeAgo
          time={head.committedAt}
          compact
          className="whitespace-nowrap"
        />
      </ArtifactsLink>
    );
  }

  return (
    <div
      data-artifacts-branch-commit="line"
      className={cn(
        "@container flex min-w-0 flex-1 items-center gap-2 overflow-hidden pl-1 text-xs",
        className,
      )}
    >
      <span aria-hidden className="h-4 w-px shrink-0 bg-kumo-hairline" />
      <div className="relative flex max-w-full min-w-0 items-center gap-2 overflow-hidden pl-1">
        <ArtifactsAuthorLabel
          person={head.author}
          className="max-w-44 min-w-0"
        />
        <ArtifactsLink
          to={target}
          title={commitSubject}
          className="min-w-0 cursor-pointer truncate text-kumo-default after:absolute after:inset-0 hover:underline focus-visible:outline-none focus-visible:after:rounded-sm focus-visible:after:ring-2 focus-visible:after:ring-kumo-brand focus-visible:after:ring-inset"
        >
          {commitSubject}
        </ArtifactsLink>
        <span className="hidden shrink-0 font-mono text-kumo-subtle @[22rem]:inline">
          {shortHash(head.hash)}
        </span>
        <span
          aria-hidden
          className="hidden shrink-0 text-kumo-inactive @[22rem]:inline"
        >
          ·
        </span>
        <TimeAgo
          time={head.committedAt}
          className="hidden shrink-0 whitespace-nowrap text-kumo-subtle @[14rem]:inline"
        />
      </div>
    </div>
  );
}

function HeadCommitSkeleton({ className }: { className?: string | undefined }) {
  return (
    <div aria-hidden className={cn(ROW_CLASSES, "text-xs", className)}>
      <ArtifactsSkeletonShape className="size-[18px] shrink-0 rounded-full" />
      <ArtifactsSkeletonText size="xs" width={60} className="flex-1" />
      <ArtifactsSkeletonText size="xs" width={100} className="w-16 shrink-0" />
    </div>
  );
}

/** The folder's loading look: the head-commit row (with commits), then entries. */
function FilesSkeleton({ head }: { head: boolean }) {
  return (
    <>
      {head && <HeadCommitSkeleton className="@min-[640px]/artifacts:hidden" />}
      <ArtifactsSkeletonRows
        count={6}
        row={(index) => (
          <div className={ROW_CLASSES}>
            <ArtifactsSkeletonShape
              className="size-4 rounded-sm"
              delay={index * 0.08}
            />
            <ArtifactsSkeletonText
              width={SKELETON_WIDTHS[index]! / 2.5}
              delay={index * 0.08}
              className="flex-1"
            />
          </div>
        )}
      />
    </>
  );
}

/** The file view's loading look: the size bar with Copy path and Download, then code lines. */
function FileViewSkeleton({ readme = false }: { readme?: boolean }) {
  return (
    <>
      <div
        className={cn(
          SECTION_TITLE_CLASSES,
          readme && "@max-[640px]/artifacts:hidden",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ArtifactsSkeletonText size="xs" width={100} className="w-24" />
        </div>
        <div className="flex shrink-0 items-center gap-1 @max-[640px]/artifacts:hidden">
          <ArtifactsSkeletonShape className="size-6.5 rounded-md" />
          <ArtifactsSkeletonShape className="size-6.5 rounded-md" />
        </div>
      </div>
      <div className="grid py-2.5 font-mono text-xs leading-5">
        {Array.from({ length: 12 }, (_, index) => (
          <div key={index} className="flex h-5 items-center gap-4 px-4">
            <ArtifactsSkeletonShape className="h-2 w-3" delay={index * 0.05} />
            <div className="flex-1">
              {index % 4 !== 3 && (
                <ArtifactsSkeletonShape
                  className="h-2"
                  width={SKELETON_WIDTHS[index % 8]! * 0.8}
                  delay={index * 0.05}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function EntryRow({
  entry,
  folder,
}: {
  entry: ArtifactsTreeEntry;
  folder: string;
}) {
  const { location, labels, props } = useArtifactsView();
  const isFolder = entry.type === "tree";
  const path = joinPath(folder, entry.name);
  const inner = (
    <>
      {isFolder ? (
        <FolderIcon weight="fill" className="size-4 shrink-0 text-kumo-brand" />
      ) : (
        <FileIcon className="size-4 shrink-0 text-kumo-subtle" />
      )}
      {isFolder ? (
        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
      ) : (
        <ArtifactsFileLabel name={entry.name} className="flex-1" />
      )}
      {entry.type === "gitlink" && (
        <Badge variant="outline" className={STATIC_BADGE_CLASSES}>
          {labels.submodule}
        </Badge>
      )}
      {entry.type === "symlink" && (
        <Badge variant="outline" className={STATIC_BADGE_CLASSES}>
          {labels.symlink}
        </Badge>
      )}
    </>
  );
  if (entry.type === "gitlink" || !location || (!isFolder && !props.file)) {
    return (
      <div className={ROW_CLASSES} data-type={entry.type}>
        {inner}
      </div>
    );
  }
  return (
    <ArtifactsLink
      to={
        isFolder
          ? { repo: location.repo, ref: location.ref, path }
          : { repo: location.repo, ref: location.ref, file: path }
      }
      data-artifacts-row=""
      onKeyDown={onRowKeyDown}
      data-type={entry.type}
      className={cn(ROW_CLASSES, INTERACTIVE_ROW_CLASSES)}
    >
      {inner}
    </ArtifactsLink>
  );
}

// =============================================================================
// FileView: one file
// =============================================================================

export interface ArtifactsFileViewProps {
  className?: string;
  /**
   * Show the open folder's README instead of `location.file`, as if it were
   * open: for layouts that put the tree beside a folder. Reads `file`.
   */
  readme?: boolean;
}

/** A file can be downloaded from its raw URL, or as its text. Binary text is empty, so not then. */
export const canDownload = (data: ArtifactsFile) =>
  Boolean(data.url) || !data.isBinary;

/** @internal Saves a file from its raw URL, or its text. */
export function downloadFile(data: ArtifactsFile) {
  const name = baseName(data.path);
  const url =
    data.url ??
    URL.createObjectURL(
      new Blob([data.file.contents], { type: "text/plain;charset=utf-8" }),
    );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  // Cross-origin hosts can ignore download. Keep the repository page intact.
  if (anchor.protocol === "http:" || anchor.protocol === "https:") {
    if (anchor.origin !== window.location.origin) {
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    }
  }
  anchor.click();
  if (!data.url) URL.revokeObjectURL(url);
}

function CopyPathButton({
  path,
  className,
}: {
  path: string;
  className?: string;
}) {
  const labels = useLabels();
  const { copy, copied, fallback } = useCopyText(path);
  const label = copied ? labels.copied : labels.copyPath;
  return (
    <>
      <Button
        size="sm"
        shape="square"
        variant="ghost"
        className={cn(className)}
        icon={copied ? <CheckIcon /> : <CopyIcon />}
        aria-label={label}
        title={label}
        onClick={copy}
      />
      {fallback}
    </>
  );
}

/**
 * The open file: its size, a Preview / Code switch when a preview matches
 * (see `previews`), Copy path and Download, then the contents. Reads `file`.
 */
export function ArtifactsFileView(props: ArtifactsFileViewProps) {
  const { location, repoState } = useArtifactsView();
  const file = props.readme ? repoState.readmePath : location?.file;
  // The provider is scoped to the repository. Preserve README → Code for this
  // revision only, so downloads and size consent cannot cross revisions.
  return (
    <FileViewInner key={JSON.stringify([location?.ref, file])} {...props} />
  );
}

// Splitting and rendering thousands of lines is independent of the toolbar.
const FileCode = memo(function FileCode({
  path,
  contents,
  lines,
  truncated,
}: {
  path: string;
  contents: string;
  lines: string[];
  truncated: boolean;
}) {
  const Code = useContext(CodeView);
  const shown = truncated ? lines.slice(0, MAX_LINES) : lines;
  return (
    <Code
      path={path}
      contents={truncated ? shown.join("\n") : contents}
      lines={shown}
      truncated={truncated}
    />
  );
});

function FileViewInner({
  readme: asReadme = false,
  className,
}: ArtifactsFileViewProps) {
  const { queries, location, props, labels, navigate, repoState } =
    useArtifactsView();
  const [showAll, setShowAll] = useState(false);
  const file = asReadme ? repoState.readmePath : location?.file;
  const resource = queries.file;
  const loaded = resource?.data;
  const data = useMemo(
    () =>
      loaded && file && file !== loaded.path
        ? { ...loaded, path: file }
        : loaded,
    [file, loaded],
  );
  const lines = useMemo(
    () => (data && !data.isBinary ? splitLines(data.file.contents) : []),
    [data],
  );
  const size = useMemo(() => (data ? fileByteSize(data) : 0), [data]);
  const previews = usePreviews();
  const preview = useMemo(
    () => (data ? findPreview(previews, data) : undefined),
    [previews, data],
  );
  const status = statusOf(resource);
  const configured = Boolean(props.file);
  const focus = useArrivalFocus(status !== "loading" || !configured);

  // A path that turns out to be a folder (a Markdown link without a
  // trailing slash) opens the folder instead, replacing the history entry.
  const isFolder =
    !asReadme &&
    Boolean(file && resource?.error && !data) &&
    (resource?.error?.code === "IS_DIRECTORY" ||
      Boolean(queries.paths?.data?.some((p) => p.startsWith(`${file}/`))));
  useEffect(() => {
    if (isFolder && location && file) {
      navigate(
        { repo: location.repo, ref: location.ref, path: file },
        { replace: true },
      );
    }
  }, [isFolder, location, file, navigate]);

  if (!file) {
    // Until the folder lists, its README is not known yet.
    return asReadme &&
      queries.tree &&
      !queries.tree.data &&
      !queries.tree.error ? (
      <FileViewSkeleton readme />
    ) : null;
  }
  if (!location) return null;
  const path = file;
  const name = baseName(path);
  const kind = !data ? undefined : data.isBinary ? "binary" : "text";
  // A file with a preview opens on it, unless the location asks for the code.
  const view =
    preview && !(kind === "text" && location.plain)
      ? "preview"
      : kind === "text"
        ? "code"
        : undefined;
  const showView = (next: string) => {
    const to: ArtifactsLocation = {
      repo: location.repo,
      ref: location.ref,
      file: path,
      plain: next === "code" || undefined,
    };
    // Keep focus on the switch.
    navigate(to, { focus: false });
  };
  const codeTooBig = size > MAX_PREVIEW_BYTES && !showAll;
  const truncated = lines.length > MAX_LINES && !showAll;

  const body =
    resourceState(resource, {
      title: labels.openFileFailed(name),
      configured,
      skeleton: <FileViewSkeleton readme={asReadme} />,
    }) ??
    (data && (
      <>
        {staleError(resource, labels.openFileFailed(name))}
        <div
          className={cn(
            SECTION_TITLE_CLASSES,
            // On phones the file button names the README, and it shows as Preview only.
            asReadme && "@max-[640px]/artifacts:hidden",
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {asReadme && (
              // Nothing else names it: the path bar shows the folder.
              <span className="flex min-w-0 items-center gap-1.5">
                <FileTextIcon className="size-3.5 shrink-0" />
                <ArtifactsFileLabel name={name} />
              </span>
            )}
            <span className="min-w-0 truncate font-normal whitespace-nowrap">
              {kind === "text"
                ? `${labels.lines(data.lineCount ?? lines.length)} · `
                : ""}
              {formatBytes(size)}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {preview && kind === "text" && view && (
              <Tabs
                variant="segmented"
                size="sm"
                className="shrink-0"
                aria-label={labels.view}
                value={view}
                onValueChange={showView}
                tabs={[
                  {
                    value: "preview",
                    label: preview.label ?? labels.preview,
                    className: "text-kumo-default",
                  },
                  {
                    value: "code",
                    label: labels.code,
                    className: "text-kumo-default",
                  },
                ]}
              />
            )}
            {/* Phones have them in the header's action sheet. */}
            <CopyPathButton
              path={path}
              className="shrink-0 @max-[640px]/artifacts:hidden"
            />
            {canDownload(data) && (
              <Button
                size="sm"
                shape="square"
                variant="ghost"
                className="shrink-0 @max-[640px]/artifacts:hidden"
                icon={<DownloadSimpleIcon />}
                aria-label={labels.download}
                title={labels.download}
                onClick={() => downloadFile(data)}
              />
            )}
          </div>
        </div>
        {view === "preview" && preview ? (
          <PreviewSlot
            preview={preview}
            file={data}
            size={size}
            onShowCode={kind === "text" ? () => showView("code") : undefined}
          />
        ) : view === "code" && codeTooBig ? (
          <TooLargeToPreview
            size={size}
            onShowAnyway={() => setShowAll(true)}
          />
        ) : view === undefined ? (
          <ArtifactsEmpty
            icon={<FileIcon size={32} />}
            title={labels.binaryFile}
            description={
              canDownload(data)
                ? labels.binaryFileHint
                : labels.binaryNoDownload
            }
          />
        ) : (
          <>
            <section
              // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region must take focus so keyboard users can scroll it
              tabIndex={0}
              data-artifacts-focus=""
              aria-label={labels.contentsOf(name)}
              className="overflow-auto py-2.5 focus-visible:ring-2 focus-visible:ring-kumo-brand focus-visible:outline-none focus-visible:ring-inset"
            >
              <FileCode
                path={path}
                contents={data.file.contents}
                lines={lines}
                truncated={truncated}
              />
            </section>
            {truncated && (
              <div className={cn(FOOTER_CLASSES, "items-center gap-3 text-xs")}>
                <span>{labels.showingLines(MAX_LINES, lines.length)}</span>
                <Button size="sm" onClick={() => setShowAll(true)}>
                  {labels.showAll}
                </Button>
              </div>
            )}
          </>
        )}
      </>
    ));

  return (
    <div
      {...focus}
      data-artifacts-part="file-view"
      data-status={status}
      data-kind={kind}
      data-preview={preview?.id}
      data-view={view}
      className={cn("outline-none", className)}
    >
      {body}
    </div>
  );
}

// =============================================================================
// Finder: find a file by name
// =============================================================================

export type ArtifactsFinderProps = { className?: string };

/**
 * Find a file by name: a search box over every path at the current ref.
 * Before anything is typed it lists the files opened lately. Enter opens
 * the best match, Arrow Down moves into the results, Escape closes. Reads
 * `paths`.
 */
export function ArtifactsFinder({ className }: ArtifactsFinderProps) {
  const {
    queries,
    location,
    labels,
    setFinderOpen,
    recentFiles,
    finderQuery: query,
  } = useArtifacts();
  const list = useRef<HTMLUListElement>(null);
  const paths = queries.paths;
  const matches = useMemo(
    () => findPaths(paths?.data ?? [], query),
    [paths?.data, query],
  );
  const known = useMemo(() => new Set(paths?.data), [paths?.data]);
  if (!location) return null;
  const status = statusOf(paths, (all) => all.length === 0);
  const count = paths?.data?.length ?? 0;
  const recent = recentFiles
    .filter((path) => path !== location.file && known.has(path))
    .slice(0, 5);
  const row = (path: string) => {
    const folder = parentPath(path);
    return (
      <li key={path}>
        <ArtifactsLink
          to={{ repo: location.repo, ref: location.ref, file: path }}
          data-artifacts-row=""
          onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
            const field = event.currentTarget
              .closest("[data-artifacts-root]")
              ?.querySelector<HTMLElement>("[data-artifacts-finder-input]");
            if (event.key === "Escape") {
              event.preventDefault();
              setFinderOpen(false);
              event.currentTarget
                .closest("[data-artifacts-root]")
                ?.querySelector<HTMLElement>("[data-artifacts-finder-trigger]")
                ?.focus();
            }
            // Up from the first result goes back to the search field.
            if (
              event.key === "ArrowUp" &&
              event.target ===
                list.current?.querySelector("[data-artifacts-row]")
            ) {
              event.preventDefault();
              field?.focus();
              return;
            }
            onRowKeyDown(event);
          }}
          className={cn(ROW_CLASSES, INTERACTIVE_ROW_CLASSES)}
        >
          <FileIcon className="size-4 shrink-0 text-kumo-subtle" />
          <span className="flex min-w-0">
            {folder && (
              <span className="min-w-0 truncate text-kumo-subtle">
                {folder}/
              </span>
            )}
            <ArtifactsFileLabel
              name={baseName(path)}
              className="max-w-full shrink-0"
            />
          </span>
        </ArtifactsLink>
      </li>
    );
  };

  const body =
    resourceState(paths, {
      title: labels.readFileListFailed,
      loadingLabel: labels.readingFileList,
      skeleton: (
        <div className="flex justify-center px-4 py-6 text-sm">
          <ArtifactsSkeletonText width={100} className="w-48" />
        </div>
      ),
    }) ??
    (query.trim() === "" ? (
      <>
        {/* Before anything is typed: the files opened lately, then the count. */}
        {recent.length > 0 && (
          <>
            <p className="m-0 px-4 pt-3 pb-1 text-xs font-medium text-kumo-subtle">
              {labels.recentFiles}
            </p>
            <ul ref={list} className={LIST_CLASSES} data-artifacts-rows="">
              {recent.map(row)}
            </ul>
          </>
        )}
        <p className="m-0 px-4 py-6 text-center text-sm text-kumo-subtle">
          {labels.fileCount(count)}
        </p>
      </>
    ) : matches.length === 0 ? (
      <ArtifactsEmpty
        icon={<MagnifyingGlassIcon size={32} />}
        title={labels.noFileMatches(query.trim())}
      />
    ) : (
      <ul ref={list} className={LIST_CLASSES} data-artifacts-rows="">
        {matches.map(row)}
      </ul>
    ));

  return (
    <div
      data-artifacts-part="finder"
      data-status={status}
      className={className}
    >
      {body}
    </div>
  );
}
