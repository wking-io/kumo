import {
  forwardRef,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Badge, LinkProvider, Select, Text } from "@cloudflare/kumo";
import { CodeHighlighted, ShikiProvider } from "@cloudflare/kumo/code";
import {
  Artifacts,
  formatLocation,
  parseLocation,
  type ArtifactsLabels,
  type ArtifactsLocation,
  type ArtifactsProps,
  type ArtifactsRenderCodeInput,
  type ArtifactsRenderMarkdownInput,
} from "../kumo/artifacts/artifacts";
import {
  DEMO_NAMESPACES,
  createDemoApi,
  demoGetAuthor,
  type DemoApi,
  type DemoMode,
} from "./artifacts-mock";

/** Every data prop and action, wired to the made-up API. */
function demoProps(
  api: DemoApi,
  location: ArtifactsLocation | null,
): Partial<ArtifactsProps> {
  const repo = location?.repo ?? "";
  return {
    repos: api.repos,
    repo: api.repo,
    refs: api.refs,
    tree: api.tree,
    readme: api.file,
    file: api.file,
    paths: api.paths,
    commits: api.commits,
    commit: api.commit,
    tokens: api.tokens,
    onCreateRepo: api.createRepo,
    onForkRepo: (name) => api.forkRepo(repo, name),
    onDeleteRepo: api.deleteRepo,
    onCreateToken: (scope) => api.createToken(repo, scope),
    onRevokeToken: (id) => api.revokeToken(repo, id),
    allowImport: true,
    allowWriteTokens: true,
    getAuthor: demoGetAuthor,
  };
}

const MODES: Record<DemoMode, string> = {
  normal: "Works",
  slow: "Slow (2.5 s)",
  fails: "API is down",
  "older-fail": "Older commits fail",
};

/**
 * The whole block on made-up data. Pick a namespace, or make the API slow
 * or failing to see the loading and error states.
 */
export function ArtifactsHeroDemo() {
  const [namespace, setNamespace] = useState<string>(DEMO_NAMESPACES[0]);
  const [mode, setMode] = useState<DemoMode>("normal");
  const [location, setLocation] = useState<ArtifactsLocation | null>({
    repo: "agent-checkout-app",
  });
  const api = useMemo(() => createDemoApi({ namespace, mode }), [namespace, mode]);

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label="Namespace"
          size="sm"
          className="w-48"
          value={namespace}
          onValueChange={(value) => {
            setNamespace(value ?? DEMO_NAMESPACES[0]);
            setLocation(null);
          }}
          items={Object.fromEntries(DEMO_NAMESPACES.map((ns) => [ns, ns]))}
        />
        <Select
          label="Demo API"
          size="sm"
          className="w-48"
          value={mode}
          onValueChange={(value) => setMode((value as DemoMode) ?? "normal")}
          items={MODES}
        />
      </div>
      {/* A new API means new loaders: key the root so it loads again. */}
      <Artifacts
        key={`${namespace}:${mode}`}
        {...demoProps(api, location)}
        title={`Repositories in ${namespace}`}
        namespace={namespace}
        location={location}
        onLocationChange={setLocation}
        className="min-h-[560px]"
      />
    </div>
  );
}

/** (a) Plain `useState`. The block knows nothing about URLs. */
export function ArtifactsStateDemo() {
  const api = useMemo(() => createDemoApi({ namespace: "acme-sites" }), []);
  const [location, setLocation] = useState<ArtifactsLocation | null>(null);

  return (
    <Artifacts
      {...demoProps(api, location)}
      namespace="acme-sites"
      location={location}
      onLocationChange={setLocation}
    />
  );
}

/**
 * (b) The URL fragment, with no router: every place has its own URL, and
 * Back and Forward work. `getHref` turns rows into real links.
 */
export function ArtifactsHashDemo() {
  const api = useMemo(() => createDemoApi({ namespace: "acme-sites" }), []);
  // Read the URL after the first render: the page renders on the server too.
  const [location, setLocation] = useState<ArtifactsLocation | null>(null);
  useEffect(() => {
    const read = () => setLocation(parseLocation(window.location.hash));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  return (
    <Artifacts
      {...demoProps(api, location)}
      namespace="acme-sites"
      location={location}
      getHref={(next) => `#${formatLocation(next)}`}
      onLocationChange={(next, { replace }) => {
        const hash = `#${formatLocation(next)}`;
        if (replace) window.history.replaceState(null, "", hash);
        else window.history.pushState(null, "", hash);
        setLocation(next);
      }}
    />
  );
}

// A stand-in for a router's Link (TanStack Router, Next.js): it takes `to`
// and navigates without a page load.
function useMiniRouter() {
  const [url, setUrl] = useState("/repos");
  const RouterLink = useMemo(
    () =>
      forwardRef<
        HTMLAnchorElement,
        AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }
      >(function MiniRouterLink({ to, onClick, children, ...rest }, ref) {
        return (
          <a
            ref={ref}
            href={to}
            {...rest}
            onClick={(event: MouseEvent<HTMLAnchorElement>) => {
              onClick?.(event);
              if (event.defaultPrevented || event.metaKey || event.ctrlKey) return;
              event.preventDefault();
              setUrl(to);
            }}
          >
            {children}
          </a>
        );
      }),
    [],
  );
  return { url, setUrl, RouterLink };
}

/**
 * (c) Your router's Link through Kumo's `LinkProvider`. The router owns the
 * URL; the block reads `location` from it and renders its rows with your Link.
 */
export function ArtifactsRouterLinkDemo() {
  const api = useMemo(() => createDemoApi({ namespace: "acme-sites" }), []);
  const { url, setUrl, RouterLink } = useMiniRouter();
  const location = parseLocation(url.split("?")[1] ?? "");

  // Kumo's LinkProvider passes `href`; this router's Link wants `to`.
  const AppLink = useMemo(
    () =>
      forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement>>(
        function RouterAppLink({ href = "", ...rest }, ref) {
          return <RouterLink ref={ref} to={href} {...rest} />;
        },
      ),
    [RouterLink],
  );

  return (
    <div className="flex w-full flex-col gap-3">
      <Text variant="secondary" size="sm">
        Router URL: <code className="text-kumo-default">{url}</code>
      </Text>
      <LinkProvider component={AppLink}>
        <Artifacts
          {...demoProps(api, location)}
          namespace="acme-sites"
          location={location}
          getHref={(next) => `/repos?${formatLocation(next)}`}
          onLocationChange={(next) => setUrl(`/repos?${formatLocation(next)}`)}
        />
      </LinkProvider>
    </div>
  );
}

/**
 * Data as SDK-style resources instead of loaders: you fetch, the block shows
 * `isLoading`, `error` and `data`. Switch the state to see each one.
 */
export function ArtifactsResourceDemo() {
  const [state, setState] = useState<"ready" | "loading" | "error" | "empty">("ready");
  const repos = {
    ready: {
      data: {
        items: [
          { name: "marketing-site", description: "The public marketing site", last_push_at: new Date(Date.now() - 7_200_000).toISOString() },
          { name: "blog", description: "Posts, one Markdown file each", last_push_at: new Date(Date.now() - 86_400_000).toISOString() },
        ],
      },
    },
    loading: { isLoading: true },
    error: { error: { message: "503 Service Unavailable" }, refetch: () => setState("ready") },
    empty: { data: { items: [] } },
  }[state];

  return (
    <div className="flex w-full flex-col gap-3">
      <Select
        label="Repository list"
        size="sm"
        className="w-48"
        value={state}
        onValueChange={(value) => setState((value as typeof state) ?? "ready")}
        items={{ ready: "Loaded", loading: "Loading", error: "Failed", empty: "Empty" }}
      />
      <Artifacts repos={repos} onCreateRepo={async (input) => input} />
    </div>
  );
}

const LANGS: Record<string, "tsx" | "typescript" | "javascript" | "json" | "bash" | "css" | "html"> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  json: "json",
  jsonc: "json",
  sh: "bash",
  css: "css",
  html: "html",
};

function HighlightedCode({ path, contents }: ArtifactsRenderCodeInput) {
  const lang = LANGS[path.split(".").pop() ?? ""];
  if (!lang) return <Artifacts.PlainCode lines={contents.split("\n")} />;
  return <CodeHighlighted code={contents} lang={lang} showLineNumbers className="rounded-none border-0" />;
}

function GfmMarkdown({ source, linkTo }: ArtifactsRenderMarkdownInput) {
  return (
    <article className="prose prose-sm kumo-prose max-w-none px-6 py-5">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href = "", children }) => {
            const to = linkTo(href);
            if (to) return <Artifacts.Link to={to}>{children}</Artifacts.Link>;
            if (/^https?:/.test(href)) {
              return (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {children}
                </a>
              );
            }
            return <span>{children}</span>;
          },
          // Leave images out, like the default renderer: no requests to other hosts.
          img: ({ alt }) => <span>{alt}</span>,
        }}
      >
        {source}
      </ReactMarkdown>
    </article>
  );
}

/**
 * `renderCode` and `renderMarkdown` swap in Kumo's Shiki highlighter and
 * react-markdown with GitHub tables and task lists.
 */
export function ArtifactsRenderersDemo() {
  const api = useMemo(() => createDemoApi({ namespace: "acme-agents" }), []);
  const [location, setLocation] = useState<ArtifactsLocation | null>({
    repo: "agent-checkout-app",
    file: "src/index.ts",
  });

  return (
    <ShikiProvider engine="javascript" languages={["tsx", "typescript", "javascript", "json", "bash", "css", "html"]}>
      <Artifacts
        {...demoProps(api, location)}
        location={location}
        onLocationChange={setLocation}
        renderCode={(input) => <HighlightedCode {...input} />}
        renderMarkdown={(input) => <GfmMarkdown {...input} />}
      />
    </ShikiProvider>
  );
}

const FRENCH: Partial<ArtifactsLabels> = {
  files: "Fichiers",
  commits: "Commits",
  tokens: "Jetons",
  clone: "Cloner",
  fork: "Dupliquer",
  findFile: "Trouver un fichier",
  backToRepositories: "Retour aux dépôts",
  loadMore: "Charger plus",
  browseFiles: "Parcourir les fichiers",
  browseFilesAt: (hash) => `Parcourir les fichiers à ${hash}`,
  allCommits: "Tous les commits",
  agent: "agent",
  noCommits: "Aucun commit",
  filesChanged: (count, more) =>
    `${count}${more ? "+" : ""} fichier${count > 1 ? "s" : ""} modifié${count > 1 ? "s" : ""}`,
  fileStatus: { added: "Ajouté", modified: "Modifié", deleted: "Supprimé", renamed: "Renommé" },
  timeAgo: (ms) => {
    const minutes = Math.round((Date.now() - ms) / 60_000);
    if (minutes < 60) return `il y a ${minutes} min`;
    const hours = Math.round(minutes / 60);
    return hours < 48 ? `il y a ${hours} h` : `il y a ${Math.round(hours / 24)} j`;
  },
  committed: (ago) => `commit ${ago}`,
};

/**
 * Your own layout from the parts, French copy through `labels`, and Kumo
 * Button props on the action parts. Parts read the nearest root, wherever
 * they sit.
 */
export function ArtifactsComposedDemo() {
  const api = useMemo(() => createDemoApi({ namespace: "acme-agents" }), []);
  const [location, setLocation] = useState<ArtifactsLocation | null>({
    repo: "agent-checkout-app",
    tab: "commits",
  });

  return (
    <Artifacts.Root
      {...demoProps(api, location)}
      location={location}
      onLocationChange={setLocation}
      labels={FRENCH}
    >
      <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
        <div className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-kumo-hairline bg-kumo-base">
          <Artifacts.RepoHeader
            actions={<Artifacts.CloneButton variant="primary" size="sm" />}
          />
          <Artifacts.RepoTabs />
          {location?.tab === "tokens" ? (
            <Artifacts.Tokens />
          ) : location?.tab === "commits" && location.commit ? (
            <Artifacts.CommitView />
          ) : location?.tab === "commits" ? (
            <Artifacts.Commits />
          ) : location?.file ? (
            <Artifacts.FileView />
          ) : (
            <Artifacts.Files />
          )}
        </div>
        <aside className="flex flex-col gap-2 rounded-lg border border-kumo-hairline bg-kumo-elevated p-4">
          <Text bold>À propos</Text>
          <Text variant="secondary" size="sm">
            Une barre latérale à vous, dans le même contexte.
          </Text>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">{location?.tab ?? "files"}</Badge>
          </div>
          <Artifacts.ForkButton variant="outline" label="Dupliquer ce dépôt" />
        </aside>
      </div>
    </Artifacts.Root>
  );
}
