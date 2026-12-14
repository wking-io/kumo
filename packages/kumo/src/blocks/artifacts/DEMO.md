# Verify the Artifacts block

Run these commands from the repository root with the workspace dependencies installed.

```sh
pnpm --filter @cloudflare/kumo build
pnpm --filter @cloudflare/kumo test src/blocks/artifacts tests/imports/artifacts-install.test.ts
pnpm --filter @cloudflare/kumo exec vp test run --config=vitest.visual-contracts.config.ts src/blocks/artifacts/artifacts.visual.browser.test.tsx
pnpm dev
```

The install test packs Kumo, runs the CLI without `kumo init` in a temporary project and compiles the three examples from `kumo doc Artifacts`. It also checks both React examples against the proposed declarations in the [SDK implementation brief](./SDK.md). It uses the workspace’s React version. The browser tests require Playwright Chromium.

- Open `/blocks/artifacts` on the docs server. In the quick start open **docs**, follow the README link to **config.json** and switch to Code. Check syntax colors and line numbers in light and dark mode.
- In the URL example, fork **beta/docs**. Check the displayed source and destination, then use Back and Forward.
- In the custom layout, go Back to the list, open New repository, switch to Import, cancel and reopen a repository. Check that the sidebar returns.
- In the full demo, switch the API to slow or failing. Check loading, retry and pagination.
- Open `/tests/artifacts-viewports` for the same browser at four viewport sizes. The browser tests also cover a 390 px panel in a wide viewport.

All demos use local data. No account, SDK or credentials are required.
