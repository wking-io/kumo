# Artifacts defaults

The CLI copies the browser into the application. Keep one complete read path.
For a different layout or a smaller feature set, edit the copied source.

## Read contract

- One repository reader handles an empty query and full search. Match across
  the authorized scope before paging. Preserve the list while a search runs.
- Use folder entries for metadata and a complete path index for file search.
  The sidebar, folder list, mobile picker and finder open the same file at
  the current revision. Show more results in groups of 50.
- Resolve branches from metadata and refs. A null default branch confirms
  an empty repository. Offer Clone there only with permission and a usable
  remote. Never issue a token until the viewer asks for one.
- Open commit details by hash, even when no history has loaded.
- Collect all authorized token pages before sorting. Revoke separately.

## Permissions and recovery

Default to read-only. Expose actions for the viewer’s permissions and check
authorization again on the server. Open create or import directly when only
one is available. When both are allowed the header offers a menu and the empty
state offers two buttons. A stale create link can return to the list.

Use a centered error with a secondary action when there is no content. If a
refresh fails, keep the rows and show a compact banner. If a continuation fails,
retry that page from the pagination button. Translate known error codes to
user-facing messages and keep raw diagnostics out of the UI.

See [verification](./DEMO.md) and the [SDK brief](./SDK.md).
