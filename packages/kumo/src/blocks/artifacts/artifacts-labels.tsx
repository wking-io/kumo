import { shortTimeAgo, timeAgo } from "./artifacts-utils";

/**
 * Every piece of copy the block shows. Functions get the values to put in
 * the text; `timeAgo` gets Unix milliseconds.
 */
export interface ArtifactsLabels {
  // Shared
  loading: string;
  somethingWentWrong: string;
  notAvailable: string;
  notAvailableHint: string;
  tryAgain: string;
  loadMore: string;
  timeAgo: (ms: number) => string;
  /** Compact relative time for tight slots like the path bar's commit chip. */
  shortTimeAgo: (ms: number) => string;
  // Repository list
  repositories: string;
  newRepository: string;
  filterRepositories: string;
  filterLoadedRepositories: string;
  /** The filter's placeholder with several namespaces: it matches them too. */
  filterByNameOrNamespace: string;
  loadRepositoriesFailed: string;
  loadMoreRepositoriesFailed: string;
  noRepositories: string;
  noRepositoriesCanCreate: string;
  noRepositoriesHint: string;
  noRepositoryMatches: (query: string) => string;
  pushed: (ago: string) => string;
  noPushes: string;
  // Create form
  howToStart: string;
  startEmpty: string;
  startImport: string;
  sourceUrl: string;
  sourceUrlRule: string;
  branch: string;
  branchPlaceholder: string;
  name: string;
  nameRule: string;
  description: string;
  cancel: string;
  createRepository: string;
  importRepository: string;
  createFailed: string;
  importFailed: string;
  // Repository header and actions
  switchRepository: string;
  allRepositories: string;
  /** With several namespaces: the create form's field, and what screen readers hear before a row's namespace. */
  namespace: string;
  repositoryCrumbs: string;
  backToRepositories: string;
  openFailed: (repo: string) => string;
  fork: string;
  forkTitle: (repo: string) => string;
  forkName: string;
  forkRepository: string;
  forkFailed: string;
  delete: string;
  repositoryActions: string;
  close: string;
  copyToClipboard: (name: string) => string;
  deleteLabel: (repo: string) => string;
  deleteTitle: (repo: string) => string;
  deleteDescription: string;
  deleteConfirmLabel: (repo: string) => string;
  keepRepository: string;
  deleteRepository: string;
  deleteFailed: string;
  showMore: string;
  showLess: string;
  // Clone menu
  clone: string;
  cloneTitle: (repo: string) => string;
  cloneDescription: string;
  copyCloneCommand: string;
  noRemote: string;
  noRemoteDescription: string;
  gitUrl: string;
  tokenFailed: string;
  copyRow: (name: string) => string;
  copied: string;
  copiedUntil: (time: string) => string;
  // Tabs and path bar
  repositoryTabs: string;
  files: string;
  commits: string;
  tokens: string;
  path: string;
  findFile: string;
  branchOrTag: string;
  branches: string;
  tags: string;
  commitRef: string;
  goTo: string;
  goToRef: (ref: string) => string;
  findRef: string;
  noRefMatches: string;
  refsFailed: string;
  /** Phones: the branch button's name, and the sheet it opens. `defaultBranch` also marks it in the ref picker. */
  refButton: (ref: string) => string;
  switchBranch: string;
  defaultBranch: string;
  /** Phones: the file button's name, which also shows the open path. Recent files head the file sheet and Find a file. */
  filesButton: (path: string) => string;
  fileSheetDescription: (ref: string, count: number) => string;
  recentFiles: string;
  /** Tooltip for the compact head-commit chip on the path bar. */
  latestCommitOn: (ref: string, message: string) => string;
  // Files
  listFilesFailed: string;
  openFolderFailed: (path: string) => string;
  emptyRepository: string;
  emptyRepositoryHint: string;
  emptyFolder: string;
  submodule: string;
  symlink: string;
  // File view
  openFileFailed: (name: string) => string;
  lines: (count: number) => string;
  view: string;
  preview: string;
  code: string;
  copyPath: string;
  download: string;
  contentsOf: (name: string) => string;
  binaryFile: string;
  binaryFileHint: string;
  binaryNoDownload: string;
  showingLines: (shown: number, total: number) => string;
  /** Under a CSV or TSV table capped at its first rows. */
  showingRows: (shown: number, total: number) => string;
  /** After a folded JSON object or array. */
  jsonEntries: (count: number, list: boolean) => string;
  moreJsonEntries: (count: number) => string;
  showAll: string;
  tooLargeToPreview: (size: string) => string;
  showAnyway: string;
  loadingPreview: string;
  previewFailed: string;
  showCode: string;
  readmeFailed: (name: string) => string;
  showAllEntries: (count: number) => string;
  image: string;
  noMessage: string;
  // Finder
  findFileByName: string;
  cancelSearch: string;
  readFileListFailed: string;
  readingFileList: string;
  fileCount: (count: number) => string;
  /** A folder too big for the file tree: how many entries it leaves out. */
  moreEntries: (count: number) => string;
  noFileMatches: (query: string) => string;
  // Commits
  loadCommitsFailed: string;
  loadMoreCommitsFailed: string;
  noCommits: string;
  noCommitsHint: string;
  committed: (ago: string) => string;
  browseFiles: string;
  browseFilesAt: (hash: string) => string;
  agent: string;
  // One commit
  allCommits: string;
  loadCommitFailed: string;
  commitNotLoaded: string;
  commitNotLoadedHint: string;
  parentMissing: string;
  omittedFiles: (count: number) => string;
  parent: string;
  firstCommit: string;
  filesChanged: (count: number, more: boolean) => string;
  noFilesChanged: string;
  tooManyFiles: string;
  fileStatus: {
    added: string;
    modified: string;
    deleted: string;
    renamed: string;
  };
  // Tokens
  loadTokensFailed: string;
  noTokens: string;
  noActiveTokens: string;
  noTokensHint: string;
  tokenScope: (scope: "read" | "write") => string;
  tokenState: { active: string; expired: string; revoked: string };
  created: (ago: string) => string;
  expires: (date: string) => string;
  expired: (ago: string) => string;
  revoke: string;
  revokeToken: string;
  keep: string;
  revokeFailed: string;
  showInactive: (count: number) => string;
  hideInactive: (count: number) => string;
}

/**
 * Every piece of copy the block shows. Pass any of them to the root's
 * `labels` to translate or reword them; the rest keep these defaults.
 */
export const ARTIFACTS_DEFAULT_LABELS: ArtifactsLabels = {
  // Shared
  loading: "Loading…",
  somethingWentWrong: "Something went wrong.",
  notAvailable: "Not available here",
  notAvailableHint: "This view has no data source in this app.",
  tryAgain: "Try again",
  loadMore: "Load more",
  /** How long ago a time (Unix milliseconds) was. */
  timeAgo: (ms: number): string => timeAgo(ms / 1000),
  shortTimeAgo: (ms: number): string => shortTimeAgo(ms / 1000),

  // Repository list
  repositories: "Repositories",
  newRepository: "New repository",
  filterRepositories: "Filter repositories",
  filterLoadedRepositories: "Filter loaded repositories",
  filterByNameOrNamespace: "Filter by name or namespace",
  loadRepositoriesFailed: "Couldn't load repositories",
  loadMoreRepositoriesFailed: "Couldn't load more repositories",
  noRepositories: "No repositories yet",
  noRepositoriesCanCreate: "Create one, or import an existing git repository.",
  noRepositoriesHint:
    "Repositories created in this namespace will show up here.",
  noRepositoryMatches: (query: string) => `No repositories match “${query}”`,
  pushed: (ago: string) => `Pushed ${ago}`,
  noPushes: "No pushes yet",

  // Create form
  howToStart: "How to start",
  startEmpty: "Empty",
  startImport: "Import",
  sourceUrl: "Source URL",
  sourceUrlRule: "Use an HTTPS git URL.",
  branch: "Branch",
  branchPlaceholder: "The remote's default branch",
  name: "Name",
  nameRule:
    "Start with a letter or number. Then letters, numbers, dots, hyphens and underscores.",
  description: "Description",
  cancel: "Cancel",
  createRepository: "Create repository",
  importRepository: "Import repository",
  createFailed: "Couldn't create the repository",
  importFailed: "Couldn't import the repository",

  // Repository header and actions
  switchRepository: "Switch repository",
  allRepositories: "All repositories",
  namespace: "Namespace",
  repositoryCrumbs: "Repository",
  backToRepositories: "Back to repositories",
  openFailed: (repo: string) => `Couldn't open ${repo}`,
  fork: "Fork",
  forkTitle: (repo: string) => `Fork ${repo}`,
  forkName: "Name for the fork",
  forkRepository: "Fork repository",
  forkFailed: "Couldn't fork",
  delete: "Delete",
  repositoryActions: "Repository actions",
  close: "Close",
  copyToClipboard: (name: string) => `Copy ${name} to clipboard`,
  deleteLabel: (repo: string) => `Delete ${repo}`,
  deleteTitle: (repo: string) => `Delete ${repo}`,
  deleteDescription:
    "This action cannot be undone. This will permanently delete the repository and all of its tokens.",
  deleteConfirmLabel: (repo: string) => `Type ${repo} to confirm deletion`,
  keepRepository: "Keep repository",
  deleteRepository: "Delete repository",
  deleteFailed: "Couldn't delete",
  showMore: "Show more",
  showLess: "Show less",

  // Clone menu
  clone: "Clone",
  cloneTitle: (repo: string) => `Clone ${repo}`,
  cloneDescription: "Mints a 1-hour token on copy. Never shown.",
  copyCloneCommand: "Copy clone command",
  noRemote: "No remote",
  noRemoteDescription:
    "This repository has no git remote URL, so there is nothing to clone.",
  gitUrl: "Git URL",
  tokenFailed: "Couldn't mint a token. Try again or copy the URL below.",
  copyRow: (name: string) => `Copy ${name}`,
  copied: "Copied",
  copiedUntil: (time: string) => `Copied · works until ${time}`,

  // Tabs and path bar
  repositoryTabs: "Repository",
  files: "Files",
  commits: "Commits",
  tokens: "Tokens",
  path: "Path",
  findFile: "Find a file",
  branchOrTag: "Branch or tag",
  branches: "Branches",
  tags: "Tags",
  commitRef: "Commit",
  goTo: "Go to",
  goToRef: (ref: string) => `Go to ${ref}`,
  findRef: "Find a branch, tag or commit",
  noRefMatches: "No branches or tags match",
  refsFailed: "Couldn't load branches and tags.",
  refButton: (ref: string) => `Branch or tag: ${ref}`,
  switchBranch: "Switch branch",
  defaultBranch: "Default",
  filesButton: (path: string) => `Files: ${path}`,
  fileSheetDescription: (ref: string, count: number) =>
    `${ref} · ${count.toLocaleString("en-US")} file${count === 1 ? "" : "s"}`,
  recentFiles: "Recent",
  latestCommitOn: (ref: string, message: string) =>
    `Latest on ${ref} · ${message}`,

  // Files
  listFilesFailed: "Couldn't list the files",
  openFolderFailed: (path: string) => `Couldn't open ${path}`,
  emptyRepository: "This repository is empty",
  emptyRepositoryHint:
    "Use Clone to get its remote and a token, then push your first commit.",
  emptyFolder: "This folder is empty",
  submodule: "Submodule",
  symlink: "Symlink",

  // File view
  openFileFailed: (name: string) => `Couldn't open ${name}`,
  lines: (count: number) => `${count} line${count === 1 ? "" : "s"}`,
  view: "View",
  preview: "Preview",
  code: "Code",
  copyPath: "Copy path",
  download: "Download",
  contentsOf: (name: string) => `Contents of ${name}`,
  binaryFile: "This is a binary file",
  binaryFileHint: "Download it to view the contents.",
  binaryNoDownload: "It can't be shown here.",
  showingRows: (shown: number, total: number) =>
    `Showing the first ${shown.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} rows`,
  jsonEntries: (count: number, list: boolean) =>
    `${count.toLocaleString("en-US")} ${list ? (count === 1 ? "item" : "items") : count === 1 ? "key" : "keys"}`,
  moreJsonEntries: (count: number) => `${count.toLocaleString("en-US")} more`,
  showingLines: (shown: number, total: number) =>
    `Showing the first ${shown.toLocaleString()} of ${total.toLocaleString()} lines.`,
  showAll: "Show all",
  tooLargeToPreview: (size: string) =>
    `This file is too large to preview (${size}).`,
  showAnyway: "Show anyway",
  loadingPreview: "Loading preview…",
  previewFailed: "This file can't be previewed",
  showCode: "Show code",
  readmeFailed: (name: string) => `Couldn't load ${name}`,
  showAllEntries: (count: number) => `Show all ${count.toLocaleString()}`,
  image: "Image",
  noMessage: "(no message)",

  // Finder
  findFileByName: "Find a file by name",
  cancelSearch: "Cancel search",
  readFileListFailed: "Couldn't read the file list",
  readingFileList: "Reading the file list…",
  moreEntries: (count: number) =>
    `${count.toLocaleString("en-US")} more; use Find a file`,
  fileCount: (count: number) =>
    `${count} file${count === 1 ? "" : "s"}. Type part of a name.`,
  noFileMatches: (query: string) => `No file matches “${query}”`,

  // Commits
  loadCommitsFailed: "Couldn't load the history",
  loadMoreCommitsFailed: "Couldn't load older commits",
  noCommits: "No commits yet",
  noCommitsHint: "Nothing has been pushed to this branch.",
  committed: (ago: string) => `committed ${ago}`,
  browseFiles: "Browse files",
  browseFilesAt: (hash: string) => `Browse files at ${hash}`,
  agent: "agent",

  // One commit
  allCommits: "All commits",
  loadCommitFailed: "Couldn't load this commit",
  commitNotLoaded: "This commit isn't in the loaded history",
  commitNotLoadedHint: "Go back to the history and load more to find it.",
  parentMissing: "parent not stored (shallow import)",
  omittedFiles: (count: number) =>
    `${count.toLocaleString()} more file${count === 1 ? "" : "s"} not shown.`,
  parent: "parent",
  firstCommit: "first commit",
  filesChanged: (count: number, more: boolean) =>
    `${more ? "More than " : ""}${count} file${count === 1 ? "" : "s"} changed`,
  noFilesChanged: "This commit changed no files.",
  tooManyFiles:
    "This commit changed too many files to list them all. Clone the repository to see the rest.",
  fileStatus: {
    added: "Added",
    modified: "Modified",
    deleted: "Deleted",
    renamed: "Renamed",
  },

  // Tokens
  loadTokensFailed: "Couldn't load tokens",
  noTokens: "No tokens yet",
  noActiveTokens: "No active tokens",
  noTokensHint:
    "Tokens appear here once someone uses Clone, or one is minted for an agent.",
  tokenScope: (scope: "read" | "write") =>
    scope === "write" ? "Read-write" : "Read-only",
  tokenState: {
    active: "Active",
    expired: "Expired",
    revoked: "Revoked",
  },
  created: (ago: string) => `Created ${ago}`,
  expires: (date: string) => `Expires ${date}`,
  expired: (ago: string) => `Expired ${ago}`,
  revoke: "Revoke",
  revokeToken: "Revoke token",
  keep: "Keep",
  revokeFailed: "Couldn't revoke the token",
  showInactive: (count: number) => `Show ${count} revoked or expired`,
  hideInactive: (count: number) => `Hide ${count} revoked or expired`,
};
