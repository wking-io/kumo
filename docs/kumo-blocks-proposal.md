# Kumo blocks that understand the tools they display

**Design exploration.** The commands and manifest below are proposals. Today, [`kumo add`](../packages/kumo/src/command-line/commands/add.ts) copies editable source, rewrites imports and asks before overwriting an existing block.

The [follow-up experiment](./kumo-agent-interfaces.md) explores terminal harnesses, mobile apps and hosts that generate their own UI. It separates reading data from asking someone to interact with it.

Imagine asking a coding agent to **give every read-only tool in this server a useful interface**. Before changing any code, the agent shows working previews fed by fixtures, the tools it would leave alone and the reasons. The developer picks the views they want. Each becomes ordinary React source in their app. Six months later, Kumo can tell them which views a change to a tool will break.

The unit worth sharing is a **tested view of a task**. One block can supply several views. A repository list, a file preview and a full repository browser need different amounts of data, space and permission.

## Start from either end

A developer who knows the block can keep typing `kumo add Artifacts`. An agent that knows only the task can search by intent. An agent that knows the data can start from a local export of MCP `tools/list`. Matching should never invoke the tools.

```sh
kumo search "browse git repositories" --json
kumo match tools.json --target mcp-app --json
```

For a hypothetical server, the human output might read as follows.

```text
list_repos     Ready to preview   Artifacts / repositories   items[].name available
get_file       Needs mapping      Artifacts / file           Is body UTF-8 or base64?
get_usage      Needs units        Time series                Seconds or milliseconds?
delete_repo    Excluded           Destructive action         No action binding
explain_build  Keep text          No structured output       Existing answer works
```

The most useful line might be the question about units. A chart can typecheck, render beautifully and give the wrong answer.

```sh
kumo add Artifacts --view repositories --target mcp-app \
  --tool list_repos --from tools.json --plan --json > plan.json
kumo preview --plan plan.json
kumo apply plan.json
kumo check --json
```

The developer reviews a preview and a diff. The agent gets the same plan as versioned JSON, with paths, package changes, field mappings, permissions, file fingerprints, diagnostics and checks. Machine mode never prompts. A changed input invalidates the plan. Reapplying an identical result is a no-op. Applying a plan recomputes allowed changes from pinned sources and checks all paths before writing.

## What Kumo could automate

| The author supplies once                                                                                      | Kumo derives and verifies                                                                            | The project owns                                                              |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Purpose, alternatives, a compact entry point, required data, optional actions, fixtures and expected behavior | Public props, source imports, packages, styles, type checks, affected views and target-specific glue | Data adapters, user-facing edits, authorization and which actions are exposed |

For instance, a block author could attach this short declaration to an ordinary React view. The input schema is shared by the adapter, preview and checks.

```ts
defineView({
  id: "Artifacts/repositories",
  purpose: "Find repositories in a returned page",
  input: repositoryPageSchema,
  entry: "./repositories.view.tsx",
  targets: ["web", "mcp-app"],
  actions: [],
  modelContext: ["selectedRepos"],
  fixtures: { populated, empty, malformed },
  checks: ["filters loaded rows", "shows no write controls"],
});
```

For this view the minimum input is `{ items: { name: string }[] }`. Description and branch are optional. The author decides whether the rows navigate. A compatible shape earns a preview. An explicit project mapping can make future matches automatic. A weak match like a generic array of names needs context. When a schema is absent, a fixture can illustrate a candidate, but it cannot prove compatibility.

**Resolve supporting components per view.** Trace imports from that entry point. Copy local files and shared helpers once, import Kumo primitives from the installed package, check peer versions, and include the CSS and assets needed by the target. Explain every inclusion, such as `repositories → filter → Input`. Compile a clean consumer to catch missing exports. A prop set to `false` does not remove static imports. Today’s [Artifacts entry](../packages/kumo/src/blocks/artifacts/artifacts.tsx) imports both the list and full browser, and [its rows](../packages/kumo/src/blocks/artifacts/artifacts-repo-list.tsx) navigate. A compact result needs an independently importable view with inert rows. Extract the useful shared rendering first.

## Two different ways to support agents

**While building.** Generate compact answers for the installed version and this workspace. Search returns a few candidates, when each fits and what it needs. `kumo doc Artifacts --json` should point to the local import, the smallest working example, and where to customize it. For “change the empty state”, point to [the labels file](../packages/kumo/src/blocks/artifacts/artifacts-labels.tsx). For “change keyboard navigation”, point to [the shared row handler](../packages/kumo/src/blocks/artifacts/artifacts-shared.tsx). Prefer an existing local fork over adding a duplicate. A skill can teach this workflow. A registry MCP server can expose the same search, planning and preview functions to clients without shell access.

**While using the app.** A tool call returns data. A prebuilt view renders it. A web app can supply [Artifacts loaders](../packages/kumo/src/blocks/artifacts/artifacts-types.ts) for drilling into a repository. An inline MCP App can filter the page it already received without a second call. A text client still gets the result. The model need only choose a tool, with no JSX generation at request time.

**Let the user point.** Select two repositories and ask “Compare these.” A view can share just the selected identifiers through [`ui/update-model-context`](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) on supporting hosts. Show what will be shared, clear stale selections when results change and offer copyable names if the host declines. The same pattern works for a chart’s selected time range or two versions of a deployment. A selection never authorizes a write.

Kumo itself could ship the first example. A developer asks for a repository picker in chat, sees live block previews on sample data, selects one and asks the coding agent to install it. Only a workspace-aware agent applies the reviewed local plan.

For a server the project controls, keep `list_repos` available for ordinary reads. Generate a companion `pick_repos` tool with `_meta.ui.resourceUri`, a matching `ui://` HTML resource and a small adapter that validates `structuredContent`. An existing tool dedicated to presentation can carry the resource directly. For a remote tool with no editable server, offer a local preview or an explicit wrapper project. A tool listing alone cannot change the remote registration. See the [MCP Apps build guide](https://modelcontextprotocol.io/extensions/apps/build) and [OpenAI’s data and rendering guidance](https://developers.openai.com/plugins/build/chatgpt-ui#separate-data-processing-from-ui-rendering).

Put host connection, cancellation, resizing, theme, locale, safe areas and malformed results in a shared module. [Cloudflare’s MCP server](https://github.com/cloudflare/mcp/blob/main/docs/mcp-apps.md) already has a React/Kumo shell and paired tool and view contracts. Pilot an adapter there before creating a second shell. Keep server-specific policy in the server. Start with no extra network origins or tool calls. Require explicit wiring, user confirmation where appropriate and server authorization for mutations. Never infer permission from a callback name.

## Own the code and keep receiving fixes

Support [shadcn registry items](https://ui.shadcn.com/docs/registry/registry-item-json) as a distribution format. Export usable files, dependencies and styles in standard fields. Put optional view metadata in `meta.kumo`. Test the export with both installers. Ordinary third-party items can start as source-only installs, with verified views added later. The [research note](./kumo-blocks-research.md) covers existing shadcn capabilities and the update workflow.

On install, record the source revision, transform version, options, paths and exact post-transform base, either stored or reproducibly retrievable by digest. On `kumo update Artifacts --plan`, compare that base with the local fork and the newly transformed source. Stage clean merges for review. Surface overlaps, moved files, missing bases and changed permissions before writes. Allow a team to detach. Keep app bindings in their own files.

In a local experiment, Git merged a spacing edit and a separate simulated keyboard fix in the same installed file. When both sides changed spacing, Git reported a conflict. A clean textual merge still needs behavior checks.

## A small first release with a bigger payoff

1. **Make the registry trustworthy.** Comparing public prop names and required flags in this checkout found five discrepancies across three blocks. [DeleteResource](../packages/kumo/src/blocks/delete-resource/delete-resource.tsx) loses two required callbacks. [PageHeader](../packages/kumo/src/blocks/page-header/page-header.tsx) loses `onValueChange` and marks `breadcrumbs` optional. [ResourceListPage](../packages/kumo/src/blocks/resource-list/resource-list.tsx) marks `children` optional. The [generator](../packages/kumo/scripts/component-registry/index.ts) currently selects its [TypeScript reader](../packages/kumo/scripts/component-registry/block-api.ts) only for multi-file blocks. Extend that path and compile the examples against installed files. Separately test required data for each view. All Artifacts props are optional.
2. **Prove one round trip.** Start with `list_repos`. Replay the same fixture through web, a [reference MCP host](https://github.com/modelcontextprotocol/ext-apps/tree/main/examples/basic-host) and text. Test narrow and dark layouts, keyboard filtering, empty, error, cancellation and malformed results. Rename `items[].name` to `slug`. CI should name the affected tool, view and field, propose a mapping, and leave unrelated views untouched.
3. **Prove reuse.** Add a second domain, such as usage charts with explicit units. Ship a shadcn-compatible export and test a customized update. Measure first-pass working installs, unnecessary files, incorrect matches, lost local edits and time to a verified view.

The larger opportunity is a feedback loop. A team can turn a successful local adaptation into a reusable entry with sanitized fixtures and checks. Other teams can discover it from their own tool schemas. A registry can then report which tools have tested interfaces, which need a mapping, and which are best served by text. That report gives the design system a concrete backlog.

For the longer tail of tools, experiment with [Kumo’s existing catalog](../packages/kumo/src/catalog/catalog.ts) to validate a small selection of read-only layouts. Compare that approach against authored views using the same fixtures. If a generic layout works, let the developer save it as editable source. Keep novel actions outside this experiment.
