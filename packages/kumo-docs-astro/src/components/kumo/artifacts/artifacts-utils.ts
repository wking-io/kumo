import type {
  ArtifactsCloneCommands,
  ArtifactsCloneInput,
  ArtifactsFile,
  ArtifactsLocation,
  ArtifactsRepoLocation,
  ArtifactsTab,
  ArtifactsTreeEntry,
} from "./artifacts-types";

/** A location with every field filled in, as the parts read it. */
export interface ArtifactsResolvedLocation {
  /** With several namespaces: the repository's namespace. */
  namespace?: string;
  repo: string;
  tab: ArtifactsTab;
  ref: string;
  path: string;
  file: string | null;
  /** The open file shows its Code instead of its Preview. */
  plain: boolean;
  commit: string | null;
}

/** Fills in a location's defaults: the files tab, the default branch, the root folder. */
export function resolveLocation(
  location: ArtifactsRepoLocation,
): ArtifactsResolvedLocation {
  const tab = location.tab ?? "files";
  const file = tab === "files" ? (location.file ?? null) : null;
  return {
    ...(location.namespace !== undefined && { namespace: location.namespace }),
    repo: location.repo,
    tab,
    ref: location.ref ?? "",
    // A file's folder is where "up" from the file leads.
    path:
      tab !== "files" ? "" : file ? parentPath(file) : (location.path ?? ""),
    file,
    plain: Boolean(file && location.plain),
    commit: tab === "commits" ? (location.commit ?? null) : null,
  };
}

/** Percent-encodes a value but leaves `/` readable: paths and branch names are full of them. */
const encode = (value: string) =>
  encodeURIComponent(value).replaceAll("%2F", "/");

/** True for the create form's location. */
export const isCreateLocation = (
  location: ArtifactsLocation | null | undefined,
): location is Extract<ArtifactsLocation, { view: "create" }> =>
  location?.view === "create";

/**
 * A location as a query string, for a URL fragment or search params:
 * `repo=site&ref=main&file=src/index.ts`, `view=create` for the create
 * form. `null` (the list) is `""`.
 */
export function formatLocation(location: ArtifactsLocation | null): string {
  if (!location) return "";
  const ns = location.namespace ? `ns=${encode(location.namespace)}&` : "";
  if (isCreateLocation(location)) {
    return location.mode === "import"
      ? `${ns}view=create&mode=import`
      : `${ns}view=create`;
  }
  const resolved = resolveLocation(location);
  const parts = [`${ns}repo=${encode(resolved.repo)}`];
  if (resolved.ref) parts.push(`ref=${encode(resolved.ref)}`);
  if (resolved.tab === "files") {
    if (resolved.file) {
      parts.push(`file=${encode(resolved.file)}`);
      // GitHub's and GitLab's name for "show the code, not the preview".
      if (resolved.plain) parts.push("plain=1");
    } else if (resolved.path) parts.push(`dir=${encode(resolved.path)}`);
  } else {
    parts.push(`tab=${resolved.tab}`);
    if (resolved.commit) parts.push(`commit=${encode(resolved.commit)}`);
  }
  return parts.join("&");
}

/** Reads what `formatLocation` wrote, with or without a leading `#` or `?`. Anything else is the list. */
export function parseLocation(query: string): ArtifactsLocation | null {
  const params = new URLSearchParams(query.replace(/^[#?]/, ""));
  const namespace = params.get("ns") || undefined;
  const scoped = namespace ? { namespace } : {};
  if (params.get("view") === "create") {
    return params.get("mode") === "import"
      ? { view: "create", mode: "import", ...scoped }
      : { view: "create", ...scoped };
  }
  const repo = params.get("repo");
  if (!repo) return null;
  const requested = params.get("tab");
  const tab: ArtifactsTab =
    requested === "commits" || requested === "tokens" ? requested : "files";
  return resolveLocation({
    ...scoped,
    repo,
    tab,
    ref: params.get("ref") ?? "",
    path: params.get("dir") ?? "",
    file: params.get("file") || null,
    plain: params.get("plain") === "1",
    commit: params.get("commit") || null,
  });
}

/** True when two locations show the same place. */
export function sameLocation(
  a: ArtifactsLocation | null,
  b: ArtifactsLocation | null,
): boolean {
  return formatLocation(a) === formatLocation(b);
}

export function parentPath(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

export function joinPath(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name;
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/**
 * Finds files by name. Every word of the query must appear in the path, in
 * any order and case. Matches in the file name rank above matches only in
 * its folders, and shorter paths above longer ones.
 */
export function findPaths(
  paths: readonly string[],
  query: string,
  limit = 50,
): string[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const matches: { path: string; rank: number }[] = [];
  for (const path of paths) {
    const lower = path.toLowerCase();
    if (!words.every((word) => lower.includes(word))) continue;
    const name = baseName(lower);
    const inName = words.every((word) => name.includes(word));
    const startsName = name.startsWith(words[0]);
    matches.push({
      path,
      rank: (startsName ? 0 : inName ? 1 : 2) * 10_000 + path.length,
    });
  }
  matches.sort((a, b) => a.rank - b.rank || (a.path < b.path ? -1 : 1));
  return matches.slice(0, limit).map((match) => match.path);
}

export const isReadme = (name: string) =>
  /^readme(\.(md|markdown|txt))?$/i.test(name);

/** The parts of `ArtifactsPreview` that choose it. */
interface PreviewRule {
  id: string;
  match: {
    names?: readonly string[];
    extensions?: readonly string[];
    test?: (file: ArtifactsFile) => boolean;
  };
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

/** The folder's README entry, if it has one. Fetch it and pass it as `readme`. */
export function findReadme(
  entries: readonly ArtifactsTreeEntry[] | undefined,
): ArtifactsTreeEntry | undefined {
  return entries?.find(
    (entry) => entry.type === "blob" && isReadme(entry.name),
  );
}

/** Text split into lines, without the empty line a trailing newline adds. */
export function splitLines(text: string): string[] {
  const lines = text.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** ISO 8601 or Unix seconds, as milliseconds. */
export function toMillis(time: string | number): number {
  return typeof time === "number" ? time * 1000 : Date.parse(time);
}

/** How long ago a time was, in words. `now` is for tests. */
export function timeAgo(time: string | number, now = Date.now()): string {
  const ms = toMillis(time);
  if (Number.isNaN(ms)) return "";
  const seconds = Math.max(0, Math.round((now - ms) / 1000));
  if (seconds < 45) return "just now";
  const units: [number, string][] = [
    [60, "minute"],
    [3600, "hour"],
    [86400, "day"],
    [2592000, "month"],
    [31536000, "year"],
  ];
  let label = "";
  for (const [size, unit] of units) {
    if (seconds >= size * 0.75) {
      const n = Math.max(1, Math.round(seconds / size));
      label = `${n} ${unit}${n === 1 ? "" : "s"} ago`;
    }
  }
  return label;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const shortHash = (hash: string) => hash.slice(0, 7);

const FULL_HASH = /^[0-9a-f]{40}$/i;

/** A ref for display: commit hashes shortened, names as they are. */
export const refLabel = (ref: string) =>
  FULL_HASH.test(ref) ? shortHash(ref) : ref;

/** The first line of a commit message; `fallback` when it is empty. */
export const subject = (message: string, fallback = "(no message)") =>
  message.split("\n", 1)[0] || fallback;

/** A commit message without its first line. */
export const messageBody = (message: string) =>
  message.split("\n").slice(1).join("\n").trim();

/** POSIX shell single quotes: nothing inside is expanded. */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** `remote` when it is an HTTPS URL, else `null`: it goes into commands people paste into a shell. */
export function httpsRemote(remote: string | undefined): string | null {
  if (!remote) return null;
  try {
    const url = new URL(remote);
    return url.protocol === "https:" && !url.username && !url.password
      ? remote
      : null;
  } catch {
    return null;
  }
}

/**
 * The default clone commands. They never contain a token: git reads
 * `$ARTIFACTS_TOKEN` and sends it as a header scoped to the remote's host,
 * so it stays out of the remote URL, shell history and `.git/config`, and
 * no other host gets it. After the Explorer's `gitWithToken`.
 */
export function defaultCloneCommands({
  repo,
  remote,
  namespace,
}: ArtifactsCloneInput): ArtifactsCloneCommands {
  const header = `http.${new URL(remote).origin}/.extraHeader=Authorization: Bearer $ARTIFACTS_TOKEN`;
  const git = `git -c "${header}" clone ${shellQuote(remote)}`;
  const ns = namespace ?? repo.namespace ?? "<namespace>";
  const mint = `ARTIFACTS_TOKEN=$(cf artifacts namespaces tokens create ${shellQuote(ns)} --repo ${shellQuote(repo.name)} --scope read --ttl 3600 \\
  | node -pe 'JSON.parse(require("fs").readFileSync(0)).plaintext')`;
  const cli = `${mint} && \\\n${git}`;
  const agent = `Clone my Cloudflare Artifacts Git repository "${repo.name}"${(namespace ?? repo.namespace) ? ` (namespace "${ns}")` : ""}.

Remote URL: ${remote}

Use the Cloudflare CLI (cf). If "cf --version" fails, install it with "npm install --global cf". If cf says I'm not signed in, ask me to run "cf auth login" and wait.

Mint a 1-hour read token and clone in one shell command, so the token only lives in a shell variable (use --scope write if I ask you to push):
${cli}

Never print the token, and never put it in the remote URL, .git/config, a file, a commit or your output. For a later pull or push, mint a new token the same way.`;
  return { git, cli, agent };
}
