import { forwardRef, useState } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import {
  LinkProvider,
  type LinkComponentProps,
} from "../../utils/link-provider";
import {
  Artifacts,
  defaultCloneCommands,
  findPreview,
  formatLocation,
  parseLocation,
  resolveLocation,
  useArtifacts,
  type ArtifactsFile,
  type ArtifactsLocation,
  type ArtifactsProps,
} from "./artifacts";
import { ARTIFACTS_DEFAULT_LABELS } from "./artifacts-labels";
import { buildRefChoices, refForLocation } from "./artifacts-refs";
import {
  dataDemand,
  deriveRepoState,
  resolveCurrentRef,
  resolveDefaultBranch,
} from "./artifacts-data";

const repos = {
  data: {
    items: [
      { name: "site", description: "The website", last_push_at: null },
      { name: "agent", description: "An agent's work", last_push_at: null },
    ],
  },
};

const tree = {
  data: [
    { name: "src", type: "tree" as const },
    { name: "README.md", type: "blob" as const },
  ],
};

const commits = {
  data: {
    items: [
      {
        hash: "a".repeat(40),
        message: "Add the site",
        author: { name: "Maya Chen", email: "maya@example.com" },
        committedAt: "2026-01-01T00:00:00Z",
      },
    ],
  },
};

/** Keeps the location in state, as an app with `useState` would. */
function Harness() {
  const [location, setLocation] = useState<ArtifactsLocation | null>({
    repo: "site",
  });
  return (
    <Artifacts
      tree={tree}
      commits={commits}
      paths={{ data: ["src/index.ts", "README.md"] }}
      file={{
        data: { path: "src/index.ts", file: { contents: "export {};" } },
      }}
      location={location}
      onLocationChange={setLocation}
      defaultFinderOpen
    />
  );
}

const file = {
  data: { path: "README.md", file: { contents: "# Site" } },
};

function renderBlock(props: Partial<ArtifactsProps> = {}) {
  return render(
    <Artifacts
      repos={repos}
      tree={tree}
      commits={commits}
      file={file}
      {...props}
    />,
  );
}

/** Which of a fixed set of previews `findPreview` picks for a file. */
const pick = (path: string, more: Partial<ArtifactsFile> = {}) =>
  findPreview(
    [
      { id: "sniff", match: { test: (f) => f.file.contents === "{}" } },
      { id: "name", match: { names: ["Package.JSON"] } },
      { id: "json", match: { extensions: ["json"] } },
      { id: "geo", match: { extensions: ["geo.json"] } },
      { id: "json2", match: { extensions: ["JSON"] } },
      { id: "png", match: { extensions: ["png"] }, needs: "url" as const },
    ],
    { path, file: { contents: "{}" }, ...more },
  )?.id;

/** Opens one file in a fresh block. */
function openFile(
  path: string,
  contents: string,
  props: Partial<ArtifactsProps> = {},
) {
  cleanup();
  renderBlock({
    location: { repo: "site", file: path },
    file: { data: { path, file: { contents } } },
    ...props,
  });
}

describe("Artifacts", () => {
  it("navigates on its own when uncontrolled, and reports each move", () => {
    const onLocationChange = vi.fn();
    renderBlock({ onLocationChange });

    fireEvent.click(screen.getByRole("button", { name: /site/ }));

    expect(onLocationChange).toHaveBeenCalledWith(
      { repo: "site" },
      { replace: false },
    );
    // The repository browser replaced the list.
    expect(screen.getByRole("tab", { name: /Files/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /src/ })).toBeTruthy();
  });

  it("shows only the controlled location", () => {
    const onLocationChange = vi.fn();
    const { rerender } = renderBlock({
      location: { repo: "site" },
      onLocationChange,
    });

    fireEvent.click(screen.getByRole("button", { name: /src/ }));
    expect(onLocationChange).toHaveBeenCalledWith(
      { repo: "site", ref: "", path: "src" },
      { replace: false },
    );
    // Still the root folder until the parent passes the new location.
    expect(screen.getByRole("button", { name: /README\.md/ })).toBeTruthy();

    rerender(
      <Artifacts
        repos={repos}
        tree={{ data: [] }}
        commits={commits}
        location={{ repo: "site", path: "src" }}
      />,
    );
    expect(screen.getByText("This folder is empty")).toBeTruthy();
  });

  it("renders links through LinkProvider with getHref, and leaves modified clicks to the browser", () => {
    const AppLink = forwardRef<HTMLAnchorElement, LinkComponentProps>(
      function AppLink(props, ref) {
        // oxlint-disable-next-line jsx-a11y/anchor-has-content -- children arrive in props
        return <a ref={ref} data-app-link="" {...props} />;
      },
    );
    const onLocationChange = vi.fn();
    render(
      <LinkProvider component={AppLink}>
        <Artifacts
          repos={repos}
          getHref={(location) => `#${formatLocation(location)}`}
          onLocationChange={onLocationChange}
        />
      </LinkProvider>,
    );

    const link = screen.getByRole("link", { name: /site/ });
    expect(link.getAttribute("href")).toBe("#repo=site");
    expect(link.hasAttribute("data-app-link")).toBe(true);

    fireEvent.click(link, { metaKey: true });
    expect(onLocationChange).not.toHaveBeenCalled();

    fireEvent.click(link);
    expect(onLocationChange).toHaveBeenCalledWith(
      { repo: "site" },
      { replace: false },
    );
  });

  it("calls a loader for the place it shows, and retries it after an error", async () => {
    const loadFile = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValue({ path: "README.md", file: { contents: "# Hello" } });

    renderBlock({
      defaultLocation: { repo: "site", file: "README.md" },
      file: loadFile,
    });

    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(loadFile).toHaveBeenCalledWith(
      { namespace: "", repo: "site", ref: "", path: "README.md" },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(await screen.findByText("Network down")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Hello" })).toBeTruthy();
    expect(loadFile).toHaveBeenCalledTimes(2);
  });

  it("shows a resource's error with Try again, and its empty state", () => {
    const refetch = vi.fn();
    const { rerender } = renderBlock({
      repos: { error: { message: "403 Forbidden" }, refetch },
    });

    expect(screen.getByText("403 Forbidden")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();

    rerender(<Artifacts repos={{ data: { items: [] } }} />);
    expect(screen.getByText("No repositories yet")).toBeTruthy();
  });

  it("loads older commits through loadMore", () => {
    const loadMore = vi.fn();
    renderBlock({
      location: { repo: "site", tab: "commits" },
      commits: {
        ...commits,
        data: { ...commits.data, hasMore: true },
        loadMore,
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(loadMore).toHaveBeenCalled();
  });

  it("finds a file by name and opens the best match on Enter", async () => {
    render(<Harness />);

    const input = screen.getByRole("searchbox", {
      name: "Find a file by name",
    });
    fireEvent.change(input, { target: { value: "index" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Contents of index.ts" }),
      ).toBeTruthy(),
    );
    // Opening a file closes the finder.
    expect(
      screen.queryByRole("searchbox", { name: "Find a file by name" }),
    ).toBeNull();

    // Reopened, before anything is typed, it lists the file opened.
    fireEvent.click(
      screen.getByRole("button", { name: "Find a file by name" }),
    );
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Find a file by name" }),
      { target: { value: "README" } },
    );
    fireEvent.keyDown(
      screen.getByRole("searchbox", { name: "Find a file by name" }),
      { key: "Enter" },
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Find a file by name" }),
    );
    const finder = screen
      .getByText("Recent")
      .closest<HTMLElement>("[data-artifacts-part=finder]")!;
    expect(within(finder).getByText("index.ts")).toBeTruthy();
  });

  it("moves focus down the list with Arrow Down", () => {
    renderBlock({ location: { repo: "site" } });
    const rows = [
      screen.getByRole("button", { name: /src/ }),
      screen.getByRole("button", { name: /README\.md/ }),
    ];
    rows[0].focus();
    fireEvent.keyDown(rows[0], { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows[1]);
  });

  it("takes labels for its copy", () => {
    renderBlock({
      labels: { repositories: "Dépôts", newRepository: "Nouveau dépôt" },
      onCreateRepo: vi.fn(),
    });
    expect(screen.getByRole("heading", { name: /Dépôts/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nouveau dépôt" })).toBeTruthy();
  });

  it("round-trips a location through a query string", () => {
    const location = {
      repo: "site",
      ref: "feature/x",
      tab: "files" as const,
      file: "src/a b.ts",
      plain: true,
    };
    expect(formatLocation(location)).toBe(
      "repo=site&ref=feature/x&file=src/a%20b.ts&plain=1",
    );
    expect(parseLocation(`#${formatLocation(location)}`)).toEqual({
      repo: "site",
      tab: "files",
      ref: "feature/x",
      path: "src",
      file: "src/a b.ts",
      plain: true,
      commit: null,
    });
    expect(parseLocation("")).toBeNull();
  });

  it("hides what it has no data for, instead of spinning", () => {
    render(
      <Artifacts
        tree={tree}
        commits={commits}
        location={{ repo: "site", tab: "commits", commit: "a".repeat(40) }}
      />,
    );
    // No `paths`: no Find a file. No `tokens`: no Tokens tab.
    expect(screen.queryByRole("button", { name: "Find a file" })).toBeNull();
    expect(screen.queryByRole("tab", { name: /Tokens/ })).toBeNull();
    // No `commit`: the commit comes from the loaded history.
    expect(screen.getByRole("heading", { name: "Add the site" })).toBeTruthy();
  });

  it("offers Download only when there are bytes to save", () => {
    const { rerender } = renderBlock({
      location: { repo: "site", file: "logo.png" },
      file: {
        data: { path: "logo.png", isBinary: true, file: { contents: "" } },
      },
    });
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
    rerender(
      <Artifacts
        tree={tree}
        location={{ repo: "site", file: "logo.png" }}
        file={{
          data: {
            path: "logo.png",
            isBinary: true,
            url: "https://example.com/logo.png",
            file: { contents: "" },
          },
        }}
      />,
    );
    expect(screen.getByRole("button", { name: "Download" })).toBeTruthy();
  });

  it("keeps Fork and Delete in the header menu, and requires typing the repo name to delete", async () => {
    const onDeleteRepo = vi.fn().mockResolvedValue(undefined);
    const onLocationChange = vi.fn();
    renderBlock({
      defaultLocation: { repo: "site" },
      onForkRepo: vi.fn(),
      onDeleteRepo,
      onLocationChange,
    });
    expect(screen.queryByRole("button", { name: /Fork|Delete/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Repository actions" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const confirm = await screen.findByRole("alertdialog");
    const deleteButton = within(confirm).getByRole("button", {
      name: "Delete repository",
    });
    expect((deleteButton as HTMLButtonElement).disabled).toBe(true);

    const input = within(confirm).getByRole("textbox", {
      name: "Type site to confirm deletion",
    });
    fireEvent.change(input, { target: { value: "wrong" } });
    expect((deleteButton as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(input, { target: { value: "site" } });
    expect((deleteButton as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(deleteButton);

    await waitFor(() =>
      expect(onLocationChange).toHaveBeenCalledWith(null, { replace: false }),
    );
    expect(onDeleteRepo).toHaveBeenCalledWith("site", {
      namespace: "",
      repo: "site",
    });
  });

  it("prevents default link navigation when clicking RepoTabs with getHref", () => {
    const onLocationChange = vi.fn();
    renderBlock({
      defaultLocation: { repo: "site" },
      commits: { data: { items: [], hasMore: false } },
      getHref: (next) => (next && "tab" in next ? `#${next.tab}` : "#files"),
      onLocationChange,
    });

    const commitsTab = screen.getByRole("tab", { name: "Commits" });
    expect(commitsTab.tagName).toBe("A");
    const event = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 0,
    });
    commitsTab.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(onLocationChange).toHaveBeenCalledWith(
      { repo: "site", ref: "", tab: "commits" },
      { replace: false },
    );
  });

  it("switches a root README from Preview to Code on first click without flashing a skeleton", () => {
    const readmeData = {
      path: "/README.md",
      file: { contents: "# Hello\n\nBody text" },
      isBinary: false,
      size: 18,
    };
    renderBlock({
      defaultLocation: { repo: "site" },
      paths: { data: ["README.md"] },
      tree: { data: [{ name: "README.md", type: "blob" }] },
      readme: { data: readmeData },
      // Simulate `file` not having loaded yet on the first click of Code.
      file: { isLoading: true },
    });

    const fileViewBefore = document.querySelector(
      '[data-artifacts-part="file-view"]',
    );
    fireEvent.click(screen.getByRole("tab", { name: "Code" }));

    const fileViewAfter = document.querySelector(
      '[data-artifacts-part="file-view"]',
    );
    expect(fileViewAfter).toBe(fileViewBefore);
    expect(fileViewAfter?.getAttribute("data-view")).toBe("code");
    expect(fileViewAfter?.getAttribute("data-status")).toBe("ready");
    expect(screen.getByText("# Hello")).toBeTruthy();
  });

  it("on phones, changes file from a sheet that names the open file", async () => {
    renderBlock({
      defaultLocation: { repo: "site" },
      paths: { data: ["src/index.ts", "README.md"] },
    });
    const button = screen.getByRole("button", { name: "Files: README.md" });

    fireEvent.click(button);
    const sheet = await screen.findByRole("dialog");
    fireEvent.click(within(sheet).getByRole("button", { name: "src" }));
    fireEvent.click(within(sheet).getByText("index.ts"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      screen.getByRole("button", { name: "Files: src/index.ts" }),
    ).toBeTruthy();
  });

  it("keeps Clone and ⋮ in the repo header on desktop and hides the standalone Clone button on phones", () => {
    renderBlock({
      repo: { data: { name: "site", remote: "https://example.com/site.git" } },
      defaultLocation: { repo: "site" },
      onCreateToken: vi.fn(),
      onForkRepo: vi.fn(),
      onDeleteRepo: vi.fn(),
    });

    const header = document.querySelector<HTMLElement>(
      '[data-artifacts-part="repo-header"]',
    )!;
    const clone = within(header).getByRole("button", { name: "Clone" });
    expect(clone.className).toContain("max-sm:hidden");
    expect(
      within(header).getByRole("button", { name: "Repository actions" }),
    ).toBeTruthy();
  });

  it("on phones, puts Clone inside the ⋮ sheet with a generic sheet title and opens the Clone sheet when selected", async () => {
    // Narrower than `sm`, for the menu, Clone, and LayerDialog's own media query.
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList);
    onTestFinished(() => {
      vi.restoreAllMocks();
    });
    renderBlock({
      repo: { data: { name: "site", remote: "https://example.com/site.git" } },
      defaultLocation: { repo: "site", file: "README.md" },
      onCreateToken: vi.fn(),
      onDeleteRepo: vi.fn(),
    });

    const header = document.querySelector<HTMLElement>(
      '[data-artifacts-part="repo-header"]',
    )!;
    // Standalone Clone button is desktop-only (`max-sm:hidden`).
    expect(
      within(header).getByRole("button", { name: "Clone" }).className,
    ).toContain("max-sm:hidden");

    fireEvent.click(
      within(header).getByRole("button", { name: "Repository actions" }),
    );
    // The ⋮ sheet uses a generic title instead of repeating the repo name.
    const sheet = await screen.findByRole("dialog", {
      name: "Repository actions",
    });
    expect(screen.queryByRole("dialog", { name: "site" })).toBeNull();
    expect(screen.queryByRole("menu")).toBeNull();
    const sheetButtons = within(sheet)
      .getAllByRole("button")
      .map((item) => item.textContent);
    expect(sheetButtons).toEqual(
      expect.arrayContaining([
        "Clone",
        expect.stringContaining("Copy path"),
        "Delete repository",
      ]),
    );

    // Selecting Clone closes the action sheet and opens the Clone sheet.
    fireEvent.click(within(sheet).getByRole("button", { name: "Clone" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Repository actions" }),
      ).toBeNull(),
    );
    expect(
      await screen.findByRole("dialog", { name: "Clone site" }),
    ).toBeTruthy();
  });

  it("on phones, omits Clone from the ⋮ sheet when onCreateToken is omitted", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    } as unknown as MediaQueryList);
    onTestFinished(() => {
      vi.restoreAllMocks();
    });
    renderBlock({
      repo: { data: { name: "site", remote: "https://example.com/site.git" } },
      defaultLocation: { repo: "site", file: "README.md" },
      onDeleteRepo: vi.fn(),
    });

    const header = document.querySelector<HTMLElement>(
      '[data-artifacts-part="repo-header"]',
    )!;
    fireEvent.click(
      within(header).getByRole("button", { name: "Repository actions" }),
    );
    const sheet = await screen.findByRole("dialog", {
      name: "Repository actions",
    });
    expect(within(sheet).queryByRole("button", { name: "Clone" })).toBeNull();
    expect(
      within(sheet).getByRole("button", { name: "Delete repository" }),
    ).toBeTruthy();
  });

  it("lists several namespaces together, filters by namespace, and switches repo across them", async () => {
    const loadRepos = vi.fn(
      async ({ namespaces }: { namespaces: readonly string[] }) => ({
        items: namespaces.map((namespace) => ({
          name: `${namespace}-site`,
          namespace,
          last_push_at: null,
        })),
        hasMore: false,
      }),
    );
    const onLocationChange = vi.fn();
    render(
      <Artifacts
        namespace={["acme", "beta"]}
        repos={loadRepos}
        onLocationChange={onLocationChange}
      />,
    );
    expect(loadRepos).toHaveBeenCalledWith(
      { namespaces: ["acme", "beta"], offset: 0 },
      expect.anything(),
    );
    // Each row names its namespace after the repo name.
    expect(
      (await screen.findByText("acme-site")).closest("[data-artifacts-row]")
        ?.textContent,
    ).toMatch(/^acme-siteNamespace acme/);

    // The filter matches namespaces as well as names.
    fireEvent.click(
      screen.getByRole("button", { name: "Filter repositories" }),
    );
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Filter repositories" }),
      { target: { value: "bet" } },
    );
    expect(screen.queryByText("acme-site")).toBeNull();

    fireEvent.click(screen.getByText("beta-site"));
    expect(onLocationChange).toHaveBeenLastCalledWith(
      { namespace: "beta", repo: "beta-site" },
      { replace: false },
    );
    // The repository page leaves the namespace out; the URL keeps it.
    const header = document.querySelector<HTMLElement>(
      '[data-artifacts-part="repo-header"]',
    )!;
    expect(within(header).queryByText("beta")).toBeNull();
    // The switcher lists every namespace's repos and opens one in another.
    fireEvent.click(screen.getByRole("button", { name: "beta-site" }));
    // The open repository isn't offered.
    expect(screen.queryByRole("menuitem", { name: /beta-site/ })).toBeNull();
    fireEvent.click(await screen.findByRole("menuitem", { name: /acme-site/ }));
    expect(onLocationChange).toHaveBeenLastCalledWith(
      { namespace: "acme", repo: "acme-site" },
      { replace: false },
    );
    // The crumb goes back to the one list.
    fireEvent.click(screen.getByTitle("Back to repositories"));
    expect(onLocationChange).toHaveBeenLastCalledWith(null, { replace: false });
    expect(formatLocation({ namespace: "beta", repo: "site" })).toBe(
      "ns=beta&repo=site",
    );
    expect(parseLocation("#ns=beta")).toBeNull();
  });

  it("opens a folder beside the tree, its README as the open file under the latest commit", () => {
    const onLocationChange = vi.fn();
    renderBlock({
      defaultLocation: { repo: "site" },
      paths: { data: ["src/index.ts", "README.md"] },
      readme: file,
      onLocationChange,
    });
    // The README shows in the file view, with Preview and Code.
    expect(screen.getByRole("heading", { name: "Site" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Preview" })).toBeTruthy();
    // The tree lists the entries and marks the README as showing.
    const fileTree = screen.getByRole("navigation", { name: "Files" });
    expect(
      within(fileTree).getByText("README.md").closest("[data-shown]"),
    ).toBeTruthy();
    // The latest commit stays one click from the commit (on the desktop path bar).
    const pathBar = document.querySelector<HTMLElement>(
      '[data-artifacts-part="path-bar"]',
    )!;
    fireEvent.click(within(pathBar).getByText("Add the site"));
    expect(onLocationChange).toHaveBeenLastCalledWith(
      { repo: "site", ref: "", tab: "commits", commit: "a".repeat(40) },
      { replace: false },
    );
  });

  it("offers All repositories when the open repository is the only one loaded", async () => {
    renderBlock({
      defaultLocation: { repo: "site" },
      repos: { data: { items: [repos.data.items[0]] } },
    });
    fireEvent.click(screen.getByRole("button", { name: "site" }));
    expect(
      await screen.findByRole("menuitem", { name: "All repositories" }),
    ).toBeTruthy();
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
  });

  it("switches files from the tree, keeping focus there", async () => {
    render(
      <Artifacts
        defaultLocation={{ repo: "site", file: "src/index.ts" }}
        paths={{ data: ["src/index.ts", "src/app.ts", "README.md"] }}
        file={({ path }) =>
          Promise.resolve({ path, file: { contents: `// ${path}` } })
        }
      />,
    );
    const fileTree = screen.getByRole("navigation", { name: "Files" });
    // The open file's folder starts open, with the file marked current.
    expect(
      within(fileTree)
        .getByRole("button", { name: "src" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    const next = within(fileTree).getByText("app.ts").closest("button")!;
    next.focus();
    fireEvent.click(next);

    await waitFor(() =>
      expect(
        screen.getByRole("region", { name: "Contents of app.ts" }),
      ).toBeTruthy(),
    );
    expect(document.activeElement).toBe(
      within(fileTree).getByText("app.ts").closest("button"),
    );
  });

  it("caps long files in the default viewer", () => {
    const contents = Array.from({ length: 6000 }, (_, i) => `line ${i}`).join(
      "\n",
    );
    renderBlock({
      location: { repo: "site", file: "big.txt" },
      file: { data: { path: "big.txt", file: { contents } } },
    });
    expect(screen.queryByText("line 5999")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByText("line 5999")).toBeTruthy();
  });

  it("picks the most specific preview, and the later one on a tie", () => {
    expect(pick("a/package.json")).toBe("name");
    expect(pick("map.geo.json")).toBe("geo");
    expect(pick("data.json")).toBe("json2");
    expect(pick("notes.txt")).toBe("sniff");
    // A URL preview needs a URL, else the next match wins; text previews skip binary files.
    expect(pick("logo.png")).toBe("sniff");
    expect(pick("logo.png", { url: "/raw/logo.png" })).toBe("png");
    expect(pick("data.json", { isBinary: true })).toBeUndefined();
  });

  it("opens a previewed file on its Preview, with a switch to its Code", () => {
    const onLocationChange = vi.fn();
    renderBlock({
      defaultLocation: { repo: "site", file: "README.md" },
      onLocationChange,
    });
    expect(screen.getByRole("heading", { name: "Site" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Code" }));
    expect(screen.queryByRole("heading", { name: "Site" })).toBeNull();
    expect(screen.getByText("# Site")).toBeTruthy();
    expect(onLocationChange.mock.lastCall?.[0]).toMatchObject({
      file: "README.md",
      plain: true,
    });
    // An SVG previews from its text, in an image.
    cleanup();
    renderBlock({
      location: { repo: "site", file: "dot.svg" },
      file: { data: { path: "dot.svg", file: { contents: "<svg/>" } } },
    });
    expect(screen.getByRole("img", { name: "dot.svg" })).toBeTruthy();
  });

  it("merges previews over the built-ins: replace one, turn one off, start from nothing", () => {
    const previews = {
      csv: ({ text }: { text: string }) => <p>mine: {text}</p>,
      svg: false,
    } as const;
    // Replacing one keeps its match rules…
    openFile("a.csv", "a,b", { previews });
    expect(screen.getByText("mine: a,b")).toBeTruthy();
    // …and leaves the other built-ins on (JSON, with comments in .jsonc).
    openFile("tsconfig.jsonc", '{ "a": 1, // note\n }', { previews });
    expect(screen.getByText("1 key")).toBeTruthy();
    // `false` turns one off: the file shows its code.
    openFile("dot.svg", "<svg/>", { previews });
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("<svg/>")).toBeTruthy();
    // HTML is opt-in: code until `true`, then a sandboxed page.
    openFile("index.html", "<h1>Hi</h1>");
    expect(screen.queryByTitle("index.html")).toBeNull();
    openFile("index.html", "<h1>Hi</h1>", { previews: { html: true } });
    expect(screen.getByTitle("index.html").getAttribute("sandbox")).toBe("");
    // `defaultPreviews={false}` starts from nothing.
    openFile("README.md", "# Site", { defaultPreviews: false });
    expect(screen.queryByRole("tab", { name: "Preview" })).toBeNull();
  });

  it("shows unknown types as code, and adds a new type next to the built-ins", () => {
    // No preview matches: code, with no Preview / Code switch.
    openFile("notes.xyz", "plain words");
    expect(screen.queryByRole("tab", { name: "Preview" })).toBeNull();
    expect(screen.getByText("plain words")).toBeTruthy();
    // A new id with `match` and `render` opens on its preview, with a switch.
    const previews = {
      mermaid: {
        match: { extensions: ["mmd"] },
        label: "Diagram",
        render: ({ text }: { text: string }) => <p>diagram: {text}</p>,
      },
    };
    openFile("diagram.mmd", "graph TD", { previews });
    expect(screen.getByText("diagram: graph TD")).toBeTruthy();
    expect(
      screen
        .getByRole("tab", { name: "Diagram" })
        .getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.getByRole("tab", { name: "Code" })).toBeTruthy();
    // The built-ins still apply.
    openFile("a.csv", "a,b", { previews });
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("asks before previewing past maxBytes, and caps a table's rows", () => {
    const rows = Array.from({ length: 1002 }, (_, i) => `r${i}`).join("\n");
    renderBlock({
      previews: { csv: { maxBytes: 8 } },
      location: { repo: "site", file: "a.csv" },
      file: { data: { path: "a.csv", file: { contents: rows } } },
    });
    expect(screen.queryByRole("table")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show anyway" }));
    expect(screen.getByRole("table")).toBeTruthy();
    expect(
      screen.getByText("Showing the first 1,000 of 1,001 rows"),
    ).toBeTruthy();
  });

  it("moves focus into the view it opens", async () => {
    renderBlock();
    fireEvent.click(screen.getByRole("button", { name: /site/ }));
    await waitFor(() =>
      expect(document.activeElement?.textContent).toMatch(/src/),
    );
  });

  it("keeps the create form in the location", () => {
    const location = { view: "create" as const, mode: "import" as const };
    expect(formatLocation(location)).toBe("view=create&mode=import");
    expect(parseLocation("?view=create&mode=import")).toEqual(location);
  });

  it("puts the token in git's one-off header only when given, and uses $ARTIFACTS_TOKEN otherwise", () => {
    const withToken = defaultCloneCommands({
      repo: { name: "site" },
      remote: "https://x.artifacts.cloudflare.net/git/site.git",
      token: {
        plaintext: "art_secret",
        scope: "read",
        expires_at: "2026-01-01T00:00:00Z",
      },
    });
    expect(withToken.git).toContain(
      "http.https://x.artifacts.cloudflare.net/.extraHeader=Authorization: Bearer art_secret",
    );

    const withoutToken = defaultCloneCommands({
      repo: { name: "site" },
      remote: "https://x.artifacts.cloudflare.net/git/site.git",
    });
    expect(withoutToken.git).toContain("$ARTIFACTS_TOKEN");
    expect(withoutToken.git).not.toContain("art_secret");
  });

  it("hides Clone when onCreateToken is omitted", () => {
    renderBlock({
      repo: {
        data: {
          name: "site",
          remote: "https://x.artifacts.cloudflare.net/git/site.git",
        },
      },
      defaultLocation: { repo: "site" },
    });

    expect(screen.queryByRole("button", { name: "Clone" })).toBeNull();
  });

  it("mints a write token with allowWriteTokens, renders no scope toggle or arrow, copies Git URL via ClipboardText, reuses while open, and never renders plaintext", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const onCreateToken = vi.fn().mockResolvedValueOnce({
      plaintext: "art_write_secret",
      scope: "write" as const,
      expires_at: "2026-01-01T13:57:00Z",
    });

    renderBlock({
      namespace: "acme",
      repo: {
        data: {
          name: "site",
          remote: "https://x.artifacts.cloudflare.net/git/site.git",
        },
      },
      defaultLocation: { repo: "site" },
      onCreateToken,
      allowWriteTokens: true,
    });

    fireEvent.click(screen.getByRole("button", { name: "Clone" }));
    const copyCommand = await screen.findByRole("button", {
      name: "Copy clone command",
    });

    expect(document.querySelector('[data-kumo-part="arrow"]')).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(
      screen.getByText("Mints a 1-hour token on copy. Never shown."),
    ).toBeTruthy();
    expect(screen.getByText("Git URL")).toBeTruthy();

    fireEvent.click(copyCommand);
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining("Authorization: Bearer art_write_secret"),
      );
      const live = screen.getByText(/^Copied · works until .+$/);
      expect(live.tagName).toBe("OUTPUT");
      expect(live.getAttribute("aria-live")).toBe("polite");
    });
    expect(onCreateToken).toHaveBeenCalledTimes(1);
    expect(onCreateToken).toHaveBeenLastCalledWith("write", {
      namespace: "acme",
      repo: "site",
    });
    expect(document.body.textContent).not.toContain("art_write_secret");

    // Copying again while the popover stays open reuses the token.
    fireEvent.click(copyCommand);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(onCreateToken).toHaveBeenCalledTimes(1);

    // Kumo ClipboardText copies the Git URL underneath.
    fireEvent.click(screen.getByRole("button", { name: "Copy Git URL" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenLastCalledWith(
        "https://x.artifacts.cloudflare.net/git/site.git",
      ),
    );
  });

  it("mints a read token and renders no toggle without allowWriteTokens", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const onCreateToken = vi.fn().mockResolvedValue({
      plaintext: "art_readonly_secret",
      scope: "read" as const,
      expires_at: "2026-01-01T13:57:00Z",
    });

    renderBlock({
      namespace: "acme",
      repo: {
        data: {
          name: "site",
          remote: "https://x.artifacts.cloudflare.net/git/site.git",
        },
      },
      defaultLocation: { repo: "site" },
      onCreateToken,
    });

    fireEvent.click(screen.getByRole("button", { name: "Clone" }));
    const copyCommand = await screen.findByRole("button", {
      name: "Copy clone command",
    });

    expect(screen.queryByRole("checkbox")).toBeNull();

    fireEvent.click(copyCommand);
    await waitFor(() => {
      expect(onCreateToken).toHaveBeenCalledWith("read", {
        namespace: "acme",
        repo: "site",
      });
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining("Authorization: Bearer art_readonly_secret"),
      );
    });
    expect(document.body.textContent).not.toContain("art_readonly_secret");
  });

  it("shows a danger banner with Try again on mint error while Git URL still works", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const onCreateToken = vi
      .fn()
      .mockRejectedValueOnce(new Error("Token limit reached"))
      .mockResolvedValueOnce({
        plaintext: "art_retry_secret",
        scope: "read" as const,
        expires_at: "2026-01-01T13:57:00Z",
      });

    renderBlock({
      repo: {
        data: {
          name: "site",
          remote: "https://x.artifacts.cloudflare.net/git/site.git",
        },
      },
      defaultLocation: { repo: "site" },
      onCreateToken,
    });

    fireEvent.click(screen.getByRole("button", { name: "Clone" }));
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Copy clone command",
      }),
    );

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Token limit reached")).toBeTruthy();
    const retry = screen.getByRole("button", { name: "Try again" });
    expect(retry).toBeTruthy();

    // Git URL ClipboardText still works while the primary CTA is in error.
    fireEvent.click(screen.getByRole("button", { name: "Copy Git URL" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        "https://x.artifacts.cloudflare.net/git/site.git",
      ),
    );

    // Retrying mints and copies cleanly.
    fireEvent.click(retry);
    await waitFor(() => {
      expect(writeText).toHaveBeenLastCalledWith(
        expect.stringContaining("Authorization: Bearer art_retry_secret"),
      );
    });
    expect(screen.queryByText("Token limit reached")).toBeNull();
  });

  it("shows initials and marks [bot] authors as agents, with no props", () => {
    renderBlock({
      location: { repo: "site", tab: "commits" },
      commits: {
        data: {
          items: [
            ...commits.data.items,
            {
              hash: "b".repeat(40),
              message: "Bump deps",
              author: { name: "deps[bot]", email: "deps[bot]@example.com" },
              committedAt: "2026-01-02T00:00:00Z",
            },
          ],
        },
      },
    });
    expect(screen.getByText("M")).toBeTruthy();
    const bot = screen.getByText("deps[bot]").parentElement!;
    expect(within(bot).getByText("agent")).toBeTruthy();
  });

  it("asks loadAuthors once for the people getAuthor left open, and keeps the answers", async () => {
    const devon = { name: "Devon Park", email: "devon@example.com" };
    const loadAuthors = vi.fn().mockResolvedValue({
      "maya@example.com": { name: "Maya C.", href: "/people/maya" },
    });
    function Block() {
      const [location, setLocation] = useState<ArtifactsLocation | null>({
        repo: "site",
        tab: "commits",
      });
      return (
        <Artifacts
          tree={tree}
          commits={{
            data: {
              items: [
                ...commits.data.items,
                { ...commits.data.items[0]!, hash: "b".repeat(40) },
                {
                  ...commits.data.items[0]!,
                  hash: "c".repeat(40),
                  author: devon,
                },
              ],
            },
          }}
          location={location}
          onLocationChange={setLocation}
          getAuthor={(person) =>
            person.email === devon.email ? { agent: true } : undefined
          }
          loadAuthors={loadAuthors}
        />
      );
    }
    render(<Block />);

    const link = await screen.findAllByRole("link", { name: "Maya C." });
    expect(link[0]!.getAttribute("href")).toBe("/people/maya");
    // One call for the whole list; Devon was settled by getAuthor.
    expect(loadAuthors).toHaveBeenCalledTimes(1);
    expect(loadAuthors).toHaveBeenCalledWith(
      { people: [commits.data.items[0]!.author] },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    // Files shows the head commit's author from the same answer.
    fireEvent.click(screen.getByRole("tab", { name: /Files/ }));
    expect(screen.getByRole("link", { name: "Maya C." })).toBeTruthy();
    expect(loadAuthors).toHaveBeenCalledTimes(1);
  });

  it("runs a render element's own handler, then the block's", () => {
    const track = vi.fn();
    const onLocationChange = vi.fn();
    render(
      <Artifacts repos={repos} onLocationChange={onLocationChange}>
        <Artifacts.Link
          to={{ repo: "site" }}
          render={<button type="button" aria-label="Open" onClick={track} />}
        >
          Open
        </Artifacts.Link>
      </Artifacts>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(track).toHaveBeenCalled();
    expect(onLocationChange).toHaveBeenCalledWith(
      { repo: "site" },
      { replace: false },
    );
  });

  it("asks before previewing a README past maxBytes", () => {
    renderBlock({
      previews: { markdown: { maxBytes: 8 } },
      location: { repo: "site" },
      readme: {
        data: { path: "README.md", file: { contents: "# Large README" } },
      },
    });
    const readme = screen.getByRole("region", { name: "README.md" });
    expect(
      within(readme).queryByRole("heading", { name: "Large README" }),
    ).toBeNull();
    fireEvent.click(
      within(readme).getByRole("button", { name: "Show anyway" }),
    );
    expect(
      within(readme).getByRole("heading", { name: "Large README" }),
    ).toBeTruthy();
  });

  it("marks the open file's tree row aria-current with several namespaces", () => {
    renderBlock({
      namespace: ["acme-agents", "acme-sites"],
      location: { namespace: "acme-sites", repo: "site", file: "README.md" },
      paths: { data: ["src/index.ts", "README.md"] },
    });
    const treeNav = screen.getByRole("navigation", { name: "Files" });
    const currentRow = within(treeNav).getByRole("button", {
      name: "README.md",
    });
    expect(currentRow.getAttribute("aria-current")).toBe("page");
  });

  it("ignores Enter on an empty phone file sheet search and drops stale recent files", () => {
    const onLocationChange = vi.fn();
    function SheetHarness() {
      const [location, setLocation] = useState<ArtifactsLocation | null>({
        repo: "site",
        file: "old.ts",
      });
      const [branchPaths, setBranchPaths] = useState([
        "old.ts",
        "src/index.ts",
        "README.md",
      ]);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setBranchPaths(["src/index.ts", "README.md"]);
              setLocation({ repo: "site", ref: "other", file: "README.md" });
            }}
          >
            Switch branch
          </button>
          <Artifacts
            tree={tree}
            commits={commits}
            paths={{ data: branchPaths }}
            file={file}
            location={location}
            onLocationChange={(next) => {
              onLocationChange(next);
              setLocation(next);
            }}
          >
            <Artifacts.FileSheet />
          </Artifacts>
        </>
      );
    }
    render(<SheetHarness />);
    // Switch branch so `old.ts` is in recentFiles but absent from `paths`.
    fireEvent.click(screen.getByRole("button", { name: "Switch branch" }));
    fireEvent.click(screen.getByRole("button", { name: /README\.md/ }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).queryByText("old.ts")).toBeNull();

    // Pressing Enter with an empty search box does nothing.
    const search = within(dialog).getByLabelText("Find a file by name");
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onLocationChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();

    // Typing a query and pressing Enter opens the first match.
    fireEvent.change(search, { target: { value: "index" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onLocationChange).toHaveBeenCalledWith({
      repo: "site",
      ref: "other",
      file: "src/index.ts",
    });
  });

  describe("data", () => {
    /** Exposes the root's `refresh` to the test. */
    let refresh = () => {};
    function RefreshHandle() {
      refresh = useArtifacts().refresh;
      return null;
    }
    const failedBanner = (title: string) =>
      screen.getByText(title).closest<HTMLElement>("[role=alert], div")!;
    const isAbove = (a: Element, b: Element) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    it("retries the paged request that failed: Load more, or page 1 after a refresh", async () => {
      const site = { name: "site", last_push_at: null };
      const agent = { name: "agent", last_push_at: null };
      const loadRepos = vi
        .fn()
        .mockResolvedValueOnce({ items: [site], hasMore: true })
        .mockRejectedValueOnce(new Error("Page 2 down"))
        .mockResolvedValueOnce({ items: [agent], hasMore: false })
        .mockRejectedValueOnce(new Error("Refresh down"))
        .mockResolvedValue({ items: [site], hasMore: true });
      render(
        <Artifacts repos={loadRepos}>
          <Artifacts.RepoList />
          <RefreshHandle />
        </Artifacts>,
      );
      await screen.findByText("site");

      fireEvent.click(screen.getByRole("button", { name: "Load more" }));
      await screen.findByText("Page 2 down");
      const list = document.querySelector("[data-artifacts-rows]")!;
      expect(
        isAbove(failedBanner("Couldn't load more repositories"), list),
      ).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(loadRepos).toHaveBeenLastCalledWith(
        expect.objectContaining({ offset: 1 }),
        expect.anything(),
      );
      await screen.findByText("agent");

      // A failed refresh is page 1 with rows on screen: Try again reloads
      // page 1, not the next page, and keeps the pages after it.
      act(() => refresh());
      await screen.findByText("Refresh down");
      expect(screen.getByText("Couldn't load repositories")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      expect(loadRepos).toHaveBeenLastCalledWith(
        expect.objectContaining({ offset: 0 }),
        expect.anything(),
      );
      await waitFor(() =>
        expect(screen.queryByText("Refresh down")).toBeNull(),
      );
      expect(screen.getByText("site")).toBeTruthy();
      expect(screen.getByText("agent")).toBeTruthy();
    });

    it("shows a failed Commits Load more above the list, and retries the same page", async () => {
      const commit = (id: string) => ({
        hash: id.repeat(40),
        message: `Commit ${id}`,
        author: { name: "Maya Chen", email: "maya@example.com" },
        committedAt: "2026-01-01T00:00:00Z",
      });
      const loadCommits = vi
        .fn()
        .mockResolvedValueOnce({ items: [commit("a")], hasMore: true })
        .mockRejectedValueOnce(new Error("History down"))
        .mockResolvedValue({ items: [commit("b")], hasMore: false });
      render(
        <Artifacts
          location={{ repo: "site", tab: "commits" }}
          commits={loadCommits}
        />,
      );
      await screen.findByText("Commit a");

      fireEvent.click(screen.getByRole("button", { name: "Load more" }));
      await screen.findByText("History down");
      const list = document.querySelector(
        "[data-artifacts-part=commits] [data-artifacts-rows]",
      )!;
      expect(isAbove(failedBanner("Couldn't load older commits"), list)).toBe(
        true,
      );
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
      // The next page, with `ref` pinned to the newest commit.
      expect(loadCommits).toHaveBeenLastCalledWith(
        expect.objectContaining({ offset: 1, ref: "a".repeat(40) }),
        expect.anything(),
      );
      await screen.findByText("Commit b");
      expect(screen.queryByText("History down")).toBeNull();
    });

    it("loads what the place and mounted parts ask for, with what that requires, and aborts stale calls", async () => {
      const inFile = {
        location: resolveLocation({ repo: "site", file: "docs/a.md" }),
        creating: false,
        finderOpen: false,
        namespaces: [],
        repo: { namespace: "", repo: "site" },
      };
      expect([...dataDemand(inFile, {})].sort()).toEqual([
        "commits",
        "file",
        "refs",
        "repo",
      ]);
      // A part asking for the README asks for its folder too.
      expect(dataDemand(inFile, { readme: 1 }).has("tree")).toBe(true);

      const loadRepos = vi.fn().mockResolvedValue({ items: [] });
      const signals: Record<string, AbortSignal> = {};
      let finishA: (file: ArtifactsFile) => void = () => {};
      const loadFile = vi.fn(
        ({ path }: { path: string }, { signal }: { signal: AbortSignal }) => {
          signals[path] = signal;
          return path === "a.md"
            ? new Promise<ArtifactsFile>((resolve) => (finishA = resolve))
            : Promise.resolve({ path, file: { contents: "# Bee" } });
        },
      );
      const block = (file: string, sidebar: boolean) => (
        <Artifacts
          location={{ repo: "site", file }}
          repos={loadRepos}
          file={loadFile}
        >
          {sidebar && <Artifacts.RepoList />}
          <Artifacts.FileView />
        </Artifacts>
      );
      const { rerender } = render(block("a.md", false));
      // Inside a repository, nothing on screen lists repositories.
      expect(loadRepos).not.toHaveBeenCalled();
      rerender(block("a.md", true));
      await waitFor(() => expect(loadRepos).toHaveBeenCalledTimes(1));

      // Opening another file aborts the first call; its late answer is dropped.
      rerender(block("b.md", true));
      expect(signals["a.md"].aborted).toBe(true);
      await screen.findByRole("heading", { name: "Bee" });
      act(() => finishA({ path: "a.md", file: { contents: "# Ay" } }));
      expect(screen.queryByRole("heading", { name: "Ay" })).toBeNull();
    });

    it("derives the default branch, an empty repository, the README and the open file in one place", () => {
      const root = deriveRepoState(resolveLocation({ repo: "site" }), {
        refs: { data: { defaultBranch: null, branches: [], tags: [] } },
        repo: { data: { name: "site", default_branch: "trunk" } },
        tree,
        commits: { data: { items: [] } },
      });
      expect(root).toMatchObject({
        defaultBranch: "trunk",
        currentRef: "trunk",
        isEmptyRepo: true,
        readmePath: "README.md",
        openFile: undefined,
      });

      // Off the default branch it isn't empty; a loaded file counts once it
      // is the open one, with or without a leading slash.
      const loaded = { data: { path: "/docs/a.md", file: { contents: "" } } };
      const inFolder = deriveRepoState(
        resolveLocation({ repo: "site", ref: "dev", file: "docs/a.md" }),
        {
          tree: { data: [{ name: "readme.txt", type: "blob" }] },
          commits: { data: { items: [] } },
          file: loaded,
        },
      );
      expect(inFolder).toMatchObject({
        defaultBranch: "main",
        currentRef: "dev",
        isEmptyRepo: false,
        readmePath: "docs/readme.txt",
      });
      expect(inFolder.openFile).toBe(loaded.data);
      expect(
        deriveRepoState(resolveLocation({ repo: "site", file: "b.md" }), {
          file: loaded,
        }).openFile,
      ).toBeUndefined();
    });
  });

  describe("ref choices", () => {
    const sampleRefs = {
      defaultBranch: "trunk",
      branches: [
        { name: "trunk", hash: "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
        { name: "v1", hash: "2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
        { name: "feat/search", hash: "" },
      ],
      tags: [
        { name: "v1", hash: "3333333ccccccccccccccccccccccccccccccccc" },
        { name: "v2.0.0", hash: "4444444ddddddddddddddddddddddddddddddddd" },
      ],
    };

    it("resolves default branch fallbacks and maps the default branch to an empty ref", () => {
      expect(
        resolveDefaultBranch(
          { defaultBranch: "trunk", branches: [], tags: [] },
          { default_branch: "develop" },
        ),
      ).toBe("trunk");
      expect(
        resolveDefaultBranch(
          { defaultBranch: null, branches: [], tags: [] },
          { default_branch: "develop" },
        ),
      ).toBe("develop");
      expect(resolveDefaultBranch(null, null)).toBe("main");
      expect(resolveCurrentRef("", sampleRefs, null)).toBe("trunk");
      expect(resolveCurrentRef("v1", sampleRefs, null)).toBe("v1");
      expect(refForLocation("trunk", "trunk")).toBe("");
      expect(refForLocation("v1", "trunk")).toBe("v1");
    });

    it("builds filtered groups, per-entry hash hints, current commit, and typed custom ref", () => {
      const base = buildRefChoices({
        refs: sampleRefs,
        ref: "",
        query: "",
        labels: ARTIFACTS_DEFAULT_LABELS,
      });
      expect(base.defaultBranch).toBe("trunk");
      expect(base.current).toBe("trunk");
      expect(base.groups.map((group) => group.kind)).toEqual([
        "branches",
        "tags",
      ]);
      // Branch and tag sharing the name `v1` each keep their own short hash.
      expect(base.groups[0].items).toEqual([
        {
          key: "branch:trunk",
          ref: "trunk",
          label: "trunk",
          hint: "Default · 1111111",
          kind: "branch",
          current: true,
        },
        {
          key: "branch:v1",
          ref: "v1",
          label: "v1",
          hint: "2222222",
          kind: "branch",
          current: false,
        },
        {
          key: "branch:feat/search",
          ref: "feat/search",
          label: "feat/search",
          hint: undefined,
          kind: "branch",
          current: false,
        },
      ]);
      expect(base.groups[1].items.map((item) => [item.ref, item.hint])).toEqual(
        [
          ["v1", "3333333"],
          ["v2.0.0", "4444444"],
        ],
      );

      // Filtering narrows branches/tags and adds a `goTo` option for an unlisted ref.
      const filtered = buildRefChoices({
        refs: sampleRefs,
        ref: "abcdef1234567890abcdef1234567890abcdef12",
        query: " v2 ",
        labels: ARTIFACTS_DEFAULT_LABELS,
      });
      expect(filtered.groups.map((group) => group.kind)).toEqual([
        "tags",
        "goTo",
      ]);
      expect(filtered.groups[0].items.map((item) => item.ref)).toEqual([
        "v2.0.0",
      ]);
      expect(filtered.groups[1].items[0]).toMatchObject({
        ref: "v2",
        label: "Go to v2",
        kind: "goTo",
      });

      // An unlisted current commit hash appears in the `commit` group when matched.
      const commitHash = "abcdef1234567890abcdef1234567890abcdef12";
      const onCommit = buildRefChoices({
        refs: sampleRefs,
        ref: commitHash,
        query: "",
        labels: ARTIFACTS_DEFAULT_LABELS,
      });
      expect(onCommit.groups.map((group) => group.kind)).toEqual([
        "branches",
        "tags",
        "commit",
      ]);
      expect(onCommit.groups[2].items[0]).toMatchObject({
        ref: commitHash,
        label: "abcdef1",
        current: true,
      });
    });

    it("shares pick, default-branch normalization, and typed-ref navigation across desktop RefPicker and phone BranchSheet", () => {
      const onLocationChange = vi.fn();
      const { rerender } = render(
        <Artifacts
          tree={tree}
          commits={commits}
          file={file}
          refs={{ data: sampleRefs }}
          location={{ repo: "site", tab: "files", ref: "v1" }}
          onLocationChange={onLocationChange}
        >
          <Artifacts.RefPicker />
          <Artifacts.BranchSheet />
        </Artifacts>,
      );

      // Desktop RefPicker: open, verify branch/tag `v1` keep separate hashes, and pick default branch -> ref: "".
      const trigger = screen.getByRole("combobox", { name: "Branch or tag" });
      fireEvent.click(trigger);
      const listbox = screen.getByRole("listbox");
      expect(within(listbox).getByText("2222222")).toBeTruthy();
      expect(within(listbox).getByText("3333333")).toBeTruthy();
      fireEvent.click(within(listbox).getByText("trunk"));
      expect(onLocationChange).toHaveBeenLastCalledWith(
        {
          repo: "site",
          tab: "files",
          ref: "",
        },
        { replace: false },
      );

      // Phone BranchSheet: open on default branch (`""`), type a custom ref, and press Enter.
      onLocationChange.mockClear();
      rerender(
        <Artifacts
          tree={tree}
          commits={commits}
          file={file}
          refs={{ data: sampleRefs }}
          location={{ repo: "site", tab: "files", ref: "" }}
          onLocationChange={onLocationChange}
        >
          <Artifacts.RefPicker />
          <Artifacts.BranchSheet />
        </Artifacts>,
      );
      fireEvent.click(
        screen.getByRole("button", { name: "Branch or tag: trunk" }),
      );
      const dialog = screen.getByRole("dialog", { name: "Switch branch" });
      expect(within(dialog).getByText("Default · 1111111")).toBeTruthy();
      const search = within(dialog).getByLabelText(
        "Find a branch, tag or commit",
      );
      fireEvent.change(search, { target: { value: "release/9" } });
      fireEvent.keyDown(search, { key: "Enter" });
      expect(onLocationChange).toHaveBeenCalledWith(
        {
          repo: "site",
          tab: "files",
          ref: "release/9",
        },
        { replace: false },
      );
    });
  });

  describe("repo description overflow", () => {
    it("clamps overflowing descriptions to 3 lines, toggles Show more/less, and resets on repo change", () => {
      const longDescription =
        "A very long repository description that overflows three lines in the header.";
      const shortDescription = "Short description.";

      const scrollHeightSpy = vi
        .spyOn(HTMLElement.prototype, "scrollHeight", "get")
        .mockImplementation(function (this: HTMLElement) {
          return this.tagName === "P" && this.textContent === longDescription
            ? 120
            : 20;
        });
      const clientHeightSpy = vi
        .spyOn(HTMLElement.prototype, "clientHeight", "get")
        .mockImplementation(function (this: HTMLElement) {
          return this.tagName === "P" && this.textContent === longDescription
            ? 60
            : 20;
        });
      onTestFinished(() => {
        scrollHeightSpy.mockRestore();
        clientHeightSpy.mockRestore();
      });

      const { rerender } = renderBlock({
        location: { repo: "site" },
        repo: { data: { name: "site", description: longDescription } },
      });

      const paragraph = screen.getByText(longDescription);
      expect(paragraph.className).toContain("line-clamp-3");

      const showMore = screen.getByRole("button", { name: "Show more" });
      expect(showMore.getAttribute("aria-expanded")).toBe("false");

      fireEvent.click(showMore);
      expect(paragraph.className).not.toContain("line-clamp-3");
      const showLess = screen.getByRole("button", { name: "Show less" });
      expect(showLess.getAttribute("aria-expanded")).toBe("true");

      // Navigating to another repo resets expanded state.
      rerender(
        <Artifacts
          repos={repos}
          tree={tree}
          commits={commits}
          file={file}
          location={{ repo: "agent" }}
          repo={{ data: { name: "agent", description: longDescription } }}
        />,
      );
      expect(
        screen
          .getByRole("button", { name: "Show more" })
          .getAttribute("aria-expanded"),
      ).toBe("false");

      // Short descriptions never show the toggle.
      rerender(
        <Artifacts
          repos={repos}
          tree={tree}
          commits={commits}
          file={file}
          location={{ repo: "short" }}
          repo={{ data: { name: "short", description: shortDescription } }}
        />,
      );
      expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Show less" })).toBeNull();
    });
  });

  describe("readonly array props and loaders", () => {
    it("accepts readonly arrays without casts in resources and loaders and never mutates them", async () => {
      const frozenNamespaces = Object.freeze([
        "acme-agents",
        "acme-sites",
      ] as const);
      const frozenRepos = Object.freeze([
        { name: "site", namespace: "acme-sites" },
      ] as const);
      const frozenBranches = Object.freeze([
        { name: "main", hash: "1111111" },
      ] as const);
      const frozenTags = Object.freeze([
        { name: "v1.0.0", hash: "2222222" },
      ] as const);
      const frozenTree = Object.freeze([
        { name: "README.md", type: "blob" as const },
        { name: "src", type: "tree" as const },
      ] as const);
      const frozenPaths = Object.freeze(["README.md", "src/index.ts"] as const);
      const frozenParents = Object.freeze(["0000000"] as const);
      const frozenCommits = Object.freeze([
        {
          hash: "1111111",
          message: "Initial commit",
          author: { name: "Ada", email: "ada@example.com" },
          parents: frozenParents,
          committedAt: "2026-04-01T00:00:00Z",
        },
      ] as const);
      const frozenChangedFiles = Object.freeze([
        { path: "README.md", status: "added" as const },
      ] as const);
      const frozenTokens = Object.freeze([
        {
          id: "tok_1",
          scope: "read" as const,
          state: "active" as const,
          created_at: "2026-04-01T00:00:00Z",
          expires_at: "2026-05-01T00:00:00Z",
        },
        {
          id: "tok_2",
          scope: "write" as const,
          state: "active" as const,
          created_at: "2026-04-02T00:00:00Z",
          expires_at: "2026-05-02T00:00:00Z",
        },
      ] as const);

      const loadAuthors = vi.fn(
        async ({
          people,
        }: {
          people: readonly { name: string; email: string }[];
        }) => {
          void people.length;
          return {};
        },
      );

      // Resource props with readonly arrays.
      const { rerender } = render(
        <Artifacts
          namespace={frozenNamespaces}
          location={{ repo: "site", namespace: "acme-sites", tab: "tokens" }}
          repos={{ data: { items: frozenRepos } }}
          refs={{
            data: {
              defaultBranch: "main",
              branches: frozenBranches,
              tags: frozenTags,
            },
          }}
          tree={{ data: frozenTree }}
          paths={{ data: frozenPaths }}
          commits={{ data: { items: frozenCommits } }}
          commit={{
            data: {
              commit: frozenCommits[0],
              files: frozenChangedFiles,
            },
          }}
          tokens={{ data: frozenTokens }}
          loadAuthors={loadAuthors}
        />,
      );

      expect(screen.getByText("tok_2")).toBeTruthy();

      // Async loader props returning readonly arrays directly (as @cloudflare/artifacts-sdk does).
      rerender(
        <Artifacts
          namespace={frozenNamespaces}
          location={{ repo: "site", namespace: "acme-sites", tab: "files" }}
          repos={async ({ namespaces }) => {
            const _ns: readonly string[] = namespaces;
            void _ns;
            return { items: frozenRepos };
          }}
          refs={async () => ({
            defaultBranch: "main",
            branches: frozenBranches,
            tags: frozenTags,
          })}
          tree={async () => frozenTree}
          paths={async () => frozenPaths}
          commits={async () => ({ items: frozenCommits })}
          commit={async () => ({
            commit: frozenCommits[0],
            files: frozenChangedFiles,
          })}
          tokens={async () => frozenTokens}
          loadAuthors={loadAuthors}
        />,
      );

      expect(await screen.findByText("src")).toBeTruthy();
    });
  });

  describe("desktop path-bar commit info", () => {
    it("shows the inline head commit beside the branch picker at the root and opens the commit on click", () => {
      const onLocationChange = vi.fn();
      renderBlock({
        location: { repo: "site" },
        paths: { data: ["README.md", "src/index.ts"] },
        readme: {
          data: { path: "README.md", file: { contents: "# Site" } },
        },
        onLocationChange,
      });

      const pathBar = document.querySelector<HTMLElement>(
        '[data-artifacts-part="path-bar"]',
      )!;
      const line = pathBar.querySelector<HTMLElement>(
        '[data-artifacts-branch-commit="line"]',
      )!;
      expect(line).toBeTruthy();
      expect(within(line).getByText("Maya Chen")).toBeTruthy();
      expect(within(line).getByText("Add the site")).toBeTruthy();
      expect(within(line).getByText("aaaaaaa")).toBeTruthy();

      fireEvent.click(
        within(line).getByRole("button", { name: "Add the site" }),
      );
      expect(onLocationChange).toHaveBeenCalledWith(
        { repo: "site", ref: "", tab: "commits", commit: "a".repeat(40) },
        { replace: false },
      );
    });

    it("switches to a compact commit chip with tooltip on an open file, loads commits, and opens the commit on click", async () => {
      const onLocationChange = vi.fn();
      const loadCommits = vi.fn().mockResolvedValue(commits.data);
      renderBlock({
        location: { repo: "site", file: "src/index.ts" },
        paths: { data: ["README.md", "src/index.ts"] },
        file: {
          data: { path: "src/index.ts", file: { contents: "export {};" } },
        },
        commits: loadCommits,
        onLocationChange,
      });

      const pathBar = document.querySelector<HTMLElement>(
        '[data-artifacts-part="path-bar"]',
      )!;
      const chip = await within(pathBar).findByRole("button", {
        name: /aaaaaaa/,
      });
      expect(loadCommits).toHaveBeenCalledTimes(1);
      expect(chip.getAttribute("data-artifacts-branch-commit")).toBe("chip");
      expect(chip.getAttribute("title")).toBe("Latest on main · Add the site");

      fireEvent.click(chip);
      expect(onLocationChange).toHaveBeenCalledWith(
        { repo: "site", ref: "", tab: "commits", commit: "a".repeat(40) },
        { replace: false },
      );
    });

    it("renders nothing on the path bar when commits is empty or omitted", () => {
      const { rerender } = renderBlock({
        location: { repo: "site" },
        commits: { data: { items: [] } },
      });
      expect(
        document.querySelector("[data-artifacts-branch-commit]"),
      ).toBeNull();

      rerender(
        <Artifacts
          repos={repos}
          tree={tree}
          location={{ repo: "site", file: "src/index.ts" }}
          file={{
            data: { path: "src/index.ts", file: { contents: "export {};" } },
          }}
        />,
      );
      expect(
        document.querySelector("[data-artifacts-branch-commit]"),
      ).toBeNull();
    });

    it("keeps the inline commit clipped inside its own containing block and yields to expanded search", () => {
      const onLocationChange = vi.fn();
      renderBlock({
        location: { repo: "site" },
        paths: { data: ["README.md", "src/index.ts"] },
        commits: {
          data: {
            items: [
              {
                hash: "a".repeat(40),
                message:
                  "A very long commit subject that must truncate instead of overflowing over the search button",
                author: {
                  name: "Workers AI agent with a long name",
                  email: "agent@example.com",
                },
                committedAt: "2026-01-01T00:00:00Z",
              },
            ],
          },
        },
        onLocationChange,
      });

      const pathBar = document.querySelector<HTMLElement>(
        '[data-artifacts-part="path-bar"]',
      )!;
      const line = pathBar.querySelector<HTMLElement>(
        '[data-artifacts-branch-commit="line"]',
      )!;
      const link = within(line).getByRole("button", {
        name: /A very long commit subject/,
      });
      const containingBlock = link.parentElement!;

      expect(line.className).toContain("min-w-0");
      expect(line.className).toContain("flex-1");
      expect(line.className).toContain("overflow-hidden");
      expect(containingBlock.className).toContain("relative");
      expect(containingBlock.className).toContain("overflow-hidden");

      const trigger = pathBar.querySelector<HTMLButtonElement>(
        "[data-artifacts-finder-trigger]",
      )!;
      expect(line.contains(trigger)).toBe(false);

      fireEvent.click(trigger);
      expect(onLocationChange).not.toHaveBeenCalled();
      expect(
        pathBar.querySelector("[data-artifacts-branch-commit]"),
      ).toBeNull();
      expect(
        pathBar
          .querySelector("[data-artifacts-search]")
          ?.hasAttribute("data-open"),
      ).toBe(true);
    });
  });
});
