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
  await page.viewport(1100, 780);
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

test("the narrow desktop at 640px starts closed and keeps a separate sidebar choice from 768px", async () => {
  await page.viewport(1280, 780);
  const file =
    "apps/dashboard/src/features/settings/account-permissions-confirmation-button.test.tsx";
  const paths = vi.fn(async () => [file, "README.md"]);
  const screen = await render(
    <div style={{ width: 639 }}>
      <Artifacts
        defaultLocation={{ repo: "docs", file }}
        file={async () => ({ path: file, file: { contents: "Test bytes" } })}
        paths={paths}
        onCreateToken={vi.fn()}
      />
    </div>,
  );
  const fileButton = screen.getByRole("button", { name: "Files: " + file });
  await expect.element(fileButton).toBeVisible();
  const element = fileButton.element();
  const container = element.closest("[data-artifacts-root]")!.parentElement!;
  expect(paths).not.toHaveBeenCalled();
  // Fractional panel widths round to 640 with clientWidth. The menu must
  // still open the sheet if the desktop actions are hidden.
  container.style.width = "639.75px";
  await screen.getByRole("button", { name: "Repository actions" }).click();
  const actions = page.getByRole("dialog", { name: "Repository actions" });
  await expect.element(actions.getByText("Copy path")).toBeVisible();
  await expect
    .element(actions.getByRole("button", { name: "Clone" }))
    .toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(actions).not.toBeInTheDocument();

  container.style.width = "390px";
  await expect
    .poll(
      () =>
        fileButton
          .element()
          .querySelector('[data-artifacts-part="short-filename"]')?.textContent,
    )
    .toMatch(/^account.*….+\.test\.tsx$/);
  expect(paths).not.toHaveBeenCalled();
  container.style.width = "639px";
  await expect
    .poll(() => fileButton.element().textContent)
    .toBe("account-permissions-confirmation-button.test.tsx");
  container.style.width = "640px";
  const expand = screen.getByRole("button", { name: "Expand file sidebar" });
  const collapse = screen.getByRole("button", {
    name: "Collapse file sidebar",
  });
  const sidebar = screen.getByRole("navigation", { name: "Files" });
  const trail = screen.getByRole("navigation", { name: "Path" });
  await expect.element(expand).toHaveAttribute("aria-expanded", "false");
  await expect.element(sidebar).not.toBeInTheDocument();
  await expect.element(trail).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("button", { name: "Clone" }))
    .toBeVisible();
  expect(element).not.toBeVisible();
  const branch = screen.getByRole("combobox", { name: "Branch or tag: main" });
  await expect.element(branch).toBeVisible();
  expect(branch.element().textContent).toBe("");
  // Both secondary buttons have the same outline, drawn by Kumo's ring.
  expect(getComputedStyle(expand.element()).boxShadow).toBe(
    getComputedStyle(branch.element()).boxShadow,
  );
  const bar = container.querySelector('[data-artifacts-part="path-bar"]')!;
  expect(bar.textContent).toContain(
    "account-permissions-confirmation-button.test.tsx",
  );
  await branch.click();
  await expect
    .element(page.getByRole("option", { name: /main/ }))
    .toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(branch).toHaveFocus();
  expect(paths).not.toHaveBeenCalled();

  container.style.width = "767.75px";
  await expect.element(expand).toBeVisible();
  await expect.element(branch).toBeVisible();
  expect(branch.element().textContent).toBe("");
  await expand.click();
  await expect.element(sidebar).toBeVisible();
  await expect.poll(() => paths.mock.calls.length).toBe(1);
  await collapse.click();

  container.style.width = "768px";
  await expect.element(trail).toBeVisible();
  await expect.element(sidebar).toBeVisible();
  const picker = screen.getByRole("combobox", { name: "Branch or tag" });
  await expect.element(picker).toHaveTextContent("main");
  await expect.element(picker).toBeVisible();
  // Breadcrumbs renders both viewport variants. Measure the visible one.
  const current = trail
    .getByText("account-permissions-confirmation-button.test.tsx")
    .elements()
    .find((item) => item.getClientRects().length > 0)!;
  expect(current).toBeVisible();
  const bounds = trail.element().getBoundingClientRect();
  const filename = current.getBoundingClientRect();
  expect(filename.right).toBeLessThanOrEqual(bounds.right + 1);
  expect(filename.right).toBeGreaterThan(bounds.left);
  expect(current.scrollWidth).toBeLessThanOrEqual(current.clientWidth);

  container.style.width = "640px";
  await expect.element(expand).toBeVisible();
  expect(paths).toHaveBeenCalledTimes(1);
  const find = screen.getByRole("button", { name: "Find a file by name" });
  await find.click();
  await branch.click();
  await expect
    .element(page.getByRole("option", { name: /main/ }))
    .toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(branch).toHaveFocus();
  await find.click();
  const finder = container.querySelector('[data-artifacts-part="finder"]');
  expect(finder).toBeVisible();
  container.style.width = "639px";
  await expect.element(fileButton).toBeVisible();
  await expect.poll(() => finder?.isConnected).toBe(false);
  await expect.element(screen.getByText("Test bytes")).toBeVisible();
}, 10000);

test("the desktop branch name stays visible beside the sidebar toggle and file search", async () => {
  await page.viewport(768, 780);
  const ref = "feature/accounts-dashboard-accessibility/permissions-navigation";
  const file = "apps/ui/src/menu.ts";
  const screen = await render(
    <Artifacts
      defaultLocation={{ repo: "docs", file, ref }}
      paths={async () => [file]}
      file={async () => ({ path: file, file: { contents: "Example" } })}
    />,
  );
  const picker = screen.getByRole("combobox", { name: "Branch or tag" });
  await expect.element(picker).toHaveTextContent(ref);
  await expect
    .element(picker)
    .toHaveAttribute("title", "Branch or tag: " + ref);
  const toggle = screen.getByRole("button", { name: "Collapse file sidebar" });
  const bounds = picker.element().getBoundingClientRect();
  const sidebar = toggle.element().getBoundingClientRect();
  expect(sidebar.height).toBe(bounds.height);
  expect(sidebar.right).toBeLessThan(bounds.left);
  const trail = screen.getByRole("navigation", { name: "Path" });
  expect((trail.element() as HTMLElement).innerText).toContain("menu.ts");
  expect(bounds.right).toBeLessThan(
    trail.element().getBoundingClientRect().left,
  );

  await screen.getByRole("button", { name: "Find a file by name" }).click();
  await expect.element(picker).toHaveTextContent(ref);
  const bar = picker.element().closest('[data-artifacts-part="path-bar"]')!;
  expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth);
  await picker.click();
  await expect
    .element(page.getByRole("option", { name: /main/ }))
    .toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(picker).toHaveFocus();
});

// Check the painted text, not the unabridged accessible name. The
// rightmost glyph must fit inside the clipping box.
function filenameFits(parent: Element, suffix: string) {
  const label = Array.from(
    parent.querySelectorAll('[data-artifacts-part="short-filename"]'),
  ).find(
    (node) => node.getClientRects().length && node.textContent?.includes("…"),
  );
  if (!label) return false;
  const range = document.createRange();
  range.selectNodeContents(label);
  const text = range.getBoundingClientRect();
  const bounds = label.parentElement!.getBoundingClientRect();
  return (
    label.textContent!.split("…").length === 2 &&
    label.textContent!.endsWith(suffix) &&
    text.left >= bounds.left - 0.5 &&
    text.right <= bounds.right + 0.5
  );
}

test("filenames keep one middle ellipsis and their full suffix across tree, breadcrumb and phone widths", async () => {
  await page.viewport(1440, 780);
  const folder =
    "apps/dashboard/src/features/accounts/settings/navigation/buttons/ui";
  const name =
    "account-permissions-confirmation-button-navigation-settings-accessibility.module.css";
  const file = folder + "/" + name;
  const screen = await render(
    <div style={{ width: 768 }}>
      <Artifacts
        defaultLocation={{ repo: "docs", file }}
        file={async () => ({ path: file, file: { contents: "Example" } })}
        paths={async () => [file, folder + "/cloudflare-daily-backup.tar.gz"]}
      />
    </div>,
  );
  const sidebar = screen.getByRole("navigation", { name: "Files" });
  const item = sidebar.getByRole("button", { name });
  await expect.element(item).toBeVisible();
  const panel = item.element().closest("[data-artifacts-root]")!.parentElement!;

  await expect
    .poll(() => filenameFits(item.element(), ".module.css"))
    .toBe(true);
  const archive = sidebar.getByRole("button", {
    name: "cloudflare-daily-backup.tar.gz",
  });
  await expect
    .poll(() => filenameFits(archive.element(), ".tar.gz"))
    .toBe(true);
  const path = screen.getByRole("navigation", { name: "Path" });
  await expect
    .poll(() => filenameFits(path.element(), ".module.css"))
    .toBe(true);
  panel.style.width = "320px";
  const button = screen.getByRole("button", { name: "Files: " + file });
  await expect.element(button).toBeVisible();
  await expect
    .poll(() => filenameFits(button.element(), ".module.css"))
    .toBe(true);
  panel.style.width = "1440px";
  await expect.element(path).toBeVisible();
  await expect.poll(() => path.element().textContent).not.toContain("…");
  expect((path.element() as HTMLElement).innerText).toContain(name);
});

test("the folder popover starts at three folders and keeps links on the selected branch", async () => {
  await page.viewport(1024, 780);
  const ref = "fix/keyboard-navigation";
  const screen = await render(
    <Artifacts
      defaultLocation={{ repo: "docs", file: "apps/ui/src/menu.ts", ref }}
      getHref={(to) => "#" + JSON.stringify(to)}
      file={async () => ({
        path: "apps/ui/src/menu.ts",
        file: { contents: "Example" },
      })}
      tree={async () => [{ name: "menu.ts", type: "blob" }]}
    />,
  );
  const trail = screen.getByRole("navigation", { name: "Path" });
  const toggle = trail.getByRole("button", { name: "Parent folders" });
  await expect.element(trail.getByRole("link", { name: "docs" })).toBeVisible();
  await expect
    .element(trail.getByRole("link", { name: "apps" }))
    .not.toBeInTheDocument();
  await toggle.click();
  const popup = page.getByRole("dialog", { name: "Parent folders" });
  await expect.element(popup).toBeVisible();
  const links = popup.getByRole("link").elements();
  expect(links.map((el) => el.textContent)).toEqual(["apps", "ui", "src"]);
  expect(JSON.parse(links[1]!.getAttribute("href")!.slice(1))).toMatchObject({
    repo: "docs",
    ref,
    path: "apps/ui",
  });
  await userEvent.keyboard("{Escape}");
  await expect.element(toggle).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await popup.getByRole("link", { name: "ui" }).click();
  await expect.element(popup).not.toBeInTheDocument();
  await expect.element(toggle).not.toBeInTheDocument();
  await expect.element(trail.getByRole("link", { name: "apps" })).toBeVisible();
  await screen.getByRole("link", { name: "menu.ts" }).click();
  await expect.element(trail.getByRole("link", { name: "ui" })).toBeVisible();
  await expect.element(toggle).not.toBeInTheDocument();
});

test("a long branch and nested folders never take space from the mobile filename", async () => {
  await page.viewport(390, 780);
  const ref = "feature/" + "nested-".repeat(20) + "navigation";
  const file = "apps/dashboard/features/ui/controls/button.tsx";
  const screen = await render(
    <Artifacts
      defaultLocation={{ repo: "docs", file, ref }}
      paths={async () => [file]}
      file={async () => ({ path: file, file: { contents: "Export" } })}
    />,
  );
  const branch = screen.getByRole("button", { name: "Branch or tag: " + ref });
  const files = screen.getByRole("button", { name: "Files: " + file });
  await expect.element(branch).toBeVisible();
  expect(branch.element().textContent).toBe("");
  expect(files.element().textContent).toBe("button.tsx");
  expect(files.element().getBoundingClientRect().width).toBeGreaterThan(275);
  await branch.click();
  await expect
    .element(page.getByRole("dialog", { name: "Switch branch" }))
    .toBeVisible();
  await userEvent.keyboard("{Escape}");
});

test("recovery actions fit a compact card even with an unbroken repository name", async () => {
  await page.viewport(320, 700);
  const name = "x".repeat(140);
  const screen = await render(
    <div style={{ width: 296 }}>
      <Artifacts
        defaultLocation={{ repo: name }}
        repo={async () => {
          throw new Error("Cannot open " + name);
        }}
        repos={async () => ({ items: [] })}
      />
    </div>,
  );
  const alert = screen.getByRole("alert");
  await expect.element(alert).toBeVisible();
  const bounds = alert.element().getBoundingClientRect();
  for (const label of ["Back to repositories", "Try again"]) {
    const action = alert.getByRole("button", { name: label });
    const rect = action.element().getBoundingClientRect();
    expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
    expect(rect.right).toBeLessThanOrEqual(bounds.right);
  }
});

test("the compact filter and confirmation controls don't shift the next row", async () => {
  await page.viewport(320, 700);
  const screen = await render(
    <div style={{ width: 296 }}>
      <Artifacts
        repos={async () => ({ items: [{ name: "site" }] })}
        onCreateRepo={vi.fn()}
        onRevokeToken={vi.fn()}
        tokens={async () =>
          ["first", "second"].map((id) => ({
            id,
            scope: "write" as const,
            state: "active" as const,
            created_at: "2026-01-01",
            expires_at: "2027-01-01",
          }))
        }
      />
    </div>,
  );
  const row = screen.getByRole("button", { name: /site/ });
  await expect.element(row).toBeVisible();
  const top = row.element().getBoundingClientRect().top;
  await screen.getByRole("button", { name: "Filter repositories" }).click();
  await expect.element(screen.getByRole("searchbox")).toHaveFocus();
  expect(row.element().getBoundingClientRect().top).toBe(top);
  await userEvent.keyboard("{Escape}");
  await row.click();
  await screen.getByRole("button", { name: "Repository actions" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Tokens" })
    .click();
  const revoke = screen.getByRole("button", { name: "Revoke", exact: true });
  await expect.element(revoke.nth(1)).toBeVisible();
  const second = revoke.nth(1).element();
  const before = second.getBoundingClientRect().top;
  await revoke.first().click();
  const confirm = screen.getByRole("button", { name: "Revoke token" });
  const badge = screen.getByText("Active").first();
  expect(confirm.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    badge.element().getBoundingClientRect().bottom,
  );
  expect(second.getBoundingClientRect().top).toBe(before);
}, 10000);

for (const action of ["Fork", "Clone", "Delete repository"]) {
  test(
    "the compact action sheet keeps keyboard focus inside " + action,
    async () => {
      await page.viewport(390, 800);
      const screen = await render(
        <Artifacts
          defaultLocation={{ repo: "site" }}
          repo={async () => ({
            name: "site",
            remote: "https://example.test/site",
          })}
          onForkRepo={vi.fn()}
          onCreateToken={vi.fn()}
          onDeleteRepo={vi.fn()}
        />,
      );
      const trigger = screen.getByRole("button", {
        name: "Repository actions",
      });
      await trigger.click();
      const sheet = page.getByRole("dialog", { name: "Repository actions" });
      const choice = sheet.getByRole("button", { name: action });
      await expect.element(choice).toBeEnabled();
      choice.element().focus();
      await userEvent.keyboard("{Enter}");
      const next = page.getByRole(
        action === "Delete repository" ? "alertdialog" : "dialog",
        { name: /site/ },
      );
      await expect.element(next).toBeVisible();
      // Focus restoration runs when the outgoing popup finishes its animation.
      await expect.element(sheet).not.toBeInTheDocument();
      await expect
        .poll(() => next.element().contains(document.activeElement))
        .toBe(true);
      for (const key of ["{Tab}", "{Shift>}{Tab}{/Shift}"]) {
        await userEvent.keyboard(key);
        expect(next.element().contains(document.activeElement)).toBe(true);
      }
      await userEvent.keyboard("{Escape}");
      await expect.element(trigger).toHaveFocus();
    },
    10000,
  );
}
