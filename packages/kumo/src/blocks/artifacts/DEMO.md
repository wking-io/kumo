# Artifacts block demo

Working note for reviewers; drop it before the branch becomes an MR.

## Open it

- Docs page with the live demos: http://127.0.0.1:4380/blocks/artifacts
  - The hero runs the whole block on made-up data across `acme-agents` and
    `acme-sites`, listed together with a namespace badge on each row; type a
    namespace in the filter to narrow it. **Demo API** makes it slow, makes it
    fail, or makes older commits fail.
  - In `acme-agents`, `locked-repo` fails to open and `empty-repo` has no
    commits. Both are on page two of the list, under "Load more".
  - Further down the page: resources instead of loaders (with a state
    switch), the three wirings (useState, URL fragment, a router's Link), Shiki,
    react-markdown overriding the built-in Markdown preview with HTML turned on
    (every other type uses the built-ins: data/, docs/runbook.pdf, assets/,
    public/receipt.html), and a custom layout with French labels.
- Screen sizes: http://127.0.0.1:4380/tests/artifacts-viewports shows the
  block at 1920, 1280, 768 and 390 px wide, each in its own iframe so the
  breakpoints see that width. Pick the theme, demo API and starting view at
  the top. Each frame (`/tests/artifacts-frame`) can be opened alone.
- Scratch app, fresh after the review, installed with `kumo init` and
  `kumo add Artifacts`: http://127.0.0.1:4317/
  (`/Users/wking/Developer/work/artifacts-orchestration/kumo-block-sandbox-r2/`).
  Routes: `/` (useState), `/quick` (the docs' five-loader quick start),
  `/hash`, `/router` (the docs' React Router snippet), `/one` (one-repo
  embed) and `/sdk` (the docs' SDK recipe on the SDK's mock transport).
  `extract-snippets.mjs` copies the Next.js, React Router and SDK snippets
  out of the docs page, so `tsc` checks them as written.

## Restart

```sh
cd /Users/wking/Developer/work/kumo/artifacts-block/packages/kumo-docs-astro
pnpm exec astro dev stop             # if one is running
nohup pnpm exec astro dev --port 4380 --host 127.0.0.1 > /tmp/kumo-artifacts-docs.log 2>&1 &
pnpm exec astro dev status           # Astro runs it in the background
```

The docs use the block copy in `src/components/kumo/artifacts/`. After
changing the block in `packages/kumo/src/blocks/artifacts/`, refresh that copy:

```sh
cd /Users/wking/Developer/work/kumo/artifacts-block/packages/kumo
npx tsx scripts/css-build.ts         # copies block sources to dist/blocks-source
cd ../kumo-docs-astro
rm -rf src/components/kumo/artifacts && node ../kumo/dist/command-line/cli.js add Artifacts
```

Scratch app:

```sh
cd /Users/wking/Developer/work/artifacts-orchestration/kumo-block-sandbox-r2
node extract-snippets.mjs && npm run build
nohup npx vite preview --port 4317 --host 127.0.0.1 > /tmp/r2-preview.log 2>&1 &
node review-check.mjs        # walks the review's must-fixes; log in review-check.log
```

If the docs page logs "Outdated Optimize Dep" after the block gains a Kumo
component, restart the docs server.

## Screenshots

After the review: `/Users/wking/Developer/work/artifacts-orchestration/screens/kumo-block-r2/`,
light and dark, 17 views each (new: 15 binary file with no Download, 16 ref
picker search, 17 narrow path bar). Retake them with the docs server running:
`node /Users/wking/Developer/work/artifacts-orchestration/screens/kumo-block-shots-r2.mjs`.
The first pass is in `screens/kumo-block/`.
