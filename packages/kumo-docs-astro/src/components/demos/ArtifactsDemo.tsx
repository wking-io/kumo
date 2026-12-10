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
import { Badge, Button, LinkProvider, Select, Text } from "@cloudflare/kumo";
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
  const api = useMemo(
    () => createDemoApi({ namespace, mode }),
    [namespace, mode],
  );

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
              if (event.defaultPrevented || event.metaKey || event.ctrlKey)
                return;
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
  const [state, setState] = useState<"ready" | "loading" | "error" | "empty">(
    "ready",
  );
  const repos = {
    ready: {
      data: {
        items: [
          {
            name: "marketing-site",
            description: "The public marketing site",
            last_push_at: new Date(Date.now() - 7_200_000).toISOString(),
          },
          {
            name: "blog",
            description: "Posts, one Markdown file each",
            last_push_at: new Date(Date.now() - 86_400_000).toISOString(),
          },
        ],
      },
    },
    loading: { isLoading: true },
    error: {
      error: { message: "503 Service Unavailable" },
      refetch: () => setState("ready"),
    },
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
        items={{
          ready: "Loaded",
          loading: "Loading",
          error: "Failed",
          empty: "Empty",
        }}
      />
      <Artifacts repos={repos} onCreateRepo={async (input) => input} />
    </div>
  );
}

const LANGS: Record<
  string,
  "tsx" | "typescript" | "javascript" | "json" | "bash" | "css" | "html"
> = {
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
  return (
    <CodeHighlighted
      code={contents}
      lang={lang}
      showLineNumbers
      className="rounded-none border-0"
    />
  );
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
    <ShikiProvider
      engine="javascript"
      languages={[
        "tsx",
        "typescript",
        "javascript",
        "json",
        "bash",
        "css",
        "html",
      ]}
    >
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
  fileStatus: {
    added: "Ajouté",
    modified: "Modifié",
    deleted: "Supprimé",
    renamed: "Renommé",
  },
  timeAgo: (ms) => {
    const minutes = Math.round((Date.now() - ms) / 60_000);
    if (minutes < 60) return `il y a ${minutes} min`;
    const hours = Math.round(minutes / 60);
    return hours < 48
      ? `il y a ${hours} h`
      : `il y a ${Math.round(hours / 24)} j`;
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
          <Artifacts.PathBar />
          <Artifacts.RepoContent />
        </div>
        <aside className="flex flex-col gap-2 rounded-lg border border-kumo-hairline bg-kumo-elevated p-4">
          <Text bold>À propos</Text>
          <Text variant="secondary" size="sm">
            Une barre latérale à vous, dans le même contexte.
          </Text>
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">
              {location && "tab" in location
                ? (location.tab ?? "files")
                : "files"}
            </Badge>
          </div>
          <Artifacts.ForkButton variant="outline" label="Dupliquer ce dépôt" />
        </aside>
      </div>
    </Artifacts.Root>
  );
}

// =============================================================================
// Viewport review: /tests/artifacts-viewports frames /tests/artifacts-frame
// =============================================================================

const isDemoMode = (value: string | null): value is DemoMode =>
  value !== null && value in MODES;

/**
 * The whole block on its own page, for one iframe of the viewport review.
 * `?mode=` and `?ns=` pick the demo API; the place lives in the URL fragment,
 * so each frame keeps its own and Back works inside it.
 */
export function ArtifactsViewportFrame() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode");
  const namespace = params.get("ns") ?? DEMO_NAMESPACES[0];
  const api = useMemo(
    () =>
      createDemoApi({ namespace, mode: isDemoMode(mode) ? mode : "normal" }),
    [namespace, mode],
  );
  const [location, setLocation] = useState(() =>
    parseLocation(window.location.hash),
  );
  useEffect(() => {
    const read = () => setLocation(parseLocation(window.location.hash));
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  return (
    <main className="min-h-screen p-3 sm:p-6">
      <Artifacts
        {...demoProps(api, location)}
        namespace={namespace}
        location={location}
        getHref={(next) => `#${formatLocation(next)}`}
        onLocationChange={(next, { replace }) => {
          const url = `${window.location.search}#${formatLocation(next)}`;
          if (replace) window.history.replaceState(null, "", url);
          else window.history.pushState(null, "", url);
          setLocation(next);
        }}
      />
    </main>
  );
}

const VIEWPORTS = [
  { name: "Wide", width: 1920, height: 1080 },
  { name: "Regular", width: 1280, height: 800 },
  { name: "Small", width: 768, height: 1024 },
  { name: "Mobile", width: 390, height: 844 },
] as const;

const START_PLACES: Record<string, ArtifactsLocation | null> = {
  "Repository list": null,
  "Repository files": { repo: "agent-checkout-app" },
  Folder: { repo: "agent-checkout-app", path: "src/lib" },
  "Code file": { repo: "agent-checkout-app", file: "src/lib/pricing.ts" },
  "Markdown file": { repo: "agent-checkout-app", file: "README.md" },
  "Binary file": { repo: "agent-checkout-app", file: "assets/receipt.png" },
  Commits: { repo: "agent-checkout-app", tab: "commits" },
  Tokens: { repo: "agent-checkout-app", tab: "tokens" },
  "Create form": { view: "create" },
  "Empty repository": { repo: "empty-repo" },
  "Repository that fails": { repo: "locked-repo" },
};

/** One viewport: an iframe at its real size, scaled down to fit when asked. */
function ViewportFrame({
  name,
  width,
  height,
  src,
  fit,
}: {
  name: string;
  width: number;
  height: number;
  src: string;
  fit: boolean;
}) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState(width);
  useEffect(() => {
    if (!box) return undefined;
    const observer = new ResizeObserver(([entry]) =>
      setRoom(entry.contentRect.width),
    );
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);
  const scale = fit ? Math.min(1, room / width) : 1;

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Text bold>{name}</Text>
        <Text variant="secondary" size="sm">
          {width} × {height}
          {scale < 1 ? ` · shown at ${Math.round(scale * 100)}%` : ""}
        </Text>
        <a
          href={src}
          target="_blank"
          rel="noreferrer"
          className="text-sm text-kumo-link hover:underline"
        >
          Open alone
        </a>
      </div>
      <div ref={setBox} className={fit ? "w-full" : "w-full overflow-x-auto"}>
        <div
          className="overflow-hidden rounded-lg border border-kumo-line bg-kumo-canvas"
          style={{ width: width * scale + 2, height: height * scale + 2 }}
        >
          <iframe
            title={`${name}, ${width} pixels wide`}
            src={src}
            width={width}
            height={height}
            className="block origin-top-left border-0"
            style={{ transform: `scale(${scale})` }}
          />
        </div>
      </div>
    </section>
  );
}

/**
 * The block at four screen sizes, each in its own iframe so Tailwind's
 * breakpoints see that frame's width. A review page, not product docs.
 */
export function ArtifactsViewportsReview() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [mode, setMode] = useState<DemoMode>("normal");
  const [place, setPlace] = useState("Repository files");
  const [fit, setFit] = useState(true);
  const [reload, setReload] = useState(0);

  const query = new URLSearchParams({ theme, mode, r: String(reload) });
  const src = `/tests/artifacts-frame?${query}#${formatLocation(START_PLACES[place] ?? null)}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-end gap-3 border-b border-kumo-hairline bg-kumo-canvas px-4 py-3">
        <Select
          label="Theme"
          size="sm"
          className="w-32"
          value={theme}
          onValueChange={(value) =>
            setTheme(value === "dark" ? "dark" : "light")
          }
          items={{ light: "Light", dark: "Dark" }}
        />
        <Select
          label="Demo API"
          size="sm"
          className="w-44"
          value={mode}
          onValueChange={(value) =>
            setMode(isDemoMode(value) ? value : "normal")
          }
          items={MODES}
        />
        <Select
          label="Start at"
          size="sm"
          className="w-52"
          value={place}
          onValueChange={(value) => setPlace(value ?? "Repository files")}
          items={Object.fromEntries(
            Object.keys(START_PLACES).map((p) => [p, p]),
          )}
        />
        <Select
          label="Size"
          size="sm"
          className="w-40"
          value={fit ? "fit" : "actual"}
          onValueChange={(value) => setFit(value !== "actual")}
          items={{ fit: "Fit to page", actual: "Actual size" }}
        />
        <Button size="sm" onClick={() => setReload((n) => n + 1)}>
          Reload all
        </Button>
      </div>
      {VIEWPORTS.map((viewport) => (
        <ViewportFrame key={viewport.name} {...viewport} src={src} fit={fit} />
      ))}
    </div>
  );
}
