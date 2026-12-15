# Artifacts SDK integration contract

```tsx
import { useArtifactsLoaders } from "@cloudflare/artifacts-sdk/react";
import { Artifacts } from "./components/kumo/artifacts/artifacts";

export default function Repositories() {
  const loaders = useArtifactsLoaders();
  return <Artifacts {...loaders} />;
}
```

```tsx
import { ArtifactsProvider } from "@cloudflare/artifacts-sdk/react";
import Repositories from "./Repositories";

export default function App() {
  return (
    <ArtifactsProvider baseUrl="/api/artifacts" namespace="acme">
      <Repositories />
    </ArtifactsProvider>
  );
}
```

```ts
type Load<Args, Result> = (
  args: Args,
  options?: { signal?: AbortSignal },
) => Promise<Result>;
type Target = { namespace: string; repo: string };
type Revision = Target & { ref: string };
type AtPath = Revision & { path: string };
type Paging = { offset: number; cursor?: string | undefined };
type Page<T> = {
  items: readonly T[];
  hasMore: boolean;
  cursor?: string;
  totalCount?: number;
};

type Repo = {
  name: string;
  namespace?: string;
  description?: string | null;
  default_branch?: string;
  last_push_at?: string | null;
  source?: string | null;
  remote?: string;
};
type Ref = { name: string; hash: string };
type Refs = {
  defaultBranch: string | null;
  branches: readonly Ref[];
  tags: readonly Ref[];
};
type Entry = {
  name: string;
  type: "tree" | "blob" | "symlink" | "gitlink" | "exec";
  hash?: string;
  mode?: string;
};
type FileResult = {
  path: string;
  file: { contents: string };
  isBinary?: boolean;
  size?: number;
  lineCount?: number;
  ref: string;
  url?: string;
};
type Person = { name: string; email: string };
type Commit = {
  hash: string;
  message: string;
  author: Person;
  committedAt: string | number;
  committer?: Person;
  parents?: readonly string[];
  authoredAt?: string | number;
};
type ChangedFile = {
  path: string;
  oldPath?: string;
  status: "added" | "modified" | "deleted" | "renamed";
};
type Detail = {
  commit: Commit;
  parent: { hash: string } | null;
  readonly files?: readonly ChangedFile[];
  parentMissing?: boolean;
};

export interface ArtifactsLoaders {
  repos: Load<
    { namespaces: readonly string[]; query: string } & Paging,
    Page<Repo>
  >;
  repo: Load<Target, Repo>;
  refs: Load<Target, Refs>;
  tree: Load<AtPath, readonly Entry[]>;
  file: Load<AtPath, FileResult>;
  paths: Load<Revision, readonly string[]>;
  commits: Load<Revision & Paging, Page<Commit>>;
  commit: Load<Target & { hash: string }, Detail>;
}

// Exported from `@cloudflare/artifacts-sdk/react`.
export declare function useArtifactsLoaders(): ArtifactsLoaders & {
  namespace?: string;
};
export declare const ArtifactsProvider: import("react").ComponentType<{
  baseUrl?: string;
  namespace?: string;
  sessionKey?: string | number | null;
  children: import("react").ReactNode;
}>;
```
