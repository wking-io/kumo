import { useArtifacts } from "./artifacts-context";
import type { ArtifactsLabels } from "./artifacts-labels";
import type {
  ArtifactsRef,
  ArtifactsRefs,
  ArtifactsRepo,
} from "./artifacts-types";
import { refLabel, shortHash } from "./artifacts-utils";

export type RefChoiceKind = "branch" | "tag" | "commit" | "goTo";

export interface RefChoice {
  /** Unique key within the picker list (e.g. `branch:main`, `tag:v1.0.0`). */
  key: string;
  /** Branch name, tag name, or commit hash to navigate to. */
  ref: string;
  /** Display text (shortened commit hash, ref name, or `Go to "…"`). */
  label: string;
  /** Secondary hint (e.g. `Default · abc1234`, `abc1234`). */
  hint?: string;
  kind: RefChoiceKind;
  /** True when this choice is the currently open ref. */
  current: boolean;
}

export interface RefChoiceGroup {
  kind: "branches" | "tags" | "commit" | "goTo";
  /** Group heading shown in both desktop `Combobox` and phone `LayerDialog`. */
  value: string;
  items: RefChoice[];
}

export type RefChoiceLabels = Pick<
  ArtifactsLabels,
  "branches" | "tags" | "commitRef" | "goTo" | "goToRef" | "defaultBranch"
>;

export interface RefChoicesInput {
  refs?: ArtifactsRefs | null;
  repo?: Pick<ArtifactsRepo, "default_branch"> | null;
  /** Current `location.ref` (`""` means the default branch). */
  ref?: string;
  query: string;
  labels: RefChoiceLabels;
}

export interface RefChoicesModel {
  defaultBranch: string;
  current: string;
  currentChoice: RefChoice;
  groups: RefChoiceGroup[];
}

/** Resolves the repository's default branch, falling back to `"main"`. */
export function resolveDefaultBranch(
  refs?: ArtifactsRefs | null,
  repo?: Pick<ArtifactsRepo, "default_branch"> | null,
): string {
  return refs?.defaultBranch || repo?.default_branch || "main";
}

/** Resolves the active ref name; `""` or `undefined` means the default branch. */
export function resolveCurrentRef(
  ref: string | undefined,
  refs?: ArtifactsRefs | null,
  repo?: Pick<ArtifactsRepo, "default_branch"> | null,
): string {
  return ref || resolveDefaultBranch(refs, repo);
}

/** Maps a chosen ref to `location.ref` (`""` represents the default branch). */
export function refForLocation(next: string, defaultBranch: string): string {
  return next === defaultBranch ? "" : next;
}

function hintForRef(
  ref: ArtifactsRef,
  isDefault: boolean,
  defaultLabel: string,
): string | undefined {
  const hash = ref.hash ? shortHash(ref.hash) : "";
  const hint = isDefault
    ? [defaultLabel, hash].filter(Boolean).join(" · ")
    : hash;
  return hint || undefined;
}

/**
 * Turns `refs`, `repo`, the current `location.ref`, and the typed `query` into
 * filtered groups, per-item commit-hash hints, and an arbitrary-ref `goTo`
 * choice. Shared by desktop `ArtifactsRefPicker` and phone `ArtifactsBranchSheet`.
 */
export function buildRefChoices({
  refs,
  repo,
  ref,
  query,
  labels,
}: RefChoicesInput): RefChoicesModel {
  const defaultBranch = resolveDefaultBranch(refs, repo);
  const current = resolveCurrentRef(ref, refs, repo);
  const branches: ArtifactsRef[] = refs?.branches.length
    ? refs.branches
    : [{ name: defaultBranch, hash: "" }];
  const tags: ArtifactsRef[] = refs?.tags ?? [];
  const known = new Set<string>(
    [...branches, ...tags].map((item) => item.name),
  );

  const typed = query.trim();
  const lower = typed.toLowerCase();
  const matches = (name: string) =>
    !lower || name.toLowerCase().includes(lower);

  const branchItems: RefChoice[] = branches
    .filter((item) => matches(item.name))
    .map((item) => ({
      key: `branch:${item.name}`,
      ref: item.name,
      label: refLabel(item.name),
      hint: hintForRef(item, item.name === defaultBranch, labels.defaultBranch),
      kind: "branch",
      current: item.name === current,
    }));

  const tagItems: RefChoice[] = tags
    .filter((item) => matches(item.name))
    .map((item) => ({
      key: `tag:${item.name}`,
      ref: item.name,
      label: refLabel(item.name),
      hint: hintForRef(item, false, labels.defaultBranch),
      kind: "tag",
      current: item.name === current,
    }));

  const groups: RefChoiceGroup[] = [];
  if (branchItems.length > 0) {
    groups.push({
      kind: "branches",
      value: labels.branches,
      items: branchItems,
    });
  }
  if (tagItems.length > 0) {
    groups.push({
      kind: "tags",
      value: labels.tags,
      items: tagItems,
    });
  }
  if (!known.has(current) && matches(current)) {
    groups.push({
      kind: "commit",
      value: labels.commitRef,
      items: [
        {
          key: `commit:${current}`,
          ref: current,
          label: refLabel(current),
          kind: "commit",
          current: true,
        },
      ],
    });
  }
  // Anything typed can be opened: a commit hash, or a ref not listed.
  if (typed && !known.has(typed) && typed !== current) {
    groups.push({
      kind: "goTo",
      value: labels.goTo,
      items: [
        {
          key: `goTo:${typed}`,
          ref: typed,
          label: labels.goToRef(refLabel(typed)),
          kind: "goTo",
          current: false,
        },
      ],
    });
  }

  const currentChoice: RefChoice = {
    key: `current:${current}`,
    ref: current,
    label: refLabel(current),
    kind: known.has(current) ? "branch" : "commit",
    current: true,
  };

  return { defaultBranch, current, currentChoice, groups };
}

/** The active ref name for the current location, with default-branch fallback. */
export function useCurrentRef(): string {
  const { location, props } = useArtifacts();
  return resolveCurrentRef(location?.ref, props.refs?.data, props.repo?.data);
}

/** Shared ref-choice state and navigation action for desktop and phone pickers. */
export function useRefChoices(query: string) {
  const { location, props, labels, navigate } = useArtifacts();
  const model = buildRefChoices({
    refs: props.refs?.data,
    repo: props.repo?.data,
    ref: location?.ref,
    query,
    labels,
  });

  const pick = (next: string): boolean => {
    if (!location || !next || next === model.current) return false;
    navigate(
      {
        repo: location.repo,
        tab: location.tab,
        ref: refForLocation(next, model.defaultBranch),
      },
      { focus: false },
    );
    return true;
  };

  return {
    ...model,
    pick,
    refsError: props.refs?.error,
    refetchRefs: props.refs?.refetch,
  };
}
