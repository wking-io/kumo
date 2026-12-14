import {
  CaretDownIcon,
  CaretRightIcon,
  FolderIcon,
} from "@phosphor-icons/react";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Button } from "../../components/button";
import { LayerDialog } from "../../components/layer-dialog";
import { Toast, useKumoToastManager } from "../../components/toast";
import { cn } from "../../utils/cn";
import { ArtifactsFileIcon } from "./artifacts-file-icon";
import {
  ArtifactsLink,
  useArtifactsView,
  useFileIndex,
  useDirectory,
  useFileSearch,
} from "./artifacts-context";
import type { ArtifactsTreeEntry } from "./artifacts-types";
import type { ArtifactsResource } from "./artifacts-data";
import { useCurrentRef } from "./artifacts-refs";
import {
  ArtifactsFileLabel,
  ArtifactsFileListRetry,
  ArtifactsMatches,
  ArtifactsSheetGroup,
  ArtifactsSheetSearch,
  ArtifactsSkeletonText,
  onRowKeyDown,
  resourceState,
  SHEET_ROW_CLASSES,
  SKELETON_WIDTHS,
} from "./artifacts-shared";
import {
  baseName,
  isSizeLimitError,
  joinPath,
  parentPath,
  refLabel,
} from "./artifacts-utils";

/** `a/b/c.ts` → `["a", "a/b"]`: the folders to open so `c.ts` shows. */
function ancestorsOf(path: string | null | undefined) {
  if (!path) return [];
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}

const byName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

/** Entries one folder shows before "Show all", like the folder view. */
const MAX_TREE_ENTRIES = 1000;

/** The desktop tree and mobile sheet show the same sorted, capped rows. */
function folderEntries(
  entries: readonly ArtifactsTreeEntry[] = [],
  all = false,
) {
  const folders: string[] = [];
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.type === "tree") folders.push(entry.name);
    else if (entry.type !== "gitlink") files.push(entry.name);
  }
  folders.sort(byName);
  files.sort(byName);
  const total = folders.length + files.length;
  if (all) return { folders, files, total, extra: 0 };
  return {
    total,
    folders: folders.slice(0, MAX_TREE_ENTRIES),
    files: files.slice(0, Math.max(0, MAX_TREE_ENTRIES - folders.length)),
    extra: folders.length + files.length - MAX_TREE_ENTRIES,
  };
}

const TREE_ROW_CLASSES =
  "flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-sm text-kumo-default no-underline hover:bg-kumo-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kumo-brand data-current:bg-kumo-tint data-current:font-medium data-shown:bg-kumo-tint data-shown:font-medium";

// A failed index and any failed folders share a single local viewport.
// Register once per failure so dismissing it survives unrelated tree updates.
function FileListError({
  title,
  resource,
}: {
  title: string;
  resource: ArtifactsResource<unknown>;
}) {
  const id = useId();
  const { add, close, update } =
    Toast.useToastManager<ArtifactsResource<unknown>>();
  useEffect(() => {
    const notification = {
      id,
      title,
      variant: "error",
    } as const;
    add(notification);
    return () => close(id);
  }, [add, close, id, title]);
  useEffect(() => {
    update(id, { data: resource });
  }, [id, resource, update]);
  return null;
}

// Toasty's global viewport floats over the page. Compose Kumo's Toast parts
// here so the actions stay below the scrollable rows, even inside the sheet.
function FileTreeToasts({
  sheet = false,
  hidden = false,
}: {
  sheet?: boolean;
  hidden?: boolean;
}) {
  const { labels } = useArtifactsView();
  const { toasts } = useKumoToastManager();
  return (
    <Toast.Viewport
      aria-label={labels.fileNotifications}
      hidden={hidden || !toasts.length}
      className={cn(
        "relative isolate shrink-0 outline-none",
        sheet ? "-mx-1 -mb-1 pt-2" : "px-2.5 pt-2 pb-2.5",
      )}
    >
      {toasts.map((toast) => {
        const resource: ArtifactsResource<unknown> | undefined = toast.data;
        const busy = resource?.isFetching;
        return (
          <Toast.Root
            key={toast.id}
            toast={toast}
            swipeDirection={["right", "left"]}
            data-artifacts-part="tree-toast"
            className={cn(
              "relative rounded-xl bg-kumo-base bg-clip-padding p-3 shadow-lg ring-[0.3px] outline-none select-none",
              "[transform:translate3d(var(--toast-swipe-movement-x,0px),0,0)] [transition:opacity_170ms_ease-out,transform_230ms_cubic-bezier(.22,1,.36,1)] data-[ending-style]:[transform:translateY(12px)] data-[ending-style]:opacity-0 data-[starting-style]:[transform:translateY(12px)] data-[starting-style]:opacity-0 data-[swiping]:transition-none motion-reduce:transition-none",
              "data-[ending-style]:data-[swipe-direction=left]:[transform:translateX(-105%)] data-[ending-style]:data-[swipe-direction=right]:[transform:translateX(105%)]",
              toast.limited && "hidden",
              toast.variant === "error" && "ring-kumo-danger",
              sheet &&
                "min-[375px]:py-[9px] min-[375px]:pr-2.5 min-[375px]:pl-[13px]",
            )}
          >
            <div className="absolute inset-0 rounded-xl bg-kumo-danger-tint/50" />
            <Toast.Content
              className={cn(
                "isolate flex flex-col gap-2.5",
                sheet &&
                  "gap-2 min-[375px]:flex-row min-[375px]:items-center min-[375px]:justify-between min-[375px]:gap-1",
              )}
            >
              <Toast.Title
                className={cn(
                  "min-w-0 text-base leading-[19px] font-[520] tracking-[-0.012em] wrap-anywhere text-kumo-danger",
                  sheet &&
                    "text-[15px] leading-[21px] min-[375px]:text-base min-[375px]:leading-[18px]",
                )}
              />
              <div
                className={cn(
                  "flex shrink-0 items-center justify-end gap-1.5",
                  sheet && "min-[375px]:gap-1",
                )}
              >
                <Toast.Close
                  aria-hidden={false}
                  render={
                    <Button
                      variant="ghost"
                      size="sm"
                      className={cn(
                        "pb-px text-kumo-subtle",
                        sheet && "min-h-[34px] text-base leading-[1.33333]",
                      )}
                    />
                  }
                >
                  {labels.dismiss}
                </Toast.Close>
                {!isSizeLimitError(resource?.error) && (
                  <Button
                    size="sm"
                    variant="outline"
                    className={cn(
                      "min-w-[74px] justify-center fill-kumo-danger pb-px text-kumo-danger ring-kumo-danger/50 hover:bg-kumo-danger/10 hover:text-kumo-danger! hover:ring-kumo-danger/50! disabled:opacity-70",
                      sheet &&
                        "min-h-[34px] min-w-[84px] text-base leading-[1.33333]",
                    )}
                    onClick={() => void resource?.refetch?.()}
                    aria-busy={busy || undefined}
                    disabled={busy || !resource?.refetch}
                  >
                    {busy ? labels.retrying : labels.tryAgain}
                  </Button>
                )}
              </div>
            </Toast.Content>
          </Toast.Root>
        );
      })}
    </Toast.Viewport>
  );
}

export interface ArtifactsFileTreeProps {
  className?: string;
  /**
   * The file to mark as showing. Default `location.file`; a layout that
   * shows a folder's README beside the tree passes the README's path.
   */
  current?: string | undefined;
}

/**
 * Every file at the current ref as a tree, for moving between files. The
 * open file's folders start open and it is marked current.
 * Up and Down move between rows, Right opens a
 * folder and Left closes it.
 */
export function ArtifactsFileTree({
  current,
  className,
}: ArtifactsFileTreeProps) {
  const { location, labels, sidebarOpen } = useArtifactsView();
  const pathIndex = useFileIndex(sidebarOpen);
  const paths = pathIndex?.data;
  const file = current ?? location?.file;
  // The open file's folders, or the open folder and its parents.
  const reveal = file ?? (location?.path ? `${location.path}/` : null);
  const [open, setOpen] = useState(() => new Set(ancestorsOf(reveal)));
  // A file opened elsewhere (Find a file, a link) opens its folders too.
  const [shown, setShown] = useState(reveal);
  if (reveal !== shown) {
    setShown(reveal);
    setOpen((was) => new Set([...was, ...ancestorsOf(reveal)]));
  }
  if (!location) return null;
  const toggle = (path: string, next = !open.has(path)) =>
    setOpen((was) => {
      const set = new Set(was);
      if (next) set.add(path);
      else set.delete(path);
      return set;
    });

  // Keep at least 100px for filenames in the 256px sidebar. Deep trees
  // use smaller steps so parent and child rows still line up by depth.
  let step = 14;
  for (const path of open) step = Math.min(step, 84 / path.split("/").length);
  return (
    <nav
      aria-label={labels.files}
      data-artifacts-part="file-tree"
      aria-busy={(!paths && !pathIndex?.error) || undefined}
      className={cn(
        "relative flex min-h-0 flex-col overflow-hidden",
        className,
      )}
    >
      <Toast.Provider timeout={0} limit={1}>
        <ul
          className="relative m-0 min-h-0 flex-1 [scrollbar-width:thin] list-none overflow-auto overscroll-contain p-1.5"
          data-artifacts-rows=""
        >
          <TreeLevel
            base=""
            depth={0}
            open={open}
            toggle={toggle}
            current={current}
            step={step}
          />
        </ul>
        <FileTreeToasts />
      </Toast.Provider>
    </nav>
  );
}

/** A deep selection may mount after several independent directory requests. */
function revealRow(row: HTMLLIElement | null) {
  const box = row?.closest("[data-artifacts-rows]");
  if (!row || !box) return;
  if (
    row.offsetTop < box.scrollTop ||
    row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight
  ) {
    box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 3);
  }
}

function TreeLevel(state: {
  base: string;
  depth: number;
  open: ReadonlySet<string>;
  toggle: (path: string, next?: boolean) => void;
  current: string | undefined;
  step: number;
}) {
  const { base, depth, open, toggle, current, step } = state;
  const { location, labels, sidebarOpen, queries } = useArtifactsView();
  const [expandedFolder, setExpandedFolder] = useState<string>();
  const folder = useDirectory(base, sidebarOpen);
  const indent = (n: number) => ({ paddingLeft: 8 + n * step });
  if (!location) return null;
  if (!folder?.data) {
    if (folder?.error) {
      if (folder === queries.tree) return null;
      return (
        <FileListError
          title={base ? labels.openFolderFailed(base) : labels.listFilesFailed}
          resource={folder}
        />
      );
    }
    if (queries.paths?.error && !folder) return null;
    return (
      <li aria-hidden className="grid">
        {SKELETON_WIDTHS.slice(0, depth ? 2 : 8).map((width, index) => (
          <div key={index} className="py-1 pr-2" style={indent(depth)}>
            <ArtifactsSkeletonText width={width} delay={index * 0.08} />
          </div>
        ))}
      </li>
    );
  }
  const { folders, files, extra, total } = folderEntries(
    folder.data,
    expandedFolder === base,
  );
  return (
    <>
      {folders.map((name) => {
        const path = base ? `${base}/${name}` : name;
        const expanded = open.has(path);
        return (
          <li key={`d:${name}`}>
            <button
              type="button"
              data-artifacts-row=""
              aria-expanded={expanded}
              className={TREE_ROW_CLASSES}
              style={indent(depth)}
              onClick={() => toggle(path)}
              onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
                if (event.key === "ArrowRight" && !expanded) {
                  event.preventDefault();
                  toggle(path, true);
                } else if (event.key === "ArrowLeft" && expanded) {
                  event.preventDefault();
                  toggle(path, false);
                } else {
                  onRowKeyDown(event);
                }
              }}
            >
              <CaretRightIcon
                className={cn(
                  "size-3 shrink-0 text-kumo-subtle transition-transform motion-reduce:transition-none",
                  expanded && "rotate-90",
                )}
              />
              <FolderIcon
                weight="fill"
                className="size-4 shrink-0 text-kumo-brand"
              />
              <span className="truncate">{name}</span>
            </button>
            {expanded && (
              <ul className="m-0 list-none p-0">
                <TreeLevel {...state} base={path} depth={depth + 1} />
              </ul>
            )}
          </li>
        );
      })}
      {files.map((name) => {
        const path = base ? `${base}/${name}` : name;
        return (
          <li
            key={`f:${name}`}
            ref={
              sidebarOpen && path === (current ?? location.file)
                ? revealRow
                : undefined
            }
          >
            <ArtifactsLink
              to={{ repo: location.repo, ref: location.ref, file: path }}
              // Focus stays here, so the next file is one key away.
              focus={false}
              data-shown={
                current !== undefined && path === current ? "" : undefined
              }
              data-artifacts-row=""
              onKeyDown={onRowKeyDown}
              className={TREE_ROW_CLASSES}
              style={indent(depth)}
            >
              {/* Lines up with the folder names after their caret. */}
              <span className="size-3 shrink-0" />
              <ArtifactsFileIcon path={path} className="size-4" />
              <ArtifactsFileLabel name={name} />
            </ArtifactsLink>
          </li>
        );
      })}
      {extra > 0 && (
        <li
          className="py-1 pr-2 text-xs text-pretty text-kumo-subtle"
          style={indent(depth + 1)}
        >
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setExpandedFolder(base)}
          >
            {labels.showAllEntries(total)}
          </Button>
        </li>
      )}
    </>
  );
}

/**
 * Below 640px, in place of the breadcrumbs, the tree and Find a file: one
 * button showing only the current file or folder name that opens a
 * Kumo `LayerDialog` sheet. The sheet has Find a file on top, the files
 * opened recently, then the open folder's entries; folders drill in, and
 * picking a file closes it.
 */
export function ArtifactsFileSheet({ className }: { className?: string }) {
  const { queries, location, labels, repoState } = useArtifactsView();
  const [open, setOpen] = useState(false);
  // Picking a file sends focus into it, so closing must not pull it back.
  const picked = useRef(false);
  const place = location
    ? `${location.ref}\n${location.file ?? location.path}`
    : "";
  const [shown, setShown] = useState(place);
  const ref = useCurrentRef();
  if (place !== shown) {
    setShown(place);
    setOpen(false);
  }
  if (!location) return null;
  // A folder shows its README as the open file, so the button names that.
  const file = location.file ?? repoState.readmePath;
  const path = file ?? location.path;
  const name = baseName(path) || location.repo;
  const count = queries.paths?.data?.length;

  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        icon={
          file ? (
            <ArtifactsFileIcon path={file} className="size-5" />
          ) : (
            <FolderIcon />
          )
        }
        className={cn("min-w-0 justify-start px-3", className)}
        aria-label={labels.filesButton(path || location.repo)}
        aria-haspopup="dialog"
        onClick={() => {
          picked.current = false;
          setOpen(true);
        }}
      >
        <ArtifactsFileLabel
          key={name}
          name={name}
          className="flex-1 font-medium"
        />
        <CaretDownIcon className="size-4 shrink-0 text-kumo-subtle" />
      </Button>
      <LayerDialog open={open} onOpenChange={setOpen}>
        <LayerDialog.Content finalFocus={() => !picked.current}>
          <LayerDialog.Title>{labels.files}</LayerDialog.Title>
          <LayerDialog.Description>
            <span className="block text-pretty">
              {count === undefined
                ? refLabel(ref)
                : labels.fileSheetDescription(refLabel(ref), count)}
            </span>
          </LayerDialog.Description>
          <LayerDialog.Body>
            <FileSheetBody
              start={location.file ? parentPath(location.file) : location.path}
              current={file}
              onPick={() => {
                picked.current = true;
                setOpen(false);
              }}
            />
          </LayerDialog.Body>
        </LayerDialog.Content>
      </LayerDialog>
    </>
  );
}

function SheetPath({ base, go }: { base: string; go: (path: string) => void }) {
  const { location, labels } = useArtifactsView();
  if (!location) return null;
  const crumbs = base ? base.split("/") : [];
  return (
    <nav
      aria-label={labels.path}
      className="flex flex-wrap items-center gap-x-1 pt-3 pb-1 text-xs font-medium text-kumo-subtle"
    >
      {[location.repo, ...crumbs].map((part, index) => {
        const target = crumbs.slice(0, index).join("/");
        const last = index === crumbs.length;
        return (
          <span
            key={target}
            className="flex min-w-0 items-center gap-x-1 wrap-anywhere"
          >
            {index > 0 && <span aria-hidden>/</span>}
            {last ? (
              <span aria-current="location" className="text-kumo-default">
                {part}
              </span>
            ) : (
              <button
                type="button"
                className="-my-1.5 cursor-pointer py-1.5 text-kumo-link hover:underline focus-visible:underline focus-visible:outline-none"
                onClick={() => go(target)}
              >
                {part}
              </button>
            )}
          </span>
        );
      })}
    </nav>
  );
}

/** Mounted while the sheet is open, so `paths` loads on first open and the sheet starts fresh each time. */
function FileSheetBody({
  start,
  current,
  onPick,
}: {
  /** The folder to list first: the open file's. */
  start: string;
  current: string | undefined;
  onPick: () => void;
}) {
  const { location, labels, recentFiles } = useArtifactsView();
  useFileIndex();
  const [base, setDir] = useState(start);
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  const [expandedFolder, setExpandedFolder] = useState<string>();
  const folder = useDirectory(base, !searching);
  const search = useFileSearch(query);
  const paths = search?.data;
  const known = useMemo(() => new Set(paths), [paths]);
  const rows = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    // The folder row tapped is gone: focus the new folder's first row.
    if (!moved.current || !folder?.data) return;
    moved.current = false;
    rows.current?.querySelector<HTMLElement>("[data-artifacts-row]")?.focus();
  }, [base, folder?.data]);
  if (!location) return null;

  const sheetSkeleton = (
    <div className="grid gap-4 py-3">
      {SKELETON_WIDTHS.slice(0, 6).map((width, index) => (
        <ArtifactsSkeletonText
          key={index}
          width={width / 2}
          delay={index * 0.08}
        />
      ))}
    </div>
  );
  const pending = searching
    ? search?.isLoading
      ? resourceState(search, {
          title: labels.readFileListFailed,
          loadingLabel: labels.readingFileList,
          skeleton: sheetSkeleton,
        })
      : null
    : resourceState(folder, {
        title: base ? labels.openFolderFailed(base) : labels.listFilesFailed,
        loadingLabel: labels.readingFileList,
        skeleton: sheetSkeleton,
      });

  const go = (next: string) => {
    moved.current = true;
    setDir(next);
  };
  const fileRow = (path: string, folderPath?: string) => (
    <li key={path}>
      <ArtifactsLink
        to={{ repo: location.repo, ref: location.ref, file: path }}
        onClick={onPick}
        data-artifacts-row=""
        data-shown={path === current ? "" : undefined}
        onKeyDown={onRowKeyDown}
        className={SHEET_ROW_CLASSES}
      >
        <ArtifactsFileIcon path={path} className="size-5" />
        <span className="grid min-w-0 flex-1">
          <ArtifactsFileLabel name={baseName(path)} />
          {folderPath && (
            <span className="truncate text-sm font-normal text-kumo-subtle">
              {folderPath}
            </span>
          )}
        </span>
      </ArtifactsLink>
    </li>
  );

  const recent = recentFiles
    .filter(
      (path) => path !== current && (!search?.complete || known.has(path)),
    )
    .slice(0, 3);
  const { folders, files, extra, total } = folderEntries(
    folder?.data,
    expandedFolder === base,
  );

  return (
    <div className="flex h-[calc(85dvh-8.5rem-env(safe-area-inset-bottom,0px))] min-h-0 flex-col text-pretty [&>*:first-child]:shrink-0">
      <ArtifactsSheetSearch
        value={query}
        onValueChange={setQuery}
        label={labels.findFileByName}
        placeholder={labels.findFile}
        onKeyDown={(event) => {
          if (event.key === "Enter" && searching) {
            rows.current
              ?.querySelector<HTMLElement>("[data-artifacts-row]")
              ?.click();
          }
        }}
      />
      <div className="-mx-4 min-h-0 flex-1 [scrollbar-width:none] overflow-auto overscroll-contain px-4">
        {!searching && pending && <SheetPath base={base} go={go} />}
        {pending ?? (
          <div ref={rows} data-artifacts-rows="">
            {searching ? (
              <>
                <ArtifactsMatches
                  key={query}
                  query={query}
                  paths={paths}
                  complete={search?.complete}
                  foldersRead={search?.foldersRead}
                  walking={search?.walking}
                  onKeepSearching={search?.keepSearching}
                  row={(path) => fileRow(path, parentPath(path))}
                />
                {search?.inlineError && (
                  <ArtifactsFileListRetry
                    onRetry={search.retryInline}
                    retrying={search.retrying}
                  />
                )}
              </>
            ) : (
              <>
                <ArtifactsSheetGroup title={labels.recentFiles}>
                  {recent.map((path) => fileRow(path, parentPath(path)))}
                </ArtifactsSheetGroup>
                <SheetPath base={base} go={go} />
                {folder?.data?.length === 0 && (
                  <p className="m-0 py-6 text-center text-sm text-kumo-subtle">
                    {labels.emptyFolder}
                  </p>
                )}
                <ul className="m-0 list-none p-0">
                  {folders.map((entry) => (
                    <li key={`d:${entry}`}>
                      <button
                        type="button"
                        data-artifacts-row=""
                        onKeyDown={onRowKeyDown}
                        className={SHEET_ROW_CLASSES}
                        onClick={() => go(joinPath(base, entry))}
                      >
                        <FolderIcon
                          weight="fill"
                          className="size-5 shrink-0 text-kumo-brand"
                        />
                        <span className="min-w-0 flex-1 truncate">{entry}</span>
                        <CaretRightIcon className="size-4 shrink-0 text-kumo-subtle" />
                      </button>
                    </li>
                  ))}
                  {files.map((entry) => fileRow(joinPath(base, entry)))}
                </ul>
                {extra > 0 && (
                  <p className="m-0 py-2 text-xs text-kumo-subtle">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setExpandedFolder(base)}
                    >
                      {labels.showAllEntries(total)}
                    </Button>
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <Toast.Provider timeout={0} limit={1}>
        <FileTreeToasts sheet hidden={searching} />
      </Toast.Provider>
    </div>
  );
}
