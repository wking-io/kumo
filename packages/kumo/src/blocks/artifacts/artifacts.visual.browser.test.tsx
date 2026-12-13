import { expect, test, vi } from "vite-plus/test";
import { page } from "vite-plus/test/browser";
import { render } from "vitest-browser-react";
import { Artifacts } from "./artifacts";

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
    await expect.element(actions.getByText("Copy path")).toBeVisible();
    await expect.element(actions.getByText("Download")).toBeVisible();
    // The mobile sheet slides up from the bottom. Wait for the trigger to settle before clicking.
    const close = actions.getByRole("button", { name: "Close" });
    await Promise.all(
      actions
        .element()
        .getAnimations({ subtree: true })
        .map((animation) => animation.finished),
    );
    await close.click();
    await expect.element(actions).not.toBeInTheDocument();
    expect(paths).not.toHaveBeenCalled();
    await files.click();
    await expect.poll(() => paths.mock.calls.length).toBe(1);
    await expect.element(page.getByText("sibling.txt")).toBeVisible();
  }, 10000);
}
