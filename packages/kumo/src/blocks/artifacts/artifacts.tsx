import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsLink,
  ArtifactsLoading,
  ArtifactsProvider,
  renderPart,
  useArtifacts,
  type ArtifactsProps,
} from "./artifacts-context";
import {
  ArtifactsAuthorLabel,
  ArtifactsAvatar,
  ArtifactsCommits,
  ArtifactsCommitView,
} from "./artifacts-commits";
import {
  ArtifactsFiles,
  ArtifactsFileView,
  ArtifactsFinder,
  ArtifactsMarkdown,
  ArtifactsPlainCode,
} from "./artifacts-files";
import {
  ArtifactsBranchSheet,
  ArtifactsBreadcrumbs,
  ArtifactsCloneButton,
  ArtifactsDeleteButton,
  ArtifactsForkButton,
  ArtifactsPathBar,
  ArtifactsRefPicker,
  ArtifactsRepoBrowser,
  ArtifactsRepoContent,
  ArtifactsRepoHeader,
  ArtifactsRepoMenu,
  ArtifactsRepoTabs,
} from "./artifacts-repo-browser";
import { ArtifactsFileSheet, ArtifactsFileTree } from "./artifacts-file-tree";
import { ArtifactsCreateRepo, ArtifactsRepoList } from "./artifacts-repo-list";
import { ArtifactsTokens } from "./artifacts-tokens";

/** The default layout, after the reference's `Artifacts`: the list, the create form, or one repository. */
function DefaultLayout() {
  const { location, creating, namespace } = useArtifacts();
  if (location) {
    // A fresh browser per repo, so nothing local leaks between repos.
    return (
      <ArtifactsRepoBrowser key={`${location.namespace}/${location.repo}`} />
    );
  }
  // Per namespace too: a filter typed for one doesn't carry to the next.
  return creating ? (
    <ArtifactsCreateRepo />
  ) : (
    <ArtifactsRepoList key={namespace ?? ""} />
  );
}

function RootElement({
  className,
  render,
  children,
}: Pick<ArtifactsProps, "className" | "render" | "children">) {
  const { location, creating } = useArtifacts();
  const view = location ? "repo" : creating ? "create" : "list";
  const state = { view, tab: location?.tab } as const;
  return renderPart("div", {
    render,
    className,
    baseClassName: "w-full min-w-0 text-sm text-kumo-default",
    state,
    props: {
      "data-artifacts-root": "",
      "data-view": view,
      "data-tab": location?.tab,
      children: children ?? <DefaultLayout />,
    },
  });
}

function ArtifactsRoot({
  className,
  render,
  children,
  ...props
}: ArtifactsProps) {
  return (
    <ArtifactsProvider props={{ className, render, children, ...props }}>
      <RootElement className={className} render={render}>
        {children}
      </RootElement>
    </ArtifactsProvider>
  );
}
ArtifactsRoot.displayName = "Artifacts";

/**
 * A repository browser for Cloudflare Artifacts: list repositories, create
 * or import one, then browse its files, read its history and clone it.
 * Data comes in as props: a resource (most SDK hook results fit) or an
 * async loader. Navigation is controlled or uncontrolled and works with any
 * router through `getHref` and Kumo's `LinkProvider`.
 *
 * Render it alone for the whole browser, or put its parts in your own layout.
 *
 * @example
 * ```tsx
 * <Artifacts
 *   repos={() => api.listRepos()}
 *   repo={({ repo }) => api.getRepo(repo)}
 *   tree={({ repo, ref, path }) => api.tree(repo, ref, path)}
 *   file={({ repo, ref, path }) => api.file(repo, ref, path)}
 *   commits={({ repo, ref, offset }) => api.commits(repo, ref, offset)}
 * />
 * ```
 */
export const Artifacts = Object.assign(ArtifactsRoot, {
  Root: ArtifactsRoot,
  // Repository list
  RepoList: ArtifactsRepoList,
  CreateRepo: ArtifactsCreateRepo,
  // One repository
  RepoBrowser: ArtifactsRepoBrowser,
  RepoContent: ArtifactsRepoContent,
  RepoHeader: ArtifactsRepoHeader,
  ForkButton: ArtifactsForkButton,
  DeleteButton: ArtifactsDeleteButton,
  RepoMenu: ArtifactsRepoMenu,
  CloneButton: ArtifactsCloneButton,
  RepoTabs: ArtifactsRepoTabs,
  PathBar: ArtifactsPathBar,
  Breadcrumbs: ArtifactsBreadcrumbs,
  RefPicker: ArtifactsRefPicker,
  BranchSheet: ArtifactsBranchSheet,
  // Files
  Files: ArtifactsFiles,
  FileView: ArtifactsFileView,
  Finder: ArtifactsFinder,
  FileTree: ArtifactsFileTree,
  FileSheet: ArtifactsFileSheet,
  Markdown: ArtifactsMarkdown,
  PlainCode: ArtifactsPlainCode,
  // Commits
  Commits: ArtifactsCommits,
  CommitView: ArtifactsCommitView,
  Avatar: ArtifactsAvatar,
  AuthorLabel: ArtifactsAuthorLabel,
  // Tokens
  Tokens: ArtifactsTokens,
  // Building blocks
  Link: ArtifactsLink,
  Loading: ArtifactsLoading,
  Error: ArtifactsErrorBanner,
  Empty: ArtifactsEmpty,
});

export { useArtifacts, useLabels, useNeed } from "./artifacts-context";
export type {
  ArtifactsProps,
  ArtifactsContextValue,
  ArtifactsDataName,
  ArtifactsData,
  ArtifactsListData,
  ArtifactsLoader,
  ArtifactsListLoader,
  ArtifactsRepoArgs,
  ArtifactsRefArgs,
  ArtifactsPathArgs,
  ArtifactsCommitArgs,
  ArtifactsAuthorsArgs,
  ArtifactsPageArgs,
  ArtifactsReposArgs,
  ArtifactsNavigateDetails,
  ArtifactsRenderCodeInput,
  ArtifactsPreview,
  ArtifactsPreviewInput,
  ArtifactsPreviewMatch,
  ArtifactsPreviewId,
  ArtifactsPreviews,
  ArtifactsPreviewSetting,
  ArtifactsRootState,
  ArtifactsLinkProps,
  ArtifactsStatus,
  PartClassName,
  PartRender,
  PartProps,
} from "./artifacts-context";
export type * from "./artifacts-types";
export { ARTIFACTS_DEFAULT_PREVIEWS } from "./artifacts-previews";
export {
  ARTIFACTS_DEFAULT_LABELS,
  type ArtifactsLabels,
} from "./artifacts-labels";
export {
  defaultCloneCommands,
  findPaths,
  findPreview,
  findReadme,
  formatLocation,
  httpsRemote,
  isCreateLocation,
  parseLocation,
  resolveLocation,
  sameLocation,
  type ArtifactsResolvedLocation,
} from "./artifacts-utils";
