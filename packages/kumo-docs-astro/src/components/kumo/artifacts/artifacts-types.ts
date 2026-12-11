import type { ReactNode } from "react";

/**
 * Data shapes for the Artifacts block.
 *
 * They are plain structural types, written to accept what
 * `@cloudflare/artifacts-sdk` returns without importing it: an SDK
 * `QueryState` fits `ArtifactsResource`, `useCommits()` fits
 * `ArtifactsListResource` (pass `loadOlder` as `loadMore`), and the SDK's
 * repo, commit, refs, tree entry, file and token types fit the ones below.
 * Fields the block does not read are left out, so any superset works.
 */

/** An error the block can show. Any `Error` fits. */
export interface ArtifactsError {
  message: string;
  /**
   * A machine-readable reason. `"IS_DIRECTORY"` on a failed `file` load
   * tells the block the path is a folder, so it opens the folder instead.
   */
  code?: string | number;
}

/**
 * One thing that loads. The block reads `data` when it is there, shows
 * `error` with a Try again button that calls `refetch`, and shows a loading
 * state while `isLoading` is true and there is no data yet.
 *
 * An SDK `QueryState<T>` fits as is.
 */
export interface ArtifactsResource<T> {
  /** The loaded value. Keep the previous value while a refetch runs. */
  data?: T | undefined;
  /** Why loading failed. With `data` still set, the block shows both. */
  error?: ArtifactsError | null;
  /** True while the first load runs. */
  isLoading?: boolean;
  /** True while any load runs, including refetch and the next page. */
  isFetching?: boolean;
  /** Loads again. Shown as "Try again" next to an error. */
  refetch?: () => void;
}

/** One page of a list, as the SDK returns it. */
export interface ArtifactsPage<T> {
  items: T[];
  /** Pass it back to get the next page, for cursor-paged APIs. */
  cursor?: string;
  /** More items exist after these. Shows "Load more". */
  hasMore?: boolean;
  /** How many items exist in all, when known. Shown next to the title. */
  totalCount?: number;
}

/** A list that can grow. `useCommits()` fits once `loadOlder` is passed as `loadMore`. */
export interface ArtifactsListResource<T> extends ArtifactsResource<
  ArtifactsPage<T>
> {
  /** Appends the next page to `data.items`. Called by "Load more". */
  loadMore?: () => void;
}

/** A repository. The SDK's `ArtifactRepo` and `ArtifactRepoListItem` fit. */
export interface ArtifactsRepo {
  name: string;
  description?: string | null;
  /** Stored metadata; prefer `ArtifactsRefs.defaultBranch`. */
  default_branch?: string;
  /** ISO 8601. `null` when nothing has been pushed yet. */
  last_push_at?: string | null;
  /** Fork or import source, such as `https://github.com/owner/repo`. */
  source?: string | null;
  /** HTTPS git remote. Needed for the clone commands. */
  remote?: string;
  /** The namespace, for lists across several. Used in CLI commands. */
  namespace?: string;
}

/** A git author or committer. */
export interface ArtifactsPerson {
  name: string;
  email: string;
}

/** A commit. The SDK's `ArtifactCommit` fits. */
export interface ArtifactsCommit {
  hash: string;
  message: string;
  author: ArtifactsPerson;
  committer?: ArtifactsPerson;
  parents?: string[];
  /** ISO 8601, or Unix seconds. */
  committedAt: string | number;
  /** ISO 8601, or Unix seconds. */
  authoredAt?: string | number;
}

/** A branch or tag. */
export interface ArtifactsRef {
  name: string;
  hash: string;
}

/** Branches and tags. The SDK's `ArtifactRefs` fits. */
export interface ArtifactsRefs {
  /** The branch git `HEAD` points to. `null` for an empty repository. */
  defaultBranch: string | null;
  branches: ArtifactsRef[];
  tags: ArtifactsRef[];
}

export type ArtifactsTreeEntryType =
  | "tree"
  | "blob"
  | "symlink"
  | "gitlink"
  | "exec";

/** One entry of a folder. The SDK's `ArtifactTreeEntry` fits. */
export interface ArtifactsTreeEntry {
  name: string;
  type: ArtifactsTreeEntryType;
  hash?: string;
  mode?: string;
}

/** A file's contents. The SDK's `ArtifactFileResult` fits. */
export interface ArtifactsFile {
  /** Path from the repository root. */
  path: string;
  /** Decoded UTF-8 text. Empty for binary files. */
  file: { contents: string };
  isBinary?: boolean;
  /** Bytes. */
  size?: number;
  lineCount?: number;
  /**
   * Where the raw bytes can be fetched, for image previews and Download.
   * Without it, text files download as their decoded text, and binary files
   * and images show a note instead of a preview or Download.
   */
  url?: string;
}

/** A file a commit touched. The SDK's `ArtifactDiffFile` fits; the block never reads its patch. */
export interface ArtifactsChangedFile {
  path: string;
  oldPath?: string;
  status: "added" | "modified" | "deleted" | "renamed";
}

/**
 * One commit and, when known, the files it touched. The SDK's
 * `ArtifactCommitDiff` fits, or pass `{ commit }` alone.
 */
export interface ArtifactsCommitDetail {
  commit: ArtifactsCommit;
  /** The first parent. Its hash is also in `commit.parents`. */
  parent?: { hash: string } | null;
  /** Files the commit touched, listed by path. Leave it out to show none. */
  files?: ArtifactsChangedFile[];
  /** More files changed than `files` lists. */
  truncated?: boolean;
  /** How many changed files `files` leaves out, when known. */
  omittedFiles?: number;
  /** The parent is not stored (a shallow import), so `files` lists every file as added. */
  parentMissing?: boolean;
}

export type ArtifactsTokenScope = "read" | "write";

/** A repository token's metadata. The SDK's `ArtifactToken` fits. */
export interface ArtifactsToken {
  id: string;
  scope: ArtifactsTokenScope;
  state: "active" | "expired" | "revoked";
  /** ISO 8601. */
  created_at: string;
  /** ISO 8601. */
  expires_at: string;
}

/** A token just minted. The SDK's `CreateTokenResult` fits. */
export interface ArtifactsNewToken {
  /** Put into the copied clone command's one-off header; never shown on screen. */
  plaintext: string;
  scope: ArtifactsTokenScope;
  /** ISO 8601. */
  expires_at: string;
}

/** The repository tabs. */
export type ArtifactsTab = "files" | "commits" | "tokens";

/**
 * A place in the block: a repository and where in it
 * (`ArtifactsRepoLocation`), the create form (`{ view: "create" }`), or
 * `null` for the repository list, which shows every namespace.
 */
export type ArtifactsLocation = ArtifactsRepoLocation | ArtifactsCreateLocation;

/** The create form, as a place you can link to. */
export interface ArtifactsCreateLocation {
  view: "create";
  /** Start on Import instead of Empty. */
  mode?: "empty" | "import";
  /** With several namespaces: the one to create in. */
  namespace?: string;
  /** Always empty, so `location?.repo` reads without narrowing. */
  repo?: undefined;
}

/** A repository and where in it. Everything but `repo` is optional. */
export interface ArtifactsRepoLocation {
  /** Leave it out; it tells a repository from the create form. */
  view?: "repo";
  /** With several namespaces: the repository's namespace. Filled in from the current one when left out. */
  namespace?: string;
  repo: string;
  /** Default `"files"`. */
  tab?: ArtifactsTab;
  /** Branch, tag or commit hash. Empty or left out for the default branch. */
  ref?: string;
  /** The open folder, from the repository root. Empty for the root. */
  path?: string;
  /** The open file, on the files tab. */
  file?: string | null;
  /**
   * Show the open file's Code instead of its Preview (`plain=1` in
   * `formatLocation`, as on GitHub). Only files with a Preview read it.
   */
  plain?: boolean;
  /** The open commit, on the commits tab. */
  commit?: string | null;
}

/** What the create form submits. */
export interface ArtifactsCreateRepoInput {
  /** `"import"` copies an existing HTTPS git remote. */
  mode: "empty" | "import";
  /** Where to create it: the root's namespace, or the one picked in the form. */
  namespace: string;
  name: string;
  description?: string;
  /** Import only. */
  url?: string;
  /** Import only. The remote's default branch when left out. */
  branch?: string;
}

/** The repository an action is about, for roots with several namespaces. */
export interface ArtifactsRepoTarget {
  namespace: string;
  repo: string;
}

/**
 * How the block shows a commit author, from `getAuthor` or `loadAuthors`.
 * Leave out what you don't know; the block fills it in.
 */
export interface ArtifactsAuthor {
  /** Display name. Defaults to the git name. */
  name?: string;
  /**
   * Photo URL (a data URL works). Initials show until it has loaded and stay
   * if it fails, so a slow or missing photo never moves the row. Loaded with
   * `referrerPolicy="no-referrer"`; your CSP's `img-src` must allow the host.
   */
  avatarUrl?: string;
  /**
   * Marks an agent or bot: an "agent" badge, and a robot unless `avatarUrl`
   * is set. Defaults to `true` for `[bot]` names and emails; pass `false` to
   * turn that off.
   */
  agent?: boolean;
  /** A profile page. The name becomes a link, through Kumo's `LinkProvider`. */
  href?: string;
}

/** What the clone menu shows for one repository. */
export interface ArtifactsCloneInput {
  repo: ArtifactsRepo;
  remote: string;
  namespace?: string;
  /**
   * A token minted when the user copies the token row. `defaultCloneCommands`
   * puts it in `git`'s one-off header and never puts it in `cli` or `agent`.
   */
  token?: ArtifactsNewToken;
}

/** The clone popover's commands and agent prompt. */
export interface ArtifactsCloneCommands {
  /** A `git clone` command. Called with `input.token` set when copying the token row. */
  git: string;
  /** A shell command that mints a token with the `cf` CLI, then clones. Never contains a token. */
  cli: string;
  /** A prompt for a coding agent. Never contains a token. */
  agent: string;
}

/**
 * Which files a preview is for. Names and extensions ignore case. When
 * several previews match, the most specific wins: a name, then the longest
 * extension (`geo.json` before `json`), then `test` alone. On a tie a
 * preview you add wins over a built-in.
 */
export interface ArtifactsPreviewMatch {
  /** Whole file names, such as `"Dockerfile"` or `"package.json"`. */
  names?: readonly string[];
  /** Extensions without the dot. A compound one such as `"geo.json"` is allowed. */
  extensions?: readonly string[];
  /**
   * A last check on the loaded file, such as sniffing its contents. With
   * `names` or `extensions` it must pass as well; alone, it is the least
   * specific match.
   */
  test?: (file: ArtifactsFile) => boolean;
}

/** What a preview's `render` gets. */
export interface ArtifactsPreviewInput {
  /** Path from the repository root. */
  path: string;
  /** The file's text. Empty for binary files. */
  text: string;
  /** Where the raw bytes are (`ArtifactsFile.url`), when the loader gave one. Fetch it for bytes. */
  url?: string;
  /** Bytes. */
  size: number;
  /** The loaded file, as the `file` prop gave it. */
  file: ArtifactsFile;
  /**
   * Where a link in the file points inside the repository, as written
   * (`../src/index.ts`, `docs/`). Render it with `<Artifacts.Link to={...}>`.
   * `null` for web links, anchors, other schemes and links that leave the
   * repository: render web links yourself, the rest as text.
   */
  linkTo: (href: string) => ArtifactsLocation | null;
}

/**
 * A Preview for some kind of file, shown next to its Code (`renderCode`).
 * Built-ins are in `ARTIFACTS_DEFAULT_PREVIEWS`; see `previews`.
 */
export interface ArtifactsPreview {
  /** Names the preview: its key in `previews`, and `data-preview` on the file view. */
  id: string;
  /** Which files it previews. */
  match: ArtifactsPreviewMatch;
  /**
   * What it reads. `"text"` (the default) skips binary files and asks before
   * previewing more than `maxBytes`. `"url"` needs `ArtifactsFile.url` and
   * is skipped without one, so the next match, or the code, shows instead.
   */
  needs?: "text" | "url";
  /** A file bigger than this many bytes asks before it renders. Default 1 MB for text, none for URLs. */
  maxBytes?: number;
  /** The switch's name for this view. Default `labels.preview`. */
  label?: string;
  /**
   * Renders the preview. It may suspend, such as a `React.lazy` component
   * that loads a heavy library: the block shows a loading state meanwhile,
   * and if it throws, a note with a switch back to the code.
   */
  render: (input: ArtifactsPreviewInput) => ReactNode;
}

/** The built-in previews' ids: the keys `previews` autocompletes. */
export type ArtifactsPreviewId =
  | "markdown"
  | "svg"
  | "image"
  | "csv"
  | "json"
  | "pdf"
  | "audio"
  | "video"
  | "html";

/**
 * One entry of `previews`. For a built-in: `false` turns it off, `true`
 * turns it on (for opt-in ones such as `html`), a render function replaces
 * how it draws, and an object is merged over it (`{ maxBytes }`). For a new
 * id: an object with `match` and `render`.
 */
export type ArtifactsPreviewSetting =
  | boolean
  | ArtifactsPreview["render"]
  | Partial<Omit<ArtifactsPreview, "id">>;

/** Previews by id, merged over `ARTIFACTS_DEFAULT_PREVIEWS`. See `previews`. */
export type ArtifactsPreviews = {
  [id in ArtifactsPreviewId]?: ArtifactsPreviewSetting;
} & { [id: string]: ArtifactsPreviewSetting | undefined };
