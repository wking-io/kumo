import {
  Component,
  Suspense,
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
import { Link } from "../../components/link";
import { Table } from "../../components/table";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsLink,
  ArtifactsLoading,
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
  type ArtifactsPreview,
  type ArtifactsStatus,
  type PartProps,
  STATIC_BADGE_CLASSES,
} from "./artifacts-context";
import { ArtifactsAuthorLabel } from "./artifacts-commits";
import { ArtifactsFileTreeButton } from "./artifacts-file-tree";
import { FOOTER_CLASSES } from "./artifacts-repo-list";
import type {
  ArtifactsFile,
  ArtifactsLocation,
  ArtifactsTreeEntry,
} from "./artifacts-types";
import {
  baseName,
  findPaths,
  findPreview,
  findReadme,
  formatBytes,
  joinPath,
  parentPath,
  shortHash,
  splitLines,
  subject,
  toMillis,
} from "./artifacts-utils";

/** Folders show this many entries, then "Show all". */
const MAX_ENTRIES = 1000;
/** The default viewer shows this many lines, then "Show all". */
const MAX_LINES = 5000;
/** Bigger files ask before rendering at all, as the reference did. */
const MAX_PREVIEW_BYTES = 1024 * 1024;

/** A relative time; the server and the browser may disagree by a tick. */
function TimeAgo({
  time,
  className,
}: {
  time: string | number;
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
      {labels.timeAgo(ms)}
    </time>
  );
}

/** A section heading inside the card, after the reference's `.cfa-section-title`. */
const SECTION_TITLE_CLASSES =
  "flex min-h-10 flex-wrap items-center gap-2 border-b border-kumo-hairline bg-kumo-elevated px-4 py-1.5 text-xs font-semibold text-kumo-default";

export { TimeAgo as ArtifactsTimeAgo };

// =============================================================================
// Files: the open folder
// =============================================================================

export interface ArtifactsFilesState {
  status: ArtifactsStatus;
  path: string;
}

export interface ArtifactsFilesProps extends PartProps<ArtifactsFilesState> {
  /**
   * Under the empty repository's text. `RepoContent` puts Clone here below
   * `sm`, where the header keeps Clone in its action sheet.
   */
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
  const { location, props, labels } = useArtifacts();
  const { tree, commits } = props;
  const [showAll, setShowAll] = useState<string | null>(null);
  useNeed("tree");
  const focus = useArrivalFocus(
    statusOf(tree) !== "loading" || !props.has.tree,
  );
  if (!location) return null;
  const path = location.path;
  const isEmptyRepo =
    !location.ref && !path && commits?.data?.items.length === 0;
  const status = isEmptyRepo
    ? "empty"
    : statusOf(tree, (entries) => entries.length === 0);

  let body: ReactNode;
  if (isEmptyRepo) {
    body = (
      <ArtifactsEmpty
        icon={<TerminalIcon size={32} />}
        title={labels.emptyRepository}
        description={labels.emptyRepositoryHint}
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
        <ArtifactsHeadCommit />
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
  const { location, props, labels } = useArtifacts();
  const { tree, readme } = props;
  const readmeEntry = findReadme(tree?.data);
  if (!location || !readmeEntry) return null;
  const titleClasses = cn(SECTION_TITLE_CLASSES, "border-t");
  if (readme?.error && !readme.data) {
    return (
      <ArtifactsErrorBanner
        title={labels.readmeFailed(readmeEntry.name)}
        error={readme.error}
        onRetry={readme.refetch}
      />
    );
  }
  if (!readme?.data) {
    return (
      <ArtifactsSkeleton>
        <div className={titleClasses}>
          <FileTextIcon className="size-3.5" />
          {readmeEntry.name}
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
  const readmeFile = {
    ...readme.data,
    path: joinPath(location.path, readmeEntry.name),
  };
  const preview = findPreview(
    props.previews ?? ARTIFACTS_DEFAULT_PREVIEWS,
    readmeFile,
  );
  return (
    <section aria-label={readmeEntry.name}>
      <div className={titleClasses}>
        <FileTextIcon className="size-3.5" />
        {readmeEntry.name}
      </div>
      {preview ? (
        <PreviewSlot preview={preview} file={readmeFile} />
      ) : (
        <ArtifactsMarkdown
          source={readmeFile.file.contents}
          path={readmeFile.path}
          // Markdown goes through the previews; without one, plain text.
          plain
        />
      )}
    </section>
  );
}

/**
 * @internal The current ref's latest commit as one row: author, message, hash and
 * time (below `sm`: avatar, message and time). The whole row opens the
 * commit. Reads `commits`.
 */
export function ArtifactsHeadCommit() {
  const { location, props, labels } = useArtifacts();
  const head = props.commits?.data?.items[0];
  if (!location || !head) return null;
  return (
    // The message link stretches over the row, so the whole row opens
    // the commit while only the message reacts on hover.
    <div className={cn(ROW_CLASSES, "relative text-xs")}>
      {/* Phones keep the avatar: the message gets the room. */}
      <ArtifactsAuthorLabel
        person={head.author}
        nameClassName="max-sm:hidden"
      />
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
      <span className="hidden shrink-0 font-mono text-kumo-subtle sm:inline">
        {shortHash(head.hash)}
      </span>
      <TimeAgo
        time={head.committedAt}
        className="shrink-0 whitespace-nowrap text-kumo-subtle"
      />
    </div>
  );
}

/** The folder's loading look: the head-commit row (with `commits`), then entries. */
function FilesSkeleton({ head }: { head: boolean }) {
  return (
    <>
      {head && (
        <div className={cn(ROW_CLASSES, "text-xs")}>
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
        <ArtifactsFileTreeButton />
        <ArtifactsSkeletonText size="xs" width={100} className="w-24" />
        <span className="flex-1" />
        <ArtifactsSkeletonShape className="size-6.5 rounded-md max-sm:hidden" />
        <ArtifactsSkeletonShape className="size-6.5 rounded-md max-sm:hidden" />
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

// =============================================================================
// Previews: a view per file type, next to the code
// =============================================================================

/** An image, centred on a recessed background. */
function ImagePreview({ src, name }: { src: string; name: string }) {
  return (
    <div className="grid place-items-center bg-kumo-recessed p-6">
      <img src={src} alt={name} className="max-h-[480px] max-w-full" />
    </div>
  );
}

/**
 * The built-in previews: Markdown (the block's safe renderer), SVG (from
 * the file's text, in an `<img>`, so its scripts never run) and images
 * (from `url`). Spread them before your own; replace one by its `id`:
 *
 * ```tsx
 * previews={ARTIFACTS_DEFAULT_PREVIEWS.map((p) =>
 *   p.id === "markdown" ? { ...p, render: (input) => <MyMarkdown {...input} /> } : p,
 * )}
 * ```
 */
export const ARTIFACTS_DEFAULT_PREVIEWS: readonly ArtifactsPreview[] = [
  {
    id: "markdown",
    match: { extensions: ["md", "markdown", "mdx"] },
    render: ({ text, path }) => <ArtifactsMarkdown source={text} path={path} />,
  },
  {
    id: "svg",
    match: { extensions: ["svg"] },
    render: ({ text, path }) => (
      <ImagePreview
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`}
        name={baseName(path)}
      />
    ),
  },
  {
    id: "image",
    match: {
      extensions: ["png", "jpg", "jpeg", "gif", "webp", "avif", "ico", "bmp"],
    },
    needs: "url",
    render: ({ url, path }) => (
      <ImagePreview src={url ?? ""} name={baseName(path)} />
    ),
  },
];

/** Catches a preview that throws (a lazy chunk that fails to load, bad data). */
class PreviewBoundary extends Component<
  { fallback: (error: Error) => ReactNode; children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error
      ? this.props.fallback(this.state.error)
      : this.props.children;
  }
}

/** Calls `render` as a child, so the boundary above catches what it throws. */
function PreviewRender({
  preview,
  file,
}: {
  preview: ArtifactsPreview;
  file: ArtifactsFile;
}) {
  const linkTo = useLinkTo(file.path);
  const text = file.file.contents;
  const known = file.size;
  const size = useMemo(() => known ?? new Blob([text]).size, [known, text]);
  return (
    <>
      {preview.render({
        path: file.path,
        text,
        url: file.url,
        size,
        file,
        linkTo,
      })}
    </>
  );
}

/** One preview, with a loading state while it suspends and a note if it throws. */
function PreviewSlot({
  preview,
  file,
  onShowCode,
}: {
  preview: ArtifactsPreview;
  file: ArtifactsFile;
  onShowCode?: () => void;
}) {
  const labels = useLabels();
  return (
    <PreviewBoundary
      key={`${preview.id}:${file.path}`}
      fallback={(error) => (
        <ArtifactsEmpty
          icon={<FileIcon size={32} />}
          title={labels.previewFailed}
          description={error.message || undefined}
          contents={
            onShowCode && (
              <Button size="sm" onClick={onShowCode}>
                {labels.showCode}
              </Button>
            )
          }
        />
      )}
    >
      <Suspense fallback={<ArtifactsLoading label={labels.loadingPreview} />}>
        <PreviewRender preview={preview} file={file} />
      </Suspense>
    </PreviewBoundary>
  );
}

/**
 * The open file: its size, a Preview / Code switch when a preview matches
 * (see `previews`), Copy path and Download, then the contents. Reads `file`.
 */
export function ArtifactsFileView(props: ArtifactsFileViewProps) {
  const { location } = useArtifacts();
  // A fresh view per file, so one file's Preview/Code choice does not carry over.
  return (
    <FileViewInner
      key={props.readme ? `readme:${location?.path}` : (location?.file ?? "")}
      {...props}
    />
  );
}
ArtifactsFileView.displayName = "Artifacts.FileView";

function FileViewInner({
  readme: asReadme = false,
  className,
  render,
}: ArtifactsFileViewProps) {
  const { location, props, labels, navigate } = useArtifacts();
  const [showAll, setShowAll] = useState(false);
  useNeed(asReadme ? "tree" : "file");
  const readmeEntry = asReadme ? findReadme(props.tree?.data) : undefined;
  const file =
    asReadme && location
      ? readmeEntry && joinPath(location.path, readmeEntry.name)
      : location?.file;
  const source = asReadme ? props.readme : props.file;
  // A resource that lags behind (`placeholderData`) still holds the last
  // file: treat it as loading until it matches.
  const lagging = Boolean(
    source?.data && file && source.data.path.replace(/^\//, "") !== file,
  );
  const resource = lagging && source ? { ...source, data: undefined } : source;
  const data = resource?.data;
  const lines = useMemo(
    () => (data && !data.isBinary ? splitLines(data.file.contents) : []),
    [data],
  );
  const size = useMemo(
    () => data?.size ?? (data ? new Blob([data.file.contents]).size : 0),
    [data],
  );
  const previews = props.previews ?? ARTIFACTS_DEFAULT_PREVIEWS;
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
  const limit =
    view === "code"
      ? MAX_PREVIEW_BYTES
      : preview?.needs === "url"
        ? Infinity
        : (preview?.maxBytes ?? MAX_PREVIEW_BYTES);
  const tooBig = size > limit && !showAll;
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
          <ArtifactsFileTreeButton />
          {asReadme && (
            // Nothing else names it: the path bar shows the folder.
            <span className="flex items-center gap-1.5">
              <FileTextIcon className="size-3.5" />
              {name}
            </span>
          )}
          <span className="font-normal">
            {kind === "text"
              ? `${labels.lines(data.lineCount ?? lines.length)} · `
              : ""}
            {formatBytes(size)}
          </span>
          <span className="flex-1" />
          {preview && kind === "text" && view && (
            <Tabs
              variant="segmented"
              size="sm"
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
          <CopyPathButton path={path} className="max-sm:hidden" />
          {canDownload(data) && (
            <Button
              size="sm"
              shape="square"
              variant="ghost"
              className="max-sm:hidden"
              icon={<DownloadSimpleIcon />}
              aria-label={labels.download}
              title={labels.download}
              onClick={() => downloadFile(data)}
            />
          )}
        </div>
        {view && tooBig ? (
          <ArtifactsEmpty
            icon={<FileIcon size={32} />}
            title={labels.tooLargeToPreview(formatBytes(size))}
            contents={
              <Button size="sm" onClick={() => setShowAll(true)}>
                {labels.showAnyway}
              </Button>
            }
          />
        ) : view === "preview" && preview ? (
          <PreviewSlot
            preview={preview}
            file={{ ...data, path }}
            onShowCode={kind === "text" ? () => showView("code") : undefined}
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

// =============================================================================
// Markdown
// =============================================================================

export interface ArtifactsMarkdownProps {
  className?: string;
  source: string;
  /** Path of the file, to resolve relative links against. */
  path: string;
  /** Show as plain text (a README.txt). */
  plain?: boolean;
}

/** Resolves a relative link from the folder of `from`. `null` when it leaves the repository. */
function resolveRelative(from: string, href: string): string | null {
  const parts = href.startsWith("/") ? [] : parentPath(from).split("/");
  for (const part of href.replace(/^\//, "").split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (parts.filter(Boolean).length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.filter(Boolean).join("/");
}

/** `linkTo` for a file at `path`: where its relative links point inside the repository. */
function useLinkTo(path: string) {
  const { location, props } = useArtifacts();
  const at = (
    target: string,
    options?: { folder?: boolean },
  ): ArtifactsLocation | null => {
    if (!location) return null;
    // A link to an entry of the open folder, or a path under it in `paths`,
    // knows whether it is a folder. Otherwise it opens as a file, and the
    // file view turns it into the folder if the load says so.
    const known =
      parentPath(target) === location.path
        ? props.tree?.data?.find((entry) => entry.name === baseName(target))
        : undefined;
    const folder =
      options?.folder ??
      (known
        ? known.type === "tree"
        : Boolean(props.paths?.data?.some((p) => p.startsWith(`${target}/`))));
    return folder
      ? { repo: location.repo, ref: location.ref, path: target }
      : { repo: location.repo, ref: location.ref, file: target };
  };
  const linkTo = (href: string) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#")) return null;
    const clean = href.split(/[?#]/, 1)[0];
    const target = resolveRelative(path, clean);
    if (target === null) return null;
    return at(target, { folder: clean.endsWith("/") || undefined });
  };
  return linkTo;
}

/**
 * The block's Markdown renderer, the built-in `markdown` preview. It never
 * renders raw HTML, fetches no images, and turns relative links into links
 * to the repository's own files.
 */
export function ArtifactsMarkdown({
  className,
  source,
  path,
  plain,
}: ArtifactsMarkdownProps) {
  const labels = useLabels();
  const linkTo = useLinkTo(path);

  if (plain) {
    return (
      <pre
        className={cn(
          "m-0 px-4 py-3.5 font-sans text-sm break-words whitespace-pre-wrap text-kumo-default",
          className,
        )}
      >
        {source}
      </pre>
    );
  }
  return (
    <article
      className={cn(
        "px-6 py-5 text-sm leading-relaxed text-kumo-default",
        className,
      )}
    >
      {renderBlocks(source, labels.image, (href, children, key) => {
        if (/^(https?:|mailto:)/i.test(href)) {
          return (
            <Link
              key={key}
              href={href}
              variant="inline"
              target="_blank"
              rel="noopener noreferrer"
            >
              {children}
            </Link>
          );
        }
        // Other schemes (javascript:, data:), anchors and links out of the repository stay text.
        const to = linkTo(href);
        if (!to) return <span key={key}>{children}</span>;
        return (
          <ArtifactsLink key={key} to={to} className="text-kumo-link underline">
            {children}
          </ArtifactsLink>
        );
      })}
    </article>
  );
}
ArtifactsMarkdown.displayName = "Artifacts.Markdown";

type LinkRenderer = (
  href: string,
  children: ReactNode,
  key: string,
) => ReactNode;

/** Inline Markdown: code, bold, italic, links and images (shown as links, never fetched). */
function renderInline(
  text: string,
  link: LinkRenderer,
  prefix: string,
  imageLabel: string,
): ReactNode[] {
  const out: ReactNode[] = [];
  const pattern =
    /(`[^`]+`)|(!?\[[^\]]*\]\([^)\s]+(?:\s+"[^"]*")?\))|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    const key = `${prefix}-${index++}`;
    if (match[1]) {
      out.push(
        <code
          key={key}
          className="rounded bg-kumo-recessed px-1 py-0.5 font-mono text-[0.9em]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (match[2]) {
      const image = token.startsWith("!");
      const [, label, href] = /^!?\[([^\]]*)\]\(([^)\s]+)/.exec(token) ?? [];
      const content = image
        ? label || imageLabel
        : renderInline(label ?? "", link, key, imageLabel);
      out.push(link(href ?? "", content, key));
    } else if (match[3]) {
      out.push(
        <strong key={key} className="font-semibold">
          {renderInline(token.slice(2, -2), link, key, imageLabel)}
        </strong>,
      );
    } else {
      out.push(
        <em key={key}>
          {renderInline(token.slice(1, -1), link, key, imageLabel)}
        </em>,
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const HEADING_CLASSES: Record<number, string> = {
  1: "mt-1 mb-4 border-b border-kumo-hairline pb-2 text-lg font-semibold",
  2: "mt-6 mb-3 border-b border-kumo-hairline pb-1.5 text-base font-semibold",
  3: "mt-5 mb-2 text-sm font-semibold",
  4: "mt-4 mb-2 text-sm font-semibold",
  5: "mt-4 mb-2 text-sm font-semibold",
  6: "mt-4 mb-2 text-sm font-semibold text-kumo-subtle",
};

const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

/** Block Markdown: headings, paragraphs, lists, code fences, quotes, rules and tables. */
function renderBlocks(
  source: string,
  imageLabel: string,
  link: LinkRenderer,
): ReactNode[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  const key = () => `b${blocks.length}`;
  const inline = (text: string) => renderInline(text, link, key(), imageLabel);

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === "") {
      i++;
      continue;
    }
    const fence = /^\s*(```|~~~)/.exec(line);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) {
        code.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={key()}
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region must take focus so keyboard users can scroll it
          tabIndex={0}
          className="my-4 overflow-auto rounded-md bg-kumo-recessed p-3 font-mono text-xs leading-5 ring ring-kumo-hairline"
        >
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }
    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) {
      const level = heading[1].length;
      const Tag = `h${level}` as "h1";
      blocks.push(
        <Tag key={key()} className={HEADING_CLASSES[level]}>
          {inline(heading[2])}
        </Tag>,
      );
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push(
        <hr
          key={key()}
          className="my-6 border-0 border-t border-kumo-hairline"
        />,
      );
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const quote: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        quote.push(lines[i].replace(/^\s*>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={key()}
          className="my-4 border-l-2 border-kumo-line pl-4 text-kumo-subtle"
        >
          {renderBlocks(quote.join("\n"), imageLabel, link)}
        </blockquote>,
      );
      continue;
    }
    const listItem = /^\s*([-*+]|\d+[.)])\s+/;
    if (listItem.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (i < lines.length && lines[i].trim() !== "") {
        if (listItem.test(lines[i])) items.push(lines[i].replace(listItem, ""));
        else items[items.length - 1] += ` ${lines[i].trim()}`;
        i++;
      }
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List
          key={key()}
          className={cn(
            "my-3 flex flex-col gap-1 pl-5",
            ordered ? "list-decimal" : "list-disc",
          )}
        >
          {items.map((item, n) => (
            <li key={n}>
              {inline(
                item.replace(/^\[( |x)\]\s+/i, (_, x: string) =>
                  x === " " ? "☐ " : "☑ ",
                ),
              )}
            </li>
          ))}
        </List>,
      );
      continue;
    }
    if (
      line.trim().startsWith("|") &&
      /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? "")
    ) {
      const head = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        rows.push(splitRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={key()}
          className="my-4 overflow-x-auto rounded-md ring ring-kumo-hairline"
        >
          <Table>
            <Table.Header>
              <Table.Row>
                {head.map((cell, n) => (
                  <Table.Head key={n}>{inline(cell)}</Table.Head>
                ))}
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.map((row, r) => (
                <Table.Row key={r}>
                  {head.map((_, n) => (
                    <Table.Cell key={n}>{inline(row[n] ?? "")}</Table.Cell>
                  ))}
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </div>,
      );
      continue;
    }
    const paragraph: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(\s*(#{1,6}\s|```|~~~|>|[-*+]\s|\d+[.)]\s))/.test(lines[i])
    ) {
      paragraph.push(lines[i].trim());
      i++;
    }
    if (paragraph.length === 0) {
      paragraph.push(line.trim());
      i++;
    }
    blocks.push(
      <p key={key()} className="my-3">
        {inline(paragraph.join(" "))}
      </p>,
    );
  }
  return blocks;
}
