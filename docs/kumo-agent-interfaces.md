# When should Kumo show up?

**Make the interaction portable.** A host can generate an excellent chart, and the same host can use a carefully authored picker. Kumo earns its place when a person needs to point at something and the next operation depends on precisely what they meant.

## Three requests about one commit

| Request                              | What the agent needs                                | What the person sees                                           |
| ------------------------------------ | --------------------------------------------------- | -------------------------------------------------------------- |
| How many files changed?              | An accurate count, including omitted files          | A sentence                                                     |
| Explain the cache change             | Old and new values, units and the preview exception | The host might draw a one-minute versus five-minute comparison |
| Let me choose which files to explain | Selectable file identities tied to this revision    | A native prompt, a Kumo picker or a numbered reply             |

Keep `list_changes` useful for all three. Give it a compact text answer and structured facts. Add `pick_files` for the third request. An agent can narrow the candidates before presenting them. A host can still answer the first two requests its own way. The developer controls what the tools offer. The host and model decide when to use them.

This changes the default in the [original CLI proposal](./kumo-blocks-proposal.md). [OpenAI recommends separating reusable data tools and rendering tools](https://developers.openai.com/plugins/build/chatgpt-ui#separate-data-processing-from-ui-rendering). [Claude describes its generated visuals as complementary to interactive connectors](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude). A tool dedicated to comparing or picking is a good place to attach a view. A general read tool is a poor default because agents may call it repeatedly while reasoning.

## What happens in a terminal

The harness owns the screen and keyboard. Choose the simplest supported path for the task.

1. **Native question.** A server can request a few fields through [MCP elicitation](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation). Generate a flat form with a checkbox per file for a short list. [Claude Code](https://code.claude.com/docs/en/mcp#respond-to-mcp-elicitation-requests) documents terminal dialogs. [Codex’s terminal client](https://github.com/openai/codex/pull/64023) implements form prompts and handles unsupported fields. Check the client’s declared capabilities and accept cancellation.
2. **Installed terminal extension.** When you control the harness integration, provide keyboard navigation, a filter and a diff. [Pi exposes custom tool rendering and interactive UI](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md#custom-rendering). A standalone CLI can also own its terminal. An MCP tool writing to stdout cannot take over another client’s terminal.
3. **Text and unattended runs.** A conversational client can ask for file numbers. An unattended command returns a machine-readable `needs_input` result with stable choices and exits. Replaying a selection against a changed revision must fail. Avoid waiting for a person in a background process.
4. **A bigger review.** For hundreds of paths, offer a link to a dedicated review page if the project has one. Make it possible to resume by passing a short selection reference to the next tool call. Cross-device resume needs authenticated server state. Never assume localhost on a phone reaches the developer’s computer.

## What happens in graphical clients

**On a phone**, make the whole row tappable. Put the focused diff below the list and keep a single primary action. Let the host own the conversation, navigation and any expansion. Design for the actual container width, theme, safe area and capabilities. A narrow desktop sidebar should get the same treatment.

**On desktop**, use extra width to keep the candidate list and diff visible together. Keep filters, focus and unchecked drafts local. Commit the selection on an explicit action. In tools that support rich results, the surrounding host can generate its own explanation. [VS Code documents MCP Apps as experimental interactive results](https://code.visualstudio.com/docs/agent-customization/mcp-servers).

**Distribution matters.** [Claude supports interactive connectors on iOS and Android](https://support.claude.com/en/articles/13454812-use-interactive-connectors-in-claude), with additional side panel and full-site features on web and desktop. [ChatGPT’s UI guidance covers mobile apps](https://developers.openai.com/plugins/concepts/ui-guidelines). [Connecting a custom MCP server in ChatGPT is web-only](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt). A local stdio experiment does not establish mobile availability.

## The important difference in timing

In a form flow, the server asks for input while completing a tool request. In an MCP App, the tool has already returned a result when a person uses the embedded picker. The click needs its own route back. Kumo should make this distinction visible in the generated code.

- For “keep these selected for later”, use `ui/update-model-context` when supported. Clear stale context when the selection changes.
- For “explain these now”, use an explicit `ui/message` follow-up if supported. If the host declines, give the person a copyable message.
- For an operation requiring reliable state, save the selection with an authorized server tool. Pass a short reference to the next step and revalidate ownership, revision and permissions. A message or selection is insufficient authorization for a write.

These are separate mechanisms in the [MCP Apps specification](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx). A model-generated view can participate too if its host supports the same tools. Kumo cannot require the host to use its React components when generating a visual.

## What a block author would ship

For a file picker, the author identifies the source of candidates, stable keys, selection limits, optional preview, and the event that completes the task. The CLI can derive a text formatter, simple form, typed selection validator, optional app registration, fixtures and contract tests. Ship the rich React view as editable source. Add a terminal extension only when someone needs richer interaction than a form provides.

The [Artifacts types](../packages/kumo/src/blocks/artifacts/artifacts-types.ts) already distinguish renamed files, incomplete lists and missing parents. Preserve those facts in all presentations. The existing changed-file type supplies paths and status. A real diff needs an additional source for the patch. A partial list must never claim that its visible rows are the complete commit.

## What the local study established

The sample uses four fictional files in one fixed commit. A real Node terminal picker and an MCP form round trip both returned `f1` and `f3` against the same revision. The local SDK client also exercised text fallback, decline and retrieval of the HTML resource. A browser host replayed that result through the official Apps bridge. Tests covered a follow-up with those same file identities, denial, theme and width changes, invalid input and resetting the selection.

The host comparisons use prewritten examples. No third-party accounts were connected. Real mobile distribution, host tool selection and cross-device persistence remain untested. The next useful evaluation is whether people reach the right files with fewer corrections than a plain numbered list. Include prompts where showing a picker at all is a failure.
