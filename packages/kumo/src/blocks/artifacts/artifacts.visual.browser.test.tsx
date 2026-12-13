import { expect, test, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { Artifacts } from "./artifacts";

test("the desktop file sidebar gives its width to the open file and restores expanded folders", async () => {
  await page.viewport(1280, 780);
  const paths = vi.fn(async () => ["src/main.ts", "docs/guide.md"]);
  const file = vi.fn(async () => ({
    path: "src/main.ts",
    file: { contents: "export const value = 1;" },
  }));
  const screen = await render(
    <Artifacts
      defaultLocation={{ repo: "site", file: "src/main.ts" }}
      paths={paths}
      file={file}
    />,
  );
  const sidebar = screen.getByRole("navigation", { name: "Files" });
  const viewer = screen.getByRole("region", { name: "Contents of main.ts" });
  const collapse = screen.getByRole("button", {
    name: "Collapse file sidebar",
  });
  const expand = screen.getByRole("button", { name: "Expand file sidebar" });
  await sidebar.getByRole("button", { name: "docs" }).click();
  await expect.element(sidebar.getByText("guide.md")).toBeVisible();
  const before = viewer.element().getBoundingClientRect();
  const column = document.getElementById(
    collapse.element().getAttribute("aria-controls")!,
  )!;
  expect(column.contains(sidebar.element())).toBe(true);
  const width = column.getBoundingClientRect().width;
  await expect.element(collapse).toHaveAttribute("aria-expanded", "true");
  await collapse.click();
  expect(column).not.toBeVisible();
  await expect.element(expand).toHaveAttribute("aria-expanded", "false");
  await expect.element(expand).toHaveFocus();
  expect(viewer.element().getBoundingClientRect().width).toBeCloseTo(
    before.width + width,
    0,
  );
  await userEvent.keyboard("{Enter}");
  await expect.element(sidebar.getByText("guide.md")).toBeVisible();
  expect(viewer.element().getBoundingClientRect().width).toBe(before.width);
  expect(paths).toHaveBeenCalledTimes(1);
  expect(file).toHaveBeenCalledTimes(1);
});

test("an index error stacks retry above the folder links and leaves the README in place", async () => {
  await page.viewport(1100, 780);
  const paths = vi
    .fn()
    .mockRejectedValueOnce(new Error("The file index is offline."))
    .mockResolvedValue(["README.md", "src/index.ts"]);
  const screen = await render(
    <Artifacts
      defaultLocation={{ repo: "docs" }}
      tree={async () => [
        { name: "src", type: "tree" },
        { name: "README.md", type: "blob" },
      ]}
      file={async () => ({
        path: "README.md",
        file: { contents: "# Build notes" },
      })}
      paths={paths}
    />,
  );
  const sidebar = screen.getByRole("navigation", { name: "Files" });
  const message = sidebar.getByText("The file index is offline.");
  const retry = sidebar.getByRole("button", { name: "Try again" });
  const heading = screen.getByRole("heading", { name: "Build notes" });
  await expect.element(message).toBeVisible();
  await expect.element(sidebar.getByText("src")).toBeVisible();
  await expect.element(heading).toBeVisible();
  const before = heading.element().getBoundingClientRect();
  expect(retry.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    message.element().getBoundingClientRect().bottom,
  );
  expect(sidebar.element().scrollWidth).toBe(sidebar.element().clientWidth);
  await retry.click();
  await expect.element(message).not.toBeInTheDocument();
  await expect.element(sidebar.getByText("src")).toBeVisible();
  const after = heading.element().getBoundingClientRect();
  expect([after.x, after.y]).toEqual([before.x, before.y]);
});

test("single repository keeps Clone and the action menu beside its title", async () => {
  await page.viewport(720, 780);
  const screen = await render(
    <Artifacts
      defaultLocation={{ repo: "docs" }}
      repo={async () => ({
        name: "docs",
        remote: "https://example.com/docs.git",
      })}
      tree={async () => []}
      onCreateToken={vi.fn()}
      onForkRepo={vi.fn()}
      onDeleteRepo={vi.fn()}
    />,
  );
  const actions = screen.getByRole("button", { name: "Repository actions" });
  const clone = screen.getByRole("button", { name: "Clone" });
  await expect.element(clone).toBeEnabled();
  await expect.element(actions).toBeVisible();
  await expect
    .element(screen.getByText("Repositories"))
    .not.toBeInTheDocument();
  await clone.click();
  await expect.element(page.getByText("Copy clone command")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect
    .element(page.getByText("Copy clone command"))
    .not.toBeInTheDocument();
  await actions.click();
  await expect
    .element(page.getByRole("menuitem", { name: "Fork" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("menuitem", { name: "Delete" }))
    .toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
});

for (const width of [390, 1280]) {
  test(`390px browser in a ${width}px viewport defers paths and exposes file actions`, async () => {
    await page.viewport(width, 780);
    const paths = vi.fn(async () => ["notes.txt", "sibling.txt"]);
    const screen = await render(
      <div style={{ width: 390, overflow: "hidden" }}>
        <Artifacts
          defaultLocation={{ repo: "docs", file: "notes.txt" }}
          repo={async () => ({ name: "docs" })}
          file={async () => ({
            path: "notes.txt",
            file: { contents: "Test bytes" },
          })}
          paths={paths}
          onCreateToken={vi.fn()}
        />
      </div>,
    );
    const files = screen.getByRole("button", { name: "Files: notes.txt" });
    await expect.element(files).toBeVisible();
    const root = files.element().closest("[data-artifacts-root]")!;
    const bounds = root.getBoundingClientRect();
    for (const button of root.querySelectorAll("button")) {
      expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(
        bounds.right + 1,
      );
    }
    expect(paths).not.toHaveBeenCalled();
    await screen.getByRole("button", { name: "Repository actions" }).click();
    const actions = page.getByRole("dialog", { name: "Repository actions" });
    await expect
      .element(actions.getByRole("button", { name: "Clone" }))
      .toBeVisible();
    await expect.element(actions.getByText("Copy path")).toBeVisible();
    await expect.element(actions.getByText("Download")).toBeVisible();
    // The sheet can still be sliding up. Activate Close from the keyboard.
    const close = actions.getByRole("button", { name: "Close" });
    close.element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(actions).not.toBeInTheDocument();
    expect(paths).not.toHaveBeenCalled();
    await files.click();
    await expect.poll(() => paths.mock.calls.length).toBe(1);
    await expect.element(page.getByText("sibling.txt")).toBeVisible();
  }, 10000);
}
