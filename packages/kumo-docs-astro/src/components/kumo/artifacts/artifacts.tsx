import type { ReactNode } from "react";
import { cn } from "@cloudflare/kumo";
import { ArtifactsProvider, useArtifactsView } from "./artifacts-context";
import { ArtifactsRepoBrowser } from "./artifacts-repo-browser";
import { ArtifactsCreateRepo, ArtifactsRepoList } from "./artifacts-repo-list";
import type { ArtifactsProps } from "./artifacts-types";

/** Browse repositories with a set of async loaders. Supply action callbacks to enable writes. */
export function Artifacts(props: ArtifactsProps) {
  return (
    <ArtifactsProvider props={props}>
      <ArtifactsLayout />
    </ArtifactsProvider>
  );
}

/** Edit the repository layout here without losing the list and create routes. */
export function ArtifactsLayout({ repository }: { repository?: ReactNode }) {
  const { props, location, creating, namespace } = useArtifactsView();
  return (
    <div
      data-artifacts-root=""
      data-view={location ? "repo" : creating ? "create" : "list"}
      data-tab={location?.tab}
      className={cn(
        "@container/artifacts w-full min-w-0 text-sm text-kumo-default",
        props.className,
      )}
    >
      {location ? (
        (repository ?? <ArtifactsRepoBrowser back={Boolean(props.repos)} />)
      ) : creating ? (
        <ArtifactsCreateRepo />
      ) : (
        <ArtifactsRepoList key={namespace} />
      )}
    </div>
  );
}

export type * from "./artifacts-types";
export { formatLocation, parseLocation } from "./artifacts-utils";
