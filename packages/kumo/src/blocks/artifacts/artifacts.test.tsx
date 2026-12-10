import { forwardRef, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  LinkProvider,
  type LinkComponentProps,
} from "../../utils/link-provider";
import {
  Artifacts,
  formatLocation,
  parseLocation,
  type ArtifactsLocation,
  type ArtifactsProps,
} from "./artifacts";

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

function renderBlock(props: Partial<ArtifactsProps> = {}) {
  return render(
    <Artifacts repos={repos} tree={tree} commits={commits} {...props} />,
  );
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
    const file = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValue({ path: "README.md", file: { contents: "# Hello" } });

    renderBlock({ defaultLocation: { repo: "site", file: "README.md" }, file });

    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(file).toHaveBeenCalledWith(
      { repo: "site", ref: "", path: "README.md" },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(await screen.findByText("Network down")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Hello" })).toBeTruthy();
    expect(file).toHaveBeenCalledTimes(2);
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
    };
    expect(formatLocation(location)).toBe(
      "repo=site&ref=feature/x&file=src/a%20b.ts",
    );
    expect(parseLocation(`#${formatLocation(location)}`)).toEqual({
      repo: "site",
      tab: "files",
      ref: "feature/x",
      path: "src",
      file: "src/a b.ts",
      commit: null,
    });
    expect(parseLocation("")).toBeNull();
  });
});
