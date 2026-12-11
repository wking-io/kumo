import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { FileIcon } from "@phosphor-icons/react";
import { Button } from "../../components/button";
import { Link } from "../../components/link";
import { Table } from "../../components/table";
import { cn } from "../../utils/cn";
import {
  ArtifactsEmpty,
  ArtifactsLink,
  ArtifactsLoading,
  useArtifacts,
  useLabels,
} from "./artifacts-context";
import { FOOTER_CLASSES } from "./artifacts-repo-list";
import type {
  ArtifactsFile,
  ArtifactsLocation,
  ArtifactsPreview,
  ArtifactsPreviewId,
  ArtifactsPreviewInput,
  ArtifactsPreviewMatch,
  ArtifactsPreviews,
  ArtifactsPreviewSetting,
} from "./artifacts-types";
import { baseName, formatBytes, parentPath } from "./artifacts-utils";

export type {
  ArtifactsPreview,
  ArtifactsPreviewId,
  ArtifactsPreviewInput,
  ArtifactsPreviewMatch,
  ArtifactsPreviews,
  ArtifactsPreviewSetting,
};

// =============================================================================
// Size limits and matching
// =============================================================================

/** Bigger files ask before rendering at all, as the reference did. */
export const MAX_PREVIEW_BYTES = 1024 * 1024;

export function fileByteSize(file: ArtifactsFile): number {
  return file.size ?? new Blob([file.file.contents]).size;
}

export function previewByteLimit(
  preview: ArtifactsPreview | undefined,
): number {
  return (
    preview?.maxBytes ??
    (preview?.needs === "url" ? Infinity : MAX_PREVIEW_BYTES)
  );
}

export function TooLargeToPreview({
  size,
  onShowAnyway,
}: {
  size: number;
  onShowAnyway: () => void;
}) {
  const labels = useLabels();
  return (
    <ArtifactsEmpty
      icon={<FileIcon size={32} />}
      title={labels.tooLargeToPreview(formatBytes(size))}
      contents={
        <Button size="sm" onClick={onShowAnyway}>
          {labels.showAnyway}
        </Button>
      }
    />
  );
}

/** The parts of `ArtifactsPreview` that choose it. */
interface PreviewRule {
  id: string;
  match: ArtifactsPreviewMatch;
  needs?: "text" | "url";
}

/**
 * The preview for a file: a name match beats the longest extension match,
 * which beats `test` alone; on a tie the later preview wins. A preview
 * that needs text skips binary files, and one that needs a URL skips files
 * without `url`.
 */
export function findPreview<P extends PreviewRule>(
  previews: readonly P[],
  file: ArtifactsFile,
): P | undefined {
  const name = baseName(file.path).toLowerCase();
  // "app.test.ts" → ["test.ts", "ts"], longest first, as Pierre Trees does.
  const segments = name.split(".");
  const extensions = segments
    .slice(1)
    .map((_, i) => segments.slice(i + 1).join("."));
  let best: P | undefined;
  let bestScore = -1;
  for (const preview of previews) {
    const { names, extensions: wanted, test } = preview.match;
    let score = 0;
    if (names || wanted) {
      if (names?.some((n) => n.toLowerCase() === name)) score = 1000;
      else {
        const hit = extensions.find((ext) =>
          wanted?.some((w) => w.toLowerCase() === ext),
        );
        if (!hit) continue;
        score = hit.split(".").length;
      }
    } else if (!test) continue;
    if (score < bestScore) continue;
    if (preview.needs === "url" ? !file.url : file.isBinary) continue;
    if (test && !test(file)) continue;
    best = preview;
    bestScore = score;
  }
  return best;
}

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

// =============================================================================
// Images, SVG, PDF, audio and video: the browser draws them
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
 * A PDF in the browser's own viewer. The bytes are fetched and re-typed as
 * `application/pdf`, so a URL served as HTML can never run as a page here.
 */
function PdfPreview({ url, path }: ArtifactsPreviewInput) {
  const labels = useLabels();
  const [state, setState] = useState<{ src?: string; error?: Error }>({});
  useEffect(() => {
    const abort = new AbortController();
    let src: string | undefined;
    fetch(url ?? "", { signal: abort.signal })
      .then((response) => {
        if (!response.ok)
          throw new Error(`${response.status} ${response.statusText}`);
        return response.blob();
      })
      .then((blob) => {
        src = URL.createObjectURL(
          new Blob([blob], { type: "application/pdf" }),
        );
        setState({ src });
      })
      .catch((error: Error) => {
        if (!abort.signal.aborted) setState({ error });
      });
    return () => {
      abort.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [url]);
  // The preview's error boundary shows "can't be previewed" with the reason.
  if (state.error) throw state.error;
  if (!state.src) return <ArtifactsLoading label={labels.loadingPreview} />;
  return (
    <iframe
      src={state.src}
      title={baseName(path)}
      className="block h-[75vh] min-h-96 w-full border-0 bg-kumo-recessed"
    />
  );
}

function AudioPreview({ url, path }: ArtifactsPreviewInput) {
  return (
    <div className="grid place-items-center bg-kumo-recessed px-6 py-10">
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- a file in a repository has no caption track to offer */}
      <audio
        controls
        preload="metadata"
        src={url}
        aria-label={baseName(path)}
        className="w-full max-w-xl"
      />
    </div>
  );
}

function VideoPreview({ url, path }: ArtifactsPreviewInput) {
  return (
    <div className="grid place-items-center bg-kumo-recessed p-6">
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- a file in a repository has no caption track to offer */}
      <video
        controls
        playsInline
        preload="metadata"
        src={url}
        aria-label={baseName(path)}
        className="max-h-[70vh] w-full max-w-3xl"
      />
    </div>
  );
}

/**
 * Blocks every request the page would make (scripts, styles, images and
 * fonts from other hosts), leaving inline styles and `data:` images.
 */
const HTML_POLICY = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">`;

/**
 * An HTML file as a page, in an iframe with `sandbox=""` (no scripts,
 * forms, popups or same-origin access) and a policy that blocks requests.
 */
function HtmlPreview({ text, path }: ArtifactsPreviewInput) {
  // After the doctype, so the page keeps its standards mode. Scripts are
  // dropped only so the browser doesn't log a blocked script for each
  // one; the sandbox is what stops them.
  const page = text
    .replace(/<script\b[\s\S]*?(<\/script\s*>|$)/gi, "")
    .replace(/^(\s*<!doctype[^>]*>)?/i, (doctype) => doctype + HTML_POLICY);
  return (
    <iframe
      sandbox=""
      srcDoc={page}
      title={baseName(path)}
      className="block h-[75vh] min-h-96 w-full border-0 bg-white"
    />
  );
}

// =============================================================================
// CSV and TSV: a table
// =============================================================================

/** Rows a table shows before "Showing the first N". */
const MAX_TABLE_ROWS = 1000;

/** Splits CSV or TSV into rows, with quoted cells (`"a, b"`, `""` for a quote). */
function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n") {
      rows.push([...row, cell]);
      row = [];
      cell = "";
    } else if (char !== "\r") cell += char;
  }
  if (cell || row.length > 0) rows.push([...row, cell]);
  return rows;
}

function DelimitedTable({ text, path }: ArtifactsPreviewInput) {
  const labels = useLabels();
  const [head = [], ...rows] = useMemo(
    () => parseDelimited(text, /\.tsv$/i.test(path) ? "\t" : ","),
    [text, path],
  );
  const shown = rows.slice(0, MAX_TABLE_ROWS);
  const columns = Math.max(head.length, ...shown.map((row) => row.length));
  return (
    <>
      <div className="overflow-x-auto">
        <Table>
          <Table.Header>
            <Table.Row>
              {Array.from({ length: columns }, (_, n) => (
                <Table.Head key={n}>{head[n]}</Table.Head>
              ))}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {shown.map((row, r) => (
              <Table.Row key={r}>
                {Array.from({ length: columns }, (_, n) => (
                  <Table.Cell key={n}>{row[n]}</Table.Cell>
                ))}
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      </div>
      {shown.length < rows.length && (
        <div className={`${FOOTER_CLASSES} text-xs`}>
          {labels.showingRows(shown.length, rows.length)}
        </div>
      )}
    </>
  );
}

// =============================================================================
// JSON: a tree that folds
// =============================================================================

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** Entries one object or array shows before "N more". */
const MAX_JSON_ENTRIES = 1000;

/**
 * Drops `//` and `/* *\/` comments and trailing commas outside strings, so
 * `.jsonc` files (tsconfig, wrangler) parse too.
 */
function stripJsonComments(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      const start = i;
      for (i++; i < text.length && text[i] !== '"'; i++)
        if (text[i] === "\\") i++;
      out += text.slice(start, i + 1);
    } else if (char === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (char === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 1;
    } else if (char === ",") {
      const next = text
        .slice(i + 1)
        .match(/^\s*(\/\/[^\n]*\s*|\/\*[\s\S]*?\*\/\s*)*([}\]])?/);
      if (!next?.[2]) out += char;
    } else out += char;
  }
  return out;
}

/** One JSON value; objects and arrays fold with a native `<details>`. */
function JsonNode({
  name,
  value,
  depth,
}: {
  name?: string;
  value: Json;
  depth: number;
}) {
  const labels = useLabels();
  const label = name !== undefined && (
    <span className="text-kumo-link">{JSON.stringify(name)}: </span>
  );
  if (value === null || typeof value !== "object") {
    return (
      <div>
        {label}
        <span
          className={
            typeof value === "string"
              ? "text-kumo-success"
              : "text-kumo-warning"
          }
        >
          {JSON.stringify(value)}
        </span>
      </div>
    );
  }
  const list = Array.isArray(value);
  const entries: [string, Json][] = list
    ? value.map((item, index) => [String(index), item])
    : Object.entries(value);
  const shown = entries.slice(0, MAX_JSON_ENTRIES);
  return (
    <details open={depth < 2}>
      <summary className="cursor-pointer">
        {label}
        {list ? "[" : "{"}
        <span className="text-kumo-subtle">
          {" "}
          {labels.jsonEntries(entries.length, list)}{" "}
        </span>
      </summary>
      <div className="ml-1.5 border-l border-kumo-hairline pl-4">
        {shown.map(([key, item]) => (
          <JsonNode
            key={key}
            name={list ? undefined : key}
            value={item}
            depth={depth + 1}
          />
        ))}
        {shown.length < entries.length && (
          <div className="text-kumo-subtle">
            {labels.moreJsonEntries(entries.length - shown.length)}
          </div>
        )}
      </div>
      {list ? "]" : "}"}
    </details>
  );
}

function JsonTree({ text, path }: ArtifactsPreviewInput) {
  // Invalid JSON throws here: the block says it can't be previewed, with Show code.
  const value = useMemo(
    () =>
      JSON.parse(
        /\.jsonc$/i.test(path) ? stripJsonComments(text) : text,
      ) as Json,
    [text, path],
  );
  return (
    <div className="overflow-x-auto px-4 py-3 font-mono text-xs leading-5">
      <JsonNode value={value} depth={0} />
    </div>
  );
}

// =============================================================================
// The built-ins, and merging `previews` over them
// =============================================================================

/**
 * The built-in previews, by id. Every one is on unless `previews` turns it
 * off, except `html`, which is off until `previews={{ html: true }}`. Reuse
 * one in your own: `ARTIFACTS_DEFAULT_PREVIEWS.csv.render(input)`.
 *
 * Nothing here runs a file's scripts: SVG draws in an `<img>`, HTML in a
 * sandboxed iframe that blocks requests, and PDF in the browser's viewer
 * from bytes re-typed as PDF. Text previews ask before rendering more than
 * `maxBytes`; URL previews show only when the loader gives `file.url`.
 */
export const ARTIFACTS_DEFAULT_PREVIEWS: Readonly<
  Record<ArtifactsPreviewId, ArtifactsPreview>
> = {
  markdown: {
    id: "markdown",
    match: { extensions: ["md", "markdown", "mdx"] },
    render: ({ text, path }) => <ArtifactsMarkdown source={text} path={path} />,
  },
  svg: {
    id: "svg",
    match: { extensions: ["svg"] },
    render: ({ text, path }) => (
      <ImagePreview
        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`}
        name={baseName(path)}
      />
    ),
  },
  image: {
    id: "image",
    match: {
      extensions: [
        "png",
        "jpg",
        "jpeg",
        "gif",
        "webp",
        "avif",
        "ico",
        "bmp",
        "apng",
      ],
    },
    needs: "url",
    render: ({ url, path }) => (
      <ImagePreview src={url ?? ""} name={baseName(path)} />
    ),
  },
  csv: {
    id: "csv",
    match: { extensions: ["csv", "tsv"] },
    maxBytes: 2 * 1024 * 1024,
    render: (input) => <DelimitedTable {...input} />,
  },
  json: {
    id: "json",
    match: { extensions: ["json", "jsonc", "geojson", "webmanifest"] },
    render: (input) => <JsonTree {...input} />,
  },
  pdf: {
    id: "pdf",
    match: { extensions: ["pdf"] },
    needs: "url",
    // The bytes are fetched into memory.
    maxBytes: 50 * 1024 * 1024,
    render: (input) => <PdfPreview {...input} />,
  },
  audio: {
    id: "audio",
    match: {
      extensions: ["mp3", "wav", "ogg", "oga", "m4a", "flac", "aac", "opus"],
    },
    needs: "url",
    render: (input) => <AudioPreview {...input} />,
  },
  video: {
    id: "video",
    match: { extensions: ["mp4", "webm", "mov", "m4v", "ogv"] },
    needs: "url",
    render: (input) => <VideoPreview {...input} />,
  },
  html: {
    id: "html",
    match: { extensions: ["html", "htm"] },
    render: (input) => <HtmlPreview {...input} />,
  },
};

/** Built-ins that stay off until `previews` sets them to `true`. */
const OPT_IN = new Set<string>(["html"]);

/**
 * The previews in effect: the built-ins (unless `defaultPreviews` is
 * false), with `previews` merged over them by id, then the new ones. A new
 * one needs `match` and `render`; one without is skipped.
 */
export function resolvePreviews(
  previews: ArtifactsPreviews | undefined,
  defaultPreviews = true,
): ArtifactsPreview[] {
  const resolved: ArtifactsPreview[] = [];
  for (const builtIn of Object.values(ARTIFACTS_DEFAULT_PREVIEWS)) {
    const setting = previews?.[builtIn.id];
    if (setting === false) continue;
    if (setting === undefined || setting === true) {
      if (setting || (defaultPreviews && !OPT_IN.has(builtIn.id)))
        resolved.push(builtIn);
    } else if (typeof setting === "function") {
      resolved.push({ ...builtIn, render: setting });
    } else {
      resolved.push({ ...builtIn, ...setting, id: builtIn.id });
    }
  }
  for (const [id, setting] of Object.entries(previews ?? {})) {
    if (id in ARTIFACTS_DEFAULT_PREVIEWS || typeof setting !== "object")
      continue;
    if (setting.match && setting.render) {
      resolved.push({
        ...setting,
        id,
        match: setting.match,
        render: setting.render,
      });
    }
  }
  return resolved;
}

/** The root's previews in effect, for the parts that show a file. */
export function usePreviews(): ArtifactsPreview[] {
  const { props } = useArtifacts();
  // An inline `previews` object is a new one each render; merging is cheap.
  return useMemo(
    () => resolvePreviews(props.previews, props.defaultPreviews),
    [props.previews, props.defaultPreviews],
  );
}

// =============================================================================
// Preview execution: size gate, Suspense and error boundary
// =============================================================================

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
  size,
}: {
  preview: ArtifactsPreview;
  file: ArtifactsFile;
  size: number;
}) {
  const linkTo = useLinkTo(file.path);
  return (
    <>
      {preview.render({
        path: file.path,
        text: file.file.contents,
        url: file.url,
        size,
        file,
        linkTo,
      })}
    </>
  );
}

/**
 * One preview, with its `maxBytes` consent gate, a loading state while it
 * suspends, and a note if it throws. When `preview` is omitted, `fallback`
 * still passes through the same size gate.
 */
export function PreviewSlot({
  preview,
  file,
  size: knownSize,
  onShowCode,
  fallback,
}: {
  preview?: ArtifactsPreview;
  file: ArtifactsFile;
  size?: number;
  onShowCode?: () => void;
  fallback?: ReactNode;
}) {
  const { location } = useArtifacts();
  const labels = useLabels();
  const [shownKey, setShownKey] = useState<string | null>(null);
  const size = useMemo(
    () => knownSize ?? fileByteSize(file),
    [knownSize, file],
  );
  const consentKey = `${location?.namespace ?? ""}/${location?.repo ?? ""}@${location?.ref ?? ""}:${preview?.id ?? ""}:${file.path}`;
  if (size > previewByteLimit(preview) && shownKey !== consentKey) {
    return (
      <TooLargeToPreview
        size={size}
        onShowAnyway={() => setShownKey(consentKey)}
      />
    );
  }
  if (!preview) return <>{fallback ?? null}</>;
  return (
    <PreviewBoundary
      key={consentKey}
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
        <PreviewRender preview={preview} file={file} size={size} />
      </Suspense>
    </PreviewBoundary>
  );
}
