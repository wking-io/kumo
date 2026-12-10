import { useEffect, useMemo, useState } from "react";
import { Table } from "../../components/table";
import {
  ArtifactsLoading,
  useArtifacts,
  useLabels,
  type ArtifactsPreview,
  type ArtifactsPreviewId,
  type ArtifactsPreviewInput,
  type ArtifactsPreviews,
} from "./artifacts-context";
import { ArtifactsMarkdown } from "./artifacts-files";
import { FOOTER_CLASSES } from "./artifacts-repo-list";
import { baseName } from "./artifacts-utils";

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
