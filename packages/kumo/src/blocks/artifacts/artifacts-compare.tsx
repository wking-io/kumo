import {
  ArrowLeftIcon,
  ArrowsLeftRightIcon,
  GitDiffIcon,
} from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { Badge } from "../../components/badge";
import { Button } from "../../components/button";
import { Tabs } from "../../components/tabs";
import { cn } from "../../utils/cn";
import { ArtifactsCommitRow } from "./artifacts-commits";
import {
  useArrivalFocus,
  useArtifactsCompare,
  useArtifactsView,
} from "./artifacts-context";
import { ArtifactsDiffBrowser } from "./artifacts-diff";
import { ArtifactsRefPicker } from "./artifacts-repo-browser";
import {
  ArtifactsEmpty,
  ArtifactsSkeletonRows,
  ArtifactsSkeletonShape,
  ArtifactsSkeletonText,
  LIST_CLASSES,
  resourceState,
  ROW_CLASSES,
  SKELETON_WIDTHS,
  staleError,
  statusOf,
} from "./artifacts-shared";
import type { ArtifactsError } from "./artifacts-types";

/**
 * What the SDK's `compare` rejects with when there is nothing to compare,
 * such as in a repository with no commits: an empty state, not an error.
 */
function isNothingToCompare(error: ArtifactsError) {
  return (
    error.code === "NOT_FOUND" ||
    error.code === 404 ||
    /nothing to compare/i.test(error.message)
  );
}

function CompareSkeleton() {
  return (
    <div className="p-4">
      <ArtifactsSkeletonText size="sm" width={100} className="mb-3 w-48" />
      <ArtifactsSkeletonRows
        count={4}
        row={(index) => (
          <div className={ROW_CLASSES}>
            <ArtifactsSkeletonShape
              className="size-4 rounded-sm"
              delay={index * 0.08}
            />
            <ArtifactsSkeletonText
              width={SKELETON_WIDTHS[index]!}
              delay={index * 0.08}
              className="flex-1"
            />
          </div>
        )}
      />
    </div>
  );
}

/** A tab's count. `more` when limits left out an unknown number. */
function CountBadge({
  count,
  more = false,
}: {
  count: number;
  more?: boolean;
}) {
  return (
    <Badge variant="secondary">
      {count.toLocaleString("en-US")}
      {more && "+"}
    </Badge>
  );
}

export type ArtifactsCompareProps = { className?: string };

/**
 * Compare two branches, tags or commits: a base and compare picker, Swap,
 * and "Since they diverged" (`base...head`, with the commits only on the
 * compare side) or "Direct" (`base..head`). The changes show as diffs with
 * a file list beside them on wide screens. Reads `compare`.
 */
export function ArtifactsCompare({ className }: ArtifactsCompareProps) {
  const { location, labels, navigate, repoState } = useArtifactsView();
  const compare = useArtifactsCompare();
  const [view, setView] = useState<"files" | "commits">("files");
  const status = statusOf(compare);
  const focus = useArrivalFocus(status !== "loading" || !compare);
  if (location?.tab !== "compare") return null;
  const base = location.base ?? "";
  const head = location.head ?? "";
  const mode = location.compareMode ?? "branch";
  const go = (
    next: Partial<{ base: string; head: string; compareMode: typeof mode }>,
  ) =>
    navigate(
      {
        repo: location.repo,
        ref: location.ref,
        tab: "compare",
        base,
        head,
        compareMode: mode,
        ...next,
      },
      { focus: false },
    );

  const empty = (description: string) => (
    <ArtifactsEmpty
      icon={<GitDiffIcon size={32} aria-hidden />}
      title={labels.compareEmpty}
      description={description}
    />
  );

  const data = compare?.data;
  let body: ReactNode;
  if (repoState.isEmptyRepo) body = empty(labels.compareNothingHint);
  else if (!compare) body = empty(labels.compareEmptyHint);
  else if (!data && compare.error && isNothingToCompare(compare.error)) {
    body = empty(labels.compareNothingHint);
  } else if (!data) {
    body = resourceState(compare, {
      title: labels.compareFailed,
      skeleton: <CompareSkeleton />,
    });
  } else {
    const commits = mode === "branch" ? data.commits : undefined;
    if (!data.files.length && !commits?.length && !data.truncated) {
      body = empty(labels.compareEmptyHint);
    } else {
      const shown = commits && view === "commits" ? "commits" : "files";
      body = (
        <>
          {staleError(compare, labels.compareFailed)}
          {commits && (
            <Tabs
              variant="underline"
              size="sm"
              aria-label={labels.compareViews}
              listClassName="h-9.5 px-3 pt-2"
              className="border-b border-kumo-hairline"
              value={shown}
              onValueChange={(value) =>
                setView(value === "commits" ? "commits" : "files")
              }
              tabs={[
                {
                  value: "files",
                  className: "text-kumo-default",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      {labels.compareFiles}
                      <CountBadge
                        count={data.files.length + (data.omittedFiles ?? 0)}
                        more={Boolean(data.truncated && !data.omittedFiles)}
                      />
                    </span>
                  ),
                },
                {
                  value: "commits",
                  className: "text-kumo-default",
                  label: (
                    <span className="inline-flex items-center gap-1.5">
                      {labels.compareCommits}
                      <CountBadge count={commits.length} />
                    </span>
                  ),
                },
              ]}
            />
          )}
          {shown === "commits" && commits ? (
            <section aria-label={labels.commitsAhead(commits.length)}>
              <ul className={LIST_CLASSES} data-artifacts-rows="">
                {commits.map((commit) => (
                  <li key={commit.hash}>
                    <ArtifactsCommitRow commit={commit} />
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section aria-label={labels.changedFiles}>
              <ArtifactsDiffBrowser
                files={data.files}
                stats={data.stats}
                truncated={data.truncated}
                omittedFiles={data.omittedFiles}
                className="p-4"
              />
            </section>
          )}
        </>
      );
    }
  }

  return (
    <div
      {...focus}
      data-artifacts-part="compare"
      data-status={repoState.isEmptyRepo || !compare ? "empty" : status}
      data-compare-mode={mode}
      className={cn("text-pretty outline-none", className)}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-kumo-hairline px-4 py-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden className="text-xs text-kumo-subtle">
            {labels.compareBase}
          </span>
          <ArtifactsRefPicker
            label={labels.compareBase}
            value={base}
            onValueChange={(ref) => go({ base: ref })}
          />
        </span>
        <ArrowLeftIcon
          aria-hidden
          className="size-3.5 shrink-0 text-kumo-subtle @max-[640px]/artifacts:hidden"
        />
        <span className="flex min-w-0 items-center gap-1.5">
          <span aria-hidden className="text-xs text-kumo-subtle">
            {labels.compareHead}
          </span>
          <ArtifactsRefPicker
            label={labels.compareHead}
            value={head}
            onValueChange={(ref) => go({ head: ref })}
          />
        </span>
        <Button
          size="sm"
          shape="square"
          variant="ghost"
          icon={<ArrowsLeftRightIcon />}
          aria-label={labels.compareSwap}
          title={labels.compareSwap}
          disabled={base === head}
          onClick={() => go({ base: head, head: base })}
        />
        <span className="ml-auto">
          <Tabs
            variant="segmented"
            size="sm"
            aria-label={labels.compareModeLabel}
            value={mode}
            onValueChange={(value) =>
              go({ compareMode: value === "commit" ? "commit" : "branch" })
            }
            tabs={[
              {
                value: "branch",
                label: labels.compareModeBranch,
                className: "text-kumo-default",
              },
              {
                value: "commit",
                label: labels.compareModeCommit,
                className: "text-kumo-default",
              },
            ]}
          />
        </span>
      </div>
      {body}
    </div>
  );
}
