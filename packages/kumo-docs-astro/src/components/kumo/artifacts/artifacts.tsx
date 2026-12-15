import type { ReactNode } from "react";
import { cn } from "@cloudflare/kumo";
import { ArtifactsProvider, useArtifactsView } from "./artifacts-context";
import { DiffView } from "./artifacts-diff";
import { ArtifactsRepoBrowser } from "./artifacts-repo-browser";
import { ArtifactsRepoList } from "./artifacts-repo-list";
import type { ArtifactsProps } from "./artifacts-types";

/** Browse repositories with a set of async loaders. Supply action callbacks to enable writes. */
export function Artifacts(props: ArtifactsProps) {
  const block = (
    <ArtifactsProvider props={props}>
      <ArtifactsLayout />
    </ArtifactsProvider>
  );
  // Without `renderDiff`, an outer `DiffView` provider still applies.
  return props.renderDiff ? (
    <DiffView.Provider value={props.renderDiff}>{block}</DiffView.Provider>
  ) : (
    block
  );
}

/** Edit the repository layout here without losing the list and create routes. */
export function ArtifactsLayout({ repository }: { repository?: ReactNode }) {
  const { props, location, creating, namespace, hasFileSidebar } =
    useArtifactsView();
  return (
    <div
      data-artifacts-root=""
      data-view={location ? "repo" : creating ? "create" : "list"}
      data-tab={location?.tab}
      className={cn(
        "@container/artifacts w-full min-w-0 text-sm text-kumo-default",
        !repository && hasFileSidebar && "h-full",
        props.className,
      )}
    >
      {location ? (
        (repository ?? <ArtifactsRepoBrowser />)
      ) : (
        <ArtifactsRepoList key={namespace} />
      )}
    </div>
  );
}

export type * from "./artifacts-types";
export { formatLocation, parseLocation } from "./artifacts-utils";
export {
  ArtifactsCompare,
  type ArtifactsCompareProps,
} from "./artifacts-compare";
export {
  ArtifactsDiff,
  ArtifactsDiffBrowser,
  ArtifactsDiffList,
  DiffView,
  type ArtifactsDiffListHandle,
  type ArtifactsDiffListProps,
  type ArtifactsDiffProps,
} from "./artifacts-diff";
