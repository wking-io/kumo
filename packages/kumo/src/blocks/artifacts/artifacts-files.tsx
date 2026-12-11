import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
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
import { Badge } from "../../components/badge";
import { Button } from "../../components/button";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsLink,
  ArtifactsSkeleton,
  ArtifactsSkeletonRows,
  ArtifactsSkeletonShape,
  ArtifactsSkeletonText,
  INTERACTIVE_ROW_CLASSES,
  LIST_CLASSES,
  onRowKeyDown,
  renderPart,
  resourceState,
  ROW_CLASSES,
  SKELETON_WIDTHS,
  staleError,
  statusOf,
  useArrivalFocus,
  useArtifacts,
  useLabels,
  useNeed,
  type ArtifactsStatus,
  type PartProps,
  STATIC_BADGE_CLASSES,
} from "./artifacts-context";
import { ArtifactsAuthorLabel, ArtifactsAvatar } from "./artifacts-commits";
import { ArtifactsFileTreeButton } from "./artifacts-file-tree";
import { useCurrentRef } from "./artifacts-refs";
import {
  ArtifactsMarkdown,
  MAX_PREVIEW_BYTES,
  PreviewSlot,
  TooLargeToPreview,
  fileByteSize,
  findPreview,
  usePreviews,
} from "./artifacts-previews";
import { repoPath } from "./artifacts-data";
import { FOOTER_CLASSES } from "./artifacts-repo-list";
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

export interface ArtifactsFilesState {
  status: ArtifactsStatus;
  path: string;
}

export interface ArtifactsFilesProps extends PartProps<ArtifactsFilesState> {
  /** Optional actions shown under the empty repository's text. */
  emptyActions?: ReactNode;
}

/**
 * The open folder: its head commit, its entries, then its README. Reads
 * `tree`, `commits` (for the head commit) and `readme`.
 */
export function ArtifactsFiles({
  emptyActions,
  className,
  render,
}: ArtifactsFilesProps) {
  const { location, props, labels, repoState } = useArtifacts();
  const { tree } = props;
  const [showAll, setShowAll] = useState<string | null>(null);
  useNeed("tree");
  // The head commit, and whether the repository is empty.
  useNeed("commits");
  const focus = useArrivalFocus(
    statusOf(tree) !== "loading" || !props.has.tree,
  );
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
      configured: props.has.tree,
      skeleton: <FilesSkeleton head={props.has.commits} />,
    }) ?? (
      <>
        {staleError(tree, title)}
        <ArtifactsHeadCommit className="sm:hidden" avatarOnly />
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
        <ReadmeSection />
      </>
    );
  }

  return renderPart("div", {
    render,
    className,
    state: { status, path },
    props: {
      ...focus,
      className: "outline-none",
      "data-artifacts-part": "files",
      "data-status": status,
      children: body,
    },
  });
}
ArtifactsFiles.displayName = "Artifacts.Files";

/** The open folder's README: its title bar and rendered contents, or its loading and error states. */
function ReadmeSection() {
  const { location, props, labels, repoState } = useArtifacts();
  const previews = usePreviews();
  useNeed("readme");
  const { readme } = props;
  const readmeData = readme?.data;
  const { readme: readmeEntry, readmePath } = repoState;
  if (!location || !readmeEntry || !readmePath) return null;
  const titleClasses = cn(SECTION_TITLE_CLASSES, "border-t");
  if (readme?.error && !readmeData) {
    return (
      <ArtifactsErrorBanner
        title={labels.readmeFailed(readmeEntry.name)}
        error={readme.error}
        onRetry={readme.refetch}
      />
    );
  }
  if (!readmeData) {
    return (
      <ArtifactsSkeleton>
        <div className={titleClasses}>
          <FileTextIcon className="size-3.5 shrink-0" />
          <span className="min-w-0 truncate">{readmeEntry.name}</span>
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
  const readmeFile = { ...readmeData, path: readmePath };
  const preview = findPreview(previews, readmeFile);
  return (
    <section aria-label={readmeEntry.name}>
      <div className={titleClasses}>
        <FileTextIcon className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{readmeEntry.name}</span>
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
 * time (below `sm`: avatar, message and time). The whole row opens the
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
  const { location, props, labels } = useArtifacts();
  useNeed("commits");
  const head = props.commits?.data?.items[0];
  if (!location || !head) return null;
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
          nameClassName="max-sm:hidden"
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
        <span className="hidden shrink-0 font-mono text-kumo-subtle sm:inline">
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
  const { location, props, labels } = useArtifacts();
  const currentRef = useCurrentRef();
  useNeed("commits");
  const head = props.commits?.data?.items[0];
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
          "inline-flex h-6.5 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-kumo-hairline bg-kumo-elevated px-2 text-xs text-kumo-subtle transition-colors hover:bg-kumo-tint hover:text-kumo-default focus-visible:ring-2 focus-visible:ring-kumo-brand focus-visible:outline-none",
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

/** The folder's loading look: the head-commit row (with `commits`), then entries. */
function FilesSkeleton({ head }: { head: boolean }) {
  return (
    <>
      {head && (
        <div className={cn(ROW_CLASSES, "text-xs sm:hidden")}>
          {/* One line tall, like the real author label. */}
          <span className="flex h-lh shrink-0 items-center gap-1.5">
            <ArtifactsSkeletonShape className="size-[18px] rounded-full" />
            <ArtifactsSkeletonText size="xs" width={100} className="w-24" />
          </span>
          <ArtifactsSkeletonText size="xs" width={60} className="flex-1" />
          <ArtifactsSkeletonText
            size="xs"
            width={100}
            className="w-16 shrink-0"
          />
        </div>
      )}
      <ArtifactsSkeletonRows
        count={6}
        row={(index) => (
          <div className={ROW_CLASSES}>
            <ArtifactsSkeletonShape
              className="size-4 rounded-sm"
              delay={index * 0.08}
            />
            <ArtifactsSkeletonText
              width={SKELETON_WIDTHS[index] / 2.5}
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
function FileViewSkeleton() {
  return (
    <>
      <div className={SECTION_TITLE_CLASSES}>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <ArtifactsFileTreeButton />
          <ArtifactsSkeletonText size="xs" width={100} className="w-24" />
        </div>
        <div className="flex shrink-0 items-center gap-1 max-sm:hidden">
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
                  width={SKELETON_WIDTHS[index % 8] * 0.8}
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
  const { location, labels, props } = useArtifacts();
  const isFolder = entry.type === "tree";
  const path = joinPath(folder, entry.name);
  const inner = (
    <>
      {isFolder ? (
        <FolderIcon weight="fill" className="size-4 shrink-0 text-kumo-brand" />
      ) : (
        <FileIcon className="size-4 shrink-0 text-kumo-subtle" />
      )}
      <span className="min-w-0 flex-1 truncate">{entry.name}</span>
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
  if (entry.type === "gitlink" || !location || (!isFolder && !props.has.file)) {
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

export interface ArtifactsFileViewState {
  status: ArtifactsStatus;
  /** Whether the file has text to show as code. */
  kind: "text" | "binary" | undefined;
  /** The `id` of the preview that matched the file, if any. */
  preview: string | undefined;
  /** What is on screen: the preview or the code. Neither for a binary file with no preview. */
  view: "preview" | "code" | undefined;
}

export interface ArtifactsFileViewProps extends PartProps<ArtifactsFileViewState> {
  /**
   * Show the open folder's README instead of `location.file`, as if it were
   * open: for layouts that put the tree beside a folder. Reads `readme`.
   */
  readme?: boolean;
}

/** Plain text with line numbers: the default `renderCode`. */
export function ArtifactsPlainCode({
  lines,
  className,
}: {
  lines: string[];
  className?: string;
}) {
  return (
    <table
      className={cn(
        "min-w-full border-collapse font-mono text-xs leading-5",
        className,
      )}
    >
      <tbody>
        {lines.map((line, index) => (
          <tr key={index}>
            <td className="w-px py-0 pr-4 pl-4 text-right align-top text-kumo-subtle select-none">
              {index + 1}
            </td>
            <td
              className="py-0 pr-4 align-top whitespace-pre text-kumo-default"
              // Inline too: Kumo's standalone CSS has no `whitespace-pre`.
              style={{ whiteSpace: "pre" }}
            >
              {line}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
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
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const label = copied ? labels.copied : labels.copyPath;
  return (
    <Button
      size="sm"
      shape="square"
      variant="ghost"
      className={className}
      icon={copied ? <CheckIcon /> : <CopyIcon />}
      aria-label={label}
      title={label}
      onClick={() => {
        void navigator.clipboard.writeText(path).then(
          () => {
            setCopied(true);
            clearTimeout(timer.current);
            timer.current = setTimeout(() => setCopied(false), 1600);
          },
          () => {},
        );
      }}
    />
  );
}

/**
 * The open file: its size, a Preview / Code switch when a preview matches
 * (see `previews`), Copy path and Download, then the contents. Reads `file`.
 */
export function ArtifactsFileView(props: ArtifactsFileViewProps) {
  const { location, repoState } = useArtifacts();
  const file = props.readme ? repoState.readmePath : location?.file;
  // A fresh view per file, so one file's Preview/Code choice does not carry over,
  // while switching a root README from Preview to Code keeps the same instance mounted.
  return <FileViewInner key={file ?? ""} {...props} />;
}
ArtifactsFileView.displayName = "Artifacts.FileView";

function FileViewInner({
  readme: asReadme = false,
  className,
  render,
}: ArtifactsFileViewProps) {
  const { location, props, labels, navigate, repoState } = useArtifacts();
  const [showAll, setShowAll] = useState(false);
  useNeed(asReadme ? "readme" : "file");
  const file = asReadme ? repoState.readmePath : location?.file;
  const rawSource = asReadme ? props.readme : props.file;
  const [cached, setCached] = useState<ArtifactsFile | undefined>(() =>
    rawSource?.data && file && repoPath(rawSource.data.path) === file
      ? rawSource.data
      : undefined,
  );
  if (
    rawSource?.data &&
    file &&
    repoPath(rawSource.data.path) === file &&
    rawSource.data !== cached
  ) {
    setCached(rawSource.data);
  }
  const source =
    !rawSource?.data &&
    !rawSource?.error &&
    cached &&
    file &&
    repoPath(cached.path) === file
      ? { ...rawSource, data: cached }
      : rawSource;
  // A resource that lags behind (`placeholderData`) still holds the last
  // file: treat it as loading until it matches.
  const lagging = Boolean(
    source?.data && file && repoPath(source.data.path) !== file,
  );
  const resource = lagging && source ? { ...source, data: undefined } : source;
  const data = resource?.data;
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
  const focus = useArrivalFocus(status !== "loading" || !props.has.file);

  // A path that turns out to be a folder (a Markdown link without a
  // trailing slash) opens the folder instead, replacing the history entry.
  const isFolder =
    !asReadme &&
    Boolean(file && resource?.error && !data) &&
    (resource?.error?.code === "IS_DIRECTORY" ||
      Boolean(props.paths?.data?.some((p) => p.startsWith(`${file}/`))));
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
    return asReadme && props.tree && !props.tree.data && !props.tree.error ? (
      <FileViewSkeleton />
    ) : null;
  }
  if (!location) return null;
  const path = file;
  const name = baseName(path);
  const kind: ArtifactsFileViewState["kind"] = !data
    ? undefined
    : data.isBinary
      ? "binary"
      : "text";
  // A file with a preview opens on it, unless the location asks for the code.
  const view: ArtifactsFileViewState["view"] =
    preview && !(kind === "text" && location.plain)
      ? "preview"
      : kind === "text"
        ? "code"
        : undefined;
  const state = { status, kind, preview: preview?.id, view };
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
  const shown = truncated ? lines.slice(0, MAX_LINES) : lines;

  const body =
    resourceState(resource, {
      title: labels.openFileFailed(name),
      configured: props.has.file,
      skeleton: <FileViewSkeleton />,
    }) ??
    (data && (
      <>
        {staleError(resource, labels.openFileFailed(name))}
        <div
          className={cn(
            SECTION_TITLE_CLASSES,
            // On phones the file button names the README, and it shows as Preview only.
            asReadme && "max-sm:hidden",
          )}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <ArtifactsFileTreeButton />
            {asReadme && (
              // Nothing else names it: the path bar shows the folder.
              <span className="flex min-w-0 items-center gap-1.5">
                <FileTextIcon className="size-3.5 shrink-0" />
                <span className="truncate">{name}</span>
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
                  { value: "preview", label: preview.label ?? labels.preview },
                  { value: "code", label: labels.code },
                ]}
              />
            )}
            {/* Phones have them in the header's action sheet. */}
            <CopyPathButton path={path} className="shrink-0 max-sm:hidden" />
            {canDownload(data) && (
              <Button
                size="sm"
                shape="square"
                variant="ghost"
                className="shrink-0 max-sm:hidden"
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
            file={{ ...data, path }}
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
              {props.renderCode ? (
                props.renderCode({
                  path,
                  contents: truncated ? shown.join("\n") : data.file.contents,
                  lines: shown,
                  truncated,
                })
              ) : (
                <ArtifactsPlainCode lines={shown} />
              )}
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

  return renderPart("div", {
    render,
    className,
    state,
    props: {
      ...focus,
      className: "outline-none",
      "data-artifacts-part": "file-view",
      "data-status": status,
      "data-kind": kind,
      "data-preview": preview?.id,
      "data-view": view,
      children: body,
    },
  });
}

// =============================================================================
// Finder: find a file by name
// =============================================================================

export type ArtifactsFinderProps = PartProps<{
  status: ArtifactsStatus;
  query: string;
}>;

/**
 * Find a file by name: a search box over every path at the current ref.
 * Before anything is typed it lists the files opened lately. Enter opens
 * the best match, Arrow Down moves into the results, Escape closes. Reads
 * `paths`.
 */
export function ArtifactsFinder({ className, render }: ArtifactsFinderProps) {
  const {
    location,
    props,
    labels,
    setFinderOpen,
    finderQuery: query,
    recentFiles,
  } = useArtifacts();
  const list = useRef<HTMLUListElement>(null);
  useNeed("paths");
  const paths = props.paths;
  const matches = useMemo(
    () => findPaths(paths?.data ?? [], query),
    [paths?.data, query],
  );
  if (!location) return null;
  const status = statusOf(paths, (all) => all.length === 0);
  const count = paths?.data?.length ?? 0;
  const known = new Set(paths?.data);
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
          onKeyDown={onRowKeyDown}
          className={cn(ROW_CLASSES, INTERACTIVE_ROW_CLASSES)}
        >
          <FileIcon className="size-4 shrink-0 text-kumo-subtle" />
          <span className="truncate">
            {folder && <span className="text-kumo-subtle">{folder}/</span>}
            {baseName(path)}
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

  return renderPart("div", {
    render,
    className,
    state: { status, query },
    props: {
      "data-artifacts-part": "finder",
      "data-status": status,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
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
          event.target === list.current?.querySelector("[data-artifacts-row]")
        ) {
          event.preventDefault();
          field?.focus();
        }
      },
      children: body,
    },
  });
}
ArtifactsFinder.displayName = "Artifacts.Finder";
