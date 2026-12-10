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
  read_only?: boolean;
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
   * Without it, Download saves `file.contents` and images show as binary.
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
  /** Shown once, in the clone command. */
  plaintext: string;
  scope: ArtifactsTokenScope;
  /** ISO 8601. */
  expires_at: string;
}

/** The repository tabs. */
export type ArtifactsTab = "files" | "commits" | "tokens";

/**
 * A place in the block: a repository and where in it. `null` is the
 * repository list. Everything but `repo` is optional.
 */
export interface ArtifactsLocation {
  repo: string;
  /** Default `"files"`. */
  tab?: ArtifactsTab;
  /** Branch, tag or commit hash. Empty or left out for the default branch. */
  ref?: string;
  /** The open folder, from the repository root. Empty for the root. */
  path?: string;
  /** The open file, on the files tab. */
  file?: string | null;
  /** The open commit, on the commits tab. */
  commit?: string | null;
}

/** What the create form submits. */
export interface ArtifactsCreateRepoInput {
  /** `"import"` copies an existing HTTPS git remote. */
  mode: "empty" | "import";
  name: string;
  description?: string;
  readOnly: boolean;
  /** Import only. */
  url?: string;
  /** Import only. The remote's default branch when left out. */
  branch?: string;
}

/** How the block shows a commit author. */
export interface ArtifactsAuthor {
  /** Display name. Defaults to the git name. */
  name?: string;
  /** Photo URL. Without one, the avatar shows initials. */
  avatarUrl?: string;
  /** Marks an agent or bot: a robot avatar and an "agent" badge. */
  agent?: boolean;
}

/** What the clone menu shows for one repository. */
export interface ArtifactsCloneInput {
  repo: ArtifactsRepo;
  remote: string;
  namespace?: string;
  /** A token minted from the menu, or `undefined` to use `$ARTIFACTS_TOKEN`. */
  token?: ArtifactsNewToken;
}

/** The three clone tabs' text. */
export interface ArtifactsCloneCommands {
  /** A `git clone` command. */
  git: string;
  /** A shell command that mints a token with the `cf` CLI, then clones. */
  cli: string;
  /** A prompt for a coding agent. Never contains a token. */
  agent: string;
}
