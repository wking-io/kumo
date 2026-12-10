# Artifacts block demo

Working note for reviewers; drop it before the branch becomes an MR.

## Open it

- Docs page with the live demos: http://127.0.0.1:4380/blocks/artifacts
  - The hero runs the whole block on made-up data. Use **Namespace** to switch
    between `acme-agents` and `acme-sites`, and **Demo API** to make it slow,
    make it fail, or make older commits fail.
  - In `acme-agents`, `locked-repo` fails to open and `empty-repo` has no
    commits. Both are on page two of the list, under "Load more".
  - Further down the page: resources instead of loaders (with a state
    switch), the three wirings (useState, URL fragment, a router's Link), Shiki
    and react-markdown in the renderer slots, and a custom layout with French
    labels.
- Scratch app installed with `kumo add Artifacts`:
  `/Users/wking/Developer/work/artifacts-orchestration/kumo-block-sandbox/`.
  It has a React Router wiring and a live Artifacts SDK wiring on the SDK's
  mock transport (`/sdk`).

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
cd /Users/wking/Developer/work/artifacts-orchestration/kumo-block-sandbox
npm run build && npx vite preview --port 4317   # http://localhost:4317/sdk
node sdk-check.mjs                              # clicks through the SDK route
```

## Screenshots

`/Users/wking/Developer/work/artifacts-orchestration/screens/kumo-block/`, light and dark,
14 views each. To retake them with the docs server running:
`node /Users/wking/Developer/work/artifacts-orchestration/screens/kumo-block-shots.mjs`.
