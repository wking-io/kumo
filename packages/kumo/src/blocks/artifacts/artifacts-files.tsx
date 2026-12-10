import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CheckIcon,
  CopyIcon,
  DownloadSimpleIcon,
  FileIcon,
  FileTextIcon,
  FolderIcon,
  MagnifyingGlassIcon,
  TerminalWindowIcon,
} from "@phosphor-icons/react";
import { Badge } from "../../components/badge";
import { Button } from "../../components/button";
import { InputGroup } from "../../components/input-group";
import { Link } from "../../components/link";
import { Table } from "../../components/table";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import {
  ArtifactsEmpty,
  ArtifactsLink,
  INTERACTIVE_ROW_CLASSES,
  LIST_CLASSES,
  onRowKeyDown,
  renderPart,
  resourceState,
  ROW_CLASSES,
  statusOf,
  useArtifacts,
  useLabels,
  type ArtifactsStatus,
  type PartProps,
} from "./artifacts-context";
import { ArtifactsAuthorLabel } from "./artifacts-commits";
import type { ArtifactsFile, ArtifactsTreeEntry } from "./artifacts-types";
import {
  baseName,
  findPaths,
  findReadme,
  formatBytes,
  isImage,
  isMarkdown,
  joinPath,
  parentPath,
  shortHash,
  splitLines,
  subject,
  toMillis,
} from "./artifacts-utils";

/** A section heading inside the card, after the reference's `.cfa-section-title`. */
const SECTION_TITLE_CLASSES =
  "flex min-h-10 flex-wrap items-center gap-2 border-b border-kumo-hairline bg-kumo-elevated px-4 py-1.5 text-xs font-semibold text-kumo-default";

// =============================================================================
// Files: the open folder
// =============================================================================

export interface ArtifactsFilesState {
  status: ArtifactsStatus;
  path: string;
}

export type ArtifactsFilesProps = PartProps<ArtifactsFilesState>;

/**
 * The open folder: its head commit, its entries, then its README. Reads
 * `tree`, `commits` (for the head commit) and `readme`.
 */
export function ArtifactsFiles({ className, render }: ArtifactsFilesProps) {
  const { location, props, labels } = useArtifacts();
  const { tree, commits, readme } = props;
  if (!location) return null;
  const path = location.path;
  const head = commits?.data?.items[0];
  const isEmptyRepo =
    !location.ref && !path && commits?.data?.items.length === 0;
  const status = isEmptyRepo
    ? "empty"
    : statusOf(tree, (entries) => entries.length === 0);
  const readmeEntry = findReadme(tree?.data);

  let body: ReactNode;
  if (isEmptyRepo) {
    body = (
      <ArtifactsEmpty
        icon={<TerminalWindowIcon size={32} />}
        title={labels.emptyRepository}
        description={labels.emptyRepositoryHint}
      />
    );
  } else {
    body = resourceState(tree, {
      title: path ? labels.openFolderFailed(path) : labels.listFilesFailed,
    }) ?? (
      <>
        {head && (
          <div className={cn(ROW_CLASSES, "bg-kumo-elevated text-xs")}>
            <ArtifactsAuthorLabel person={head.author} />
            <ArtifactsLink
              to={{ repo: location.repo, tab: "commits", commit: head.hash }}
              className="min-w-0 flex-1 truncate text-kumo-subtle hover:text-kumo-default hover:underline"
            >
              {subject(head.message)}
            </ArtifactsLink>
            <span className="shrink-0 font-mono text-kumo-subtle">
              {shortHash(head.hash)}
            </span>
            <span className="shrink-0 whitespace-nowrap text-kumo-subtle">
              {labels.timeAgo(toMillis(head.committedAt))}
            </span>
          </div>
        )}
        {tree?.data?.length === 0 ? (
          <ArtifactsEmpty
            icon={<FolderIcon size={32} />}
            title={labels.emptyFolder}
          />
        ) : (
          <ul className={LIST_CLASSES} data-artifacts-rows="">
            {tree?.data?.map((entry) => (
              <li key={entry.name}>
                <EntryRow entry={entry} folder={path} />
              </li>
            ))}
          </ul>
        )}
        {readmeEntry && readme?.data && (
          <section aria-label={readmeEntry.name}>
            <div className={cn(SECTION_TITLE_CLASSES, "border-t")}>
              <FileTextIcon className="size-3.5" />
              {readmeEntry.name}
            </div>
            <ArtifactsMarkdown
              source={readme.data.file.contents}
              path={joinPath(path, readmeEntry.name)}
              plain={!isMarkdown(readmeEntry.name)}
            />
          </section>
        )}
      </>
    );
  }

  return renderPart("div", {
    render,
    className,
    state: { status, path },
    props: {
      "data-artifacts-part": "files",
      "data-status": status,
      children: body,
    },
  });
}
ArtifactsFiles.displayName = "Artifacts.Files";

function EntryRow({
  entry,
  folder,
}: {
  entry: ArtifactsTreeEntry;
  folder: string;
}) {
  const { location, labels } = useArtifacts();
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
        <Badge variant="outline">{labels.submodule}</Badge>
      )}
      {entry.type === "symlink" && (
        <Badge variant="outline">{labels.symlink}</Badge>
      )}
    </>
  );
  if (entry.type === "gitlink" || !location) {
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
  /** What the file shows as. */
  kind: "text" | "markdown" | "image" | "binary" | undefined;
  /** Markdown shows rendered rather than as source. */
  preview: boolean;
}

export type ArtifactsFileViewProps = PartProps<ArtifactsFileViewState>;

/** Plain text with line numbers: the default `renderCode`. */
export function ArtifactsPlainCode({ lines }: { lines: string[] }) {
  return (
    <table className="min-w-full border-collapse font-mono text-xs leading-5">
      <tbody>
        {lines.map((line, index) => (
          <tr key={index}>
            <td className="w-px py-0 pr-4 pl-4 text-right align-top text-kumo-subtle select-none">
              {index + 1}
            </td>
            <td className="py-0 pr-4 align-top whitespace-pre text-kumo-default">
              {line}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function download(data: ArtifactsFile) {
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

function CopyPathButton({ path }: { path: string }) {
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
 * The open file: its size, Preview or Code for Markdown, Copy path and
 * Download, then the contents. Reads `file`.
 */
export function ArtifactsFileView(props: ArtifactsFileViewProps) {
  const { location } = useArtifacts();
  // A fresh view per file, so one file's Preview/Code choice does not carry over.
  return <FileViewInner key={location?.file ?? ""} {...props} />;
}
ArtifactsFileView.displayName = "Artifacts.FileView";

function FileViewInner({ className, render }: ArtifactsFileViewProps) {
  const { location, props, labels } = useArtifacts();
  const [preview, setPreview] = useState(true);
  const resource = props.file;
  const data = resource?.data;
  const lines = useMemo(
    () => (data && !data.isBinary ? splitLines(data.file.contents) : []),
    [data],
  );
  if (!location?.file) return null;
  const path = location.file;
  const name = baseName(path);
  const kind: ArtifactsFileViewState["kind"] = !data
    ? undefined
    : isImage(name) && data.url
      ? "image"
      : data.isBinary
        ? "binary"
        : isMarkdown(name)
          ? "markdown"
          : "text";
  const status = statusOf(resource);
  const state = { status, kind, preview };
  const size = data?.size ?? (data ? new Blob([data.file.contents]).size : 0);

  const body =
    resourceState(resource, { title: labels.openFileFailed(name) }) ??
    (data && (
      <>
        <div className={SECTION_TITLE_CLASSES}>
          <span className="font-normal text-kumo-subtle">
            {kind === "text" || kind === "markdown"
              ? `${labels.lines(data.lineCount ?? lines.length)} · `
              : ""}
            {formatBytes(size)}
          </span>
          <span className="flex-1" />
          {kind === "markdown" && (
            <Tabs
              variant="segmented"
              size="sm"
              aria-label={labels.view}
              value={preview ? "preview" : "code"}
              onValueChange={(next) => setPreview(next === "preview")}
              tabs={[
                { value: "preview", label: labels.preview },
                { value: "code", label: labels.code },
              ]}
            />
          )}
          <CopyPathButton path={path} />
          <Button
            size="sm"
            icon={<DownloadSimpleIcon />}
            onClick={() => download(data)}
          >
            {labels.download}
          </Button>
        </div>
        {kind === "markdown" && preview ? (
          <ArtifactsMarkdown source={data.file.contents} path={path} />
        ) : kind === "image" ? (
          <div className="grid place-items-center bg-kumo-recessed p-6">
            <img
              src={data.url}
              alt={name}
              className="max-h-[480px] max-w-full"
            />
          </div>
        ) : kind === "binary" ? (
          <ArtifactsEmpty
            icon={<FileIcon size={32} />}
            title={labels.binaryFile}
            description={labels.binaryFileHint}
          />
        ) : (
          <div
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region must take focus so keyboard users can scroll it
            tabIndex={0}
            role="region"
            aria-label={labels.contentsOf(name)}
            className="overflow-auto py-2.5 focus-visible:ring-2 focus-visible:ring-kumo-brand focus-visible:outline-none focus-visible:ring-inset"
          >
            {props.renderCode ? (
              props.renderCode({ path, contents: data.file.contents, lines })
            ) : (
              <ArtifactsPlainCode lines={lines} />
            )}
          </div>
        )}
      </>
    ));

  return renderPart("div", {
    render,
    className,
    state,
    props: {
      "data-artifacts-part": "file-view",
      "data-status": status,
      "data-kind": kind,
      "data-preview": kind === "markdown" && preview ? "" : undefined,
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
 * Enter opens the best match, Arrow Down moves into the results, Escape
 * closes. Reads `paths`.
 */
export function ArtifactsFinder({ className, render }: ArtifactsFinderProps) {
  const { location, props, labels, navigate, setFinderOpen } = useArtifacts();
  const [query, setQuery] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const paths = props.paths;
  const matches = useMemo(
    () => findPaths(paths?.data ?? [], query),
    [paths?.data, query],
  );
  if (!location) return null;
  const open = (path: string) =>
    navigate({ repo: location.repo, ref: location.ref, file: path });
  const status = statusOf(paths, (all) => all.length === 0);
  const count = paths?.data?.length ?? 0;

  const body =
    resourceState(paths, {
      title: labels.readFileListFailed,
      loadingLabel: labels.readingFileList,
    }) ??
    (query.trim() === "" ? (
      <p className="m-0 px-4 py-6 text-center text-sm text-kumo-subtle">
        {labels.fileCount(count)}
      </p>
    ) : matches.length === 0 ? (
      <ArtifactsEmpty
        icon={<MagnifyingGlassIcon size={32} />}
        title={labels.noFileMatches(query.trim())}
      />
    ) : (
      <ul ref={list} className={LIST_CLASSES} data-artifacts-rows="">
        {matches.map((path) => {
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
                  {folder && (
                    <span className="text-kumo-subtle">{folder}/</span>
                  )}
                  {baseName(path)}
                </span>
              </ArtifactsLink>
            </li>
          );
        })}
      </ul>
    ));

  return renderPart("div", {
    render,
    className,
    state: { status, query },
    props: {
      "data-artifacts-part": "finder",
      "data-status": status,
      children: (
        <>
          <div className="flex items-center gap-2 border-b border-kumo-hairline px-4 py-2.5">
            <InputGroup size="sm" className="flex-1">
              <InputGroup.Addon align="start">
                <MagnifyingGlassIcon className="size-3.5 text-kumo-subtle" />
              </InputGroup.Addon>
              <InputGroup.Input
                type="search"
                // oxlint-disable-next-line jsx-a11y/no-autofocus -- opening the finder is asking to type
                autoFocus
                spellCheck={false}
                aria-label={labels.findFileByName}
                placeholder={labels.findFileByName}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setFinderOpen(false);
                  if (event.key === "Enter" && matches[0]) open(matches[0]);
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    list.current
                      ?.querySelector<HTMLElement>("[data-artifacts-row]")
                      ?.focus();
                  }
                }}
              />
            </InputGroup>
            <Button size="sm" onClick={() => setFinderOpen(false)}>
              {labels.close}
            </Button>
          </div>
          {body}
        </>
      ),
    },
  });
}
ArtifactsFinder.displayName = "Artifacts.Finder";

// =============================================================================
// Markdown
// =============================================================================

export interface ArtifactsMarkdownProps {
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

/**
 * Markdown from the repository. Uses the root's `renderMarkdown` when given;
 * the default never renders raw HTML, fetches no images, and turns relative
 * links into links to the repository's own files.
 */
export function ArtifactsMarkdown({
  source,
  path,
  plain,
}: ArtifactsMarkdownProps) {
  const { location, props, navigate, hrefFor } = useArtifacts();
  const at = (target: string, options?: { folder?: boolean }) => {
    if (!location) return null;
    // A link to an entry of the open folder knows whether it is a folder.
    const known =
      parentPath(target) === location.path
        ? props.tree?.data?.find((entry) => entry.name === baseName(target))
        : undefined;
    const folder = options?.folder ?? known?.type === "tree";
    return folder
      ? { repo: location.repo, ref: location.ref, path: target }
      : { repo: location.repo, ref: location.ref, file: target };
  };
  const openPath = (target: string, options?: { folder?: boolean }) =>
    navigate(at(target, options));
  const hrefForPath = (target: string, options?: { folder?: boolean }) =>
    hrefFor(at(target, options));

  if (plain) {
    return (
      <pre className="m-0 px-4 py-3.5 font-sans text-sm break-words whitespace-pre-wrap text-kumo-default">
        {source}
      </pre>
    );
  }
  if (props.renderMarkdown) {
    return (
      <>
        {props.renderMarkdown({
          source,
          path,
          openPath,
          hrefFor: hrefForPath,
        })}
      </>
    );
  }
  return (
    <article className="px-6 py-5 text-sm leading-relaxed text-kumo-default">
      {renderBlocks(source, (href, children, key) => {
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
        if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("#")) {
          // Other schemes (javascript:, data:) and in-page anchors stay text.
          return <span key={key}>{children}</span>;
        }
        const clean = href.split(/[?#]/, 1)[0];
        const target = resolveRelative(path, clean);
        if (target === null || !location)
          return <span key={key}>{children}</span>;
        return (
          <ArtifactsLink
            key={key}
            to={at(target, { folder: clean.endsWith("/") || undefined })}
            className="text-kumo-link underline"
          >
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
        ? label || "Image"
        : renderInline(label ?? "", link, key);
      out.push(link(href ?? "", content, key));
    } else if (match[3]) {
      out.push(
        <strong key={key} className="font-semibold">
          {renderInline(token.slice(2, -2), link, key)}
        </strong>,
      );
    } else {
      out.push(
        <em key={key}>{renderInline(token.slice(1, -1), link, key)}</em>,
      );
    }
    last = match.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const HEADING_CLASSES: Record<number, string> = {
  1: "mt-1 mb-4 border-b border-kumo-hairline pb-2 text-2xl font-semibold",
  2: "mt-6 mb-3 border-b border-kumo-hairline pb-1.5 text-xl font-semibold",
  3: "mt-5 mb-2 text-base font-semibold",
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
function renderBlocks(source: string, link: LinkRenderer): ReactNode[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  const key = () => `b${blocks.length}`;
  const inline = (text: string) => renderInline(text, link, key());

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
          {renderBlocks(quote.join("\n"), link)}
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
