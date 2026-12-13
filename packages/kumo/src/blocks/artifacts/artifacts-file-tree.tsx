import {
  CaretDownIcon,
  CaretRightIcon,
  FileIcon,
  FolderIcon,
  TreeViewIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Banner } from "../../components/banner";
import { Button } from "../../components/button";
import { LayerDialog } from "../../components/layer-dialog";
import { Popover } from "../../components/popover";
import { cn } from "../../utils/cn";
import { ArtifactsLink, useArtifacts, useFileIndex } from "./artifacts-context";
import type { ArtifactsResource } from "./artifacts-data";
import { useCurrentRef } from "./artifacts-refs";
import {
  ArtifactsLoading,
  ArtifactsSheetGroup,
  ArtifactsSheetSearch,
  ArtifactsSkeletonText,
  onRowKeyDown,
  resourceState,
  SHEET_BODY_CLASSES,
  SHEET_ROW_CLASSES,
  SKELETON_WIDTHS,
} from "./artifacts-shared";
import {
  baseName,
  findPaths,
  joinPath,
  parentPath,
  refLabel,
} from "./artifacts-utils";

interface TreeFolder {
  folders: Map<string, TreeFolder>;
  files: string[];
}

/** Every path as nested folders. */
function buildTree(paths: readonly string[]): TreeFolder {
  const root: TreeFolder = { folders: new Map(), files: [] };
  for (const path of paths) {
    const parts = path.split("/");
    let folder = root;
    for (const part of parts.slice(0, -1)) {
      let next = folder.folders.get(part);
      if (!next) {
        next = { folders: new Map(), files: [] };
        folder.folders.set(part, next);
      }
      folder = next;
    }
    folder.files.push(parts[parts.length - 1]!);
  }
  return root;
}

/** `a/b/c.ts` → `["a", "a/b"]`: the folders to open so `c.ts` shows. */
function ancestorsOf(path: string | null | undefined) {
  if (!path) return [];
  const parts = path.split("/").slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}

const byName = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true });

/** Entries one folder shows before "use Find a file", like the folder view. */
const MAX_TREE_ENTRIES = 1000;

/** The desktop tree and mobile sheet show the same sorted, capped rows. */
function folderEntries(folder: TreeFolder) {
  const folders = [...folder.folders.keys()];
  const files = [...folder.files];
  folders.sort(byName);
  files.sort(byName);
  return {
    folders: folders.slice(0, MAX_TREE_ENTRIES),
    files: files.slice(0, Math.max(0, MAX_TREE_ENTRIES - folders.length)),
    extra: folders.length + files.length - MAX_TREE_ENTRIES,
  };
}

const TREE_ROW_CLASSES =
  "flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-sm text-kumo-default no-underline hover:bg-kumo-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kumo-brand data-current:bg-kumo-tint data-current:font-medium data-shown:bg-kumo-tint data-shown:font-medium";

/** Indent per level; no token fits a depth-based inset. */
const indent = (depth: number) => ({ paddingLeft: 8 + depth * 14 });

/** Keep retry below the message in the narrow tree and file sheet. */
function FileListError({
  title,
  resource,
  showIcon = false,
}: {
  title: string;
  resource: ArtifactsResource<unknown>;
  showIcon?: boolean;
}) {
  const { labels } = useArtifacts();
  return (
    <Banner
      role="alert"
      variant="error"
      className="mb-1.5 gap-2 px-3 py-2 text-sm wrap-anywhere"
      icon={showIcon && <WarningCircleIcon weight="fill" />}
      title={title}
      description={
        <div className="grid justify-items-start gap-2">
          {resource.error?.message && <span>{resource.error.message}</span>}
          {resource.refetch && (
            <Banner.Action
              variant="secondary"
              loading={Boolean(resource.isFetching)}
              onClick={resource.refetch}
            >
              {labels.tryAgain}
            </Banner.Action>
          )}
        </div>
      }
    />
  );
}

/** A failed full index need not prevent navigation within the current folder. */
function FolderLinks({ onPick }: { onPick?: () => void }) {
  const { queries, location, props, labels, repoState } = useArtifacts();
  if (!location || !props.tree) return null;
  const { repo, ref, path } = location;
  const tree = queries.tree;
  if (!tree?.data) {
    if (!tree?.error) return <ArtifactsLoading />;
    // On a folder the main view already shows its load error.
    return location.file ? (
      <FileListError
        title={path ? labels.openFolderFailed(path) : labels.listFilesFailed}
        resource={tree}
        showIcon={Boolean(onPick)}
      />
    ) : null;
  }
  return (
    <ul className="m-0 list-none p-0" data-artifacts-rows="">
      {tree.data.slice(0, MAX_TREE_ENTRIES).map((entry) => {
        const folder = entry.type === "tree";
        if (entry.type === "gitlink" || (!folder && !props.file)) return null;
        const target = joinPath(path, entry.name);
        const Icon = folder ? FolderIcon : FileIcon;
        return (
          <li key={entry.name}>
            <ArtifactsLink
              to={
                folder
                  ? { repo, ref, path: target }
                  : { repo, ref, file: target }
              }
              onClick={onPick}
              onKeyDown={onRowKeyDown}
              data-artifacts-row=""
              data-shown={target === repoState.readmePath ? "" : undefined}
              className={cn(
                onPick ? SHEET_ROW_CLASSES : TREE_ROW_CLASSES,
                !onPick && "pl-2",
              )}
            >
              <Icon
                weight={folder ? "fill" : "regular"}
                className={cn(
                  "size-4 shrink-0",
                  folder ? "text-kumo-brand" : "text-kumo-subtle",
                )}
              />
              <span className="truncate">{entry.name}</span>
            </ArtifactsLink>
          </li>
        );
      })}
    </ul>
  );
}

export interface ArtifactsFileTreeProps {
  /** Pause index requests while the sidebar is collapsed. */
  active?: boolean;
  className?: string;
  /**
   * The file to mark as showing. Default `location.file`; a layout that
   * shows a folder's README beside the tree passes the README's path.
   */
  current?: string | undefined;
}

/**
 * Every file at the current ref as a tree, for moving between files. The
 * open file's folders start open and it is marked current. Reads `paths`;
 * without it, renders nothing. Up and Down move between rows, Right opens a
 * folder and Left closes it.
 */
export function ArtifactsFileTree({
  active = true,
  current,
  className,
}: ArtifactsFileTreeProps) {
  const { location, props, labels } = useArtifacts();
  const pathIndex = useFileIndex(active);
  const paths = pathIndex?.data;
  const tree = useMemo(() => buildTree(paths ?? []), [paths]);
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
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    // Scroll the tree, not the page, to the open file.
    const row = box.current?.querySelector<HTMLElement>(
      "[data-current], [data-shown]",
    );
    if (!box.current || !row) return;
    const top = row.offsetTop - box.current.clientHeight / 3;
    if (
      row.offsetTop < box.current.scrollTop ||
      row.offsetTop > box.current.scrollTop + box.current.clientHeight
    ) {
      box.current.scrollTop = Math.max(0, top);
    }
  }, [file, paths]);

  if (!location || !props.paths) return null;
  const toggle = (path: string, next = !open.has(path)) =>
    setOpen((was) => {
      const set = new Set(was);
      if (next) set.add(path);
      else set.delete(path);
      return set;
    });

  const level = (folder: TreeFolder, base: string, depth: number) => {
    const { folders, files, extra } = folderEntries(folder);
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
                  {level(folder.folders.get(name)!, path, depth + 1)}
                </ul>
              )}
            </li>
          );
        })}
        {files.map((name) => {
          const path = base ? `${base}/${name}` : name;
          return (
            <li key={`f:${name}`}>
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
                <FileIcon className="size-4 shrink-0 text-kumo-subtle" />
                <span className="truncate">{name}</span>
              </ArtifactsLink>
            </li>
          );
        })}
        {extra > 0 && (
          <li
            className="py-1 pr-2 text-xs text-kumo-subtle"
            style={indent(depth + 1)}
          >
            {labels.moreEntries(extra)}
          </li>
        )}
      </>
    );
  };

  return (
    <nav
      ref={box}
      aria-label={labels.files}
      data-artifacts-part="file-tree"
      aria-busy={(!paths && !pathIndex?.error) || undefined}
      className={cn("overflow-y-auto p-1.5", className)}
    >
      {pathIndex?.error && (
        <FileListError title={labels.readFileListFailed} resource={pathIndex} />
      )}
      {paths ? (
        <ul className="relative m-0 list-none p-0" data-artifacts-rows="">
          {level(tree, "", 0)}
        </ul>
      ) : pathIndex?.error ? (
        <FolderLinks />
      ) : (
        <div aria-hidden className="grid">
          {SKELETON_WIDTHS.slice(0, 8).map((width, index) => (
            <div key={index} className="py-1 pr-2" style={indent(0)}>
              <ArtifactsSkeletonText width={width} delay={index * 0.08} />
            </div>
          ))}
        </div>
      )}
    </nav>
  );
}

/**
 * From `sm` to `lg`, where the tree has no column: a button in the file bar
 * that opens it in a popover. Picking a file closes it. Phones use the path
 * bar's file button instead.
 */
export function ArtifactsFileTreeButton() {
  const { location, props, labels } = useArtifacts();
  const [open, setOpen] = useState(false);
  const file = location?.file;
  const [shown, setShown] = useState(file);
  if (file !== shown) {
    setShown(file);
    setOpen(false);
  }
  if (!props.paths) return null;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            size="sm"
            shape="square"
            variant="ghost"
            className="shrink-0 @max-[640px]/artifacts:hidden @min-[1024px]/artifacts:hidden"
            icon={<TreeViewIcon />}
            aria-label={labels.files}
            title={labels.files}
          />
        }
      />
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6}>
          <Popover.Popup className="w-[min(20rem,calc(100vw-2rem))] p-0">
            <ArtifactsFileTree className="max-h-[60vh]" />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

// =============================================================================
// FileSheet: changing file on a phone
// =============================================================================

/**
 * Below `sm`, in place of the breadcrumbs, the tree and Find a file: one
 * button naming what is open (its folder muted, the name bold) that opens a
 * Kumo `LayerDialog` sheet. The sheet has Find a file on top, the files
 * opened recently, then the open folder's entries; folders drill in, and
 * picking a file closes it. Reads `paths`; without it, renders nothing.
 */
export function ArtifactsFileSheet({ className }: { className?: string }) {
  const { queries, location, props, labels, repoState } = useArtifacts();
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
  if (!location || !props.paths) return null;
  // A folder shows its README as the open file, so the button names that.
  const file = location.file ?? repoState.readmePath;
  const path = file ?? location.path;
  const folder = parentPath(path);
  const name = baseName(path) || location.repo;
  const count = queries.paths?.data?.length;

  return (
    <>
      <Button
        variant="secondary"
        size="lg"
        icon={file ? <FileIcon /> : <FolderIcon />}
        className={cn("min-w-0 justify-start px-3", className)}
        aria-label={labels.filesButton(path || location.repo)}
        aria-haspopup="dialog"
        onClick={() => {
          picked.current = false;
          setOpen(true);
        }}
      >
        <span className="flex min-w-0 flex-1 items-baseline">
          {/* The folder gives way first, so the name stays readable. */}
          {folder && (
            <span className="min-w-0 shrink-[999] truncate text-kumo-subtle">
              {folder}/
            </span>
          )}
          <span className="min-w-0 truncate font-medium">{name}</span>
        </span>
        <CaretDownIcon className="size-4 shrink-0 text-kumo-subtle" />
      </Button>
      <LayerDialog open={open} onOpenChange={setOpen}>
        <LayerDialog.Content finalFocus={() => !picked.current}>
          <LayerDialog.Title>{labels.files}</LayerDialog.Title>
          {count !== undefined && (
            <LayerDialog.Description>
              {labels.fileSheetDescription(refLabel(ref), count)}
            </LayerDialog.Description>
          )}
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
  const { location, labels, recentFiles } = useArtifacts();
  const pathIndex = useFileIndex();
  const paths = pathIndex?.data;
  const known = useMemo(() => new Set(paths), [paths]);
  const tree = useMemo(() => buildTree(paths ?? []), [paths]);
  const [dir, setDir] = useState(start);
  const [query, setQuery] = useState("");
  const rows = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    // The folder row tapped is gone: focus the new folder's first row.
    if (!moved.current) return;
    moved.current = false;
    rows.current?.querySelector<HTMLElement>("[data-artifacts-row]")?.focus();
  }, [dir]);
  if (!location) return null;

  if (pathIndex?.error && !paths) {
    return (
      <div className={SHEET_BODY_CLASSES}>
        <FileListError
          title={labels.readFileListFailed}
          resource={pathIndex}
          showIcon
        />
        <FolderLinks onPick={onPick} />
      </div>
    );
  }
  const pending = resourceState(pathIndex, {
    title: labels.readFileListFailed,
    loadingLabel: labels.readingFileList,
    skeleton: (
      <div className="grid gap-4 py-3">
        {SKELETON_WIDTHS.slice(0, 6).map((width, index) => (
          <ArtifactsSkeletonText
            key={index}
            width={width / 2}
            delay={index * 0.08}
          />
        ))}
      </div>
    ),
  });

  const go = (next: string) => {
    moved.current = true;
    setDir(next);
  };
  // The folder to list; one missing from `paths` falls back to the root.
  let folder = tree;
  let base = "";
  for (const part of dir ? dir.split("/") : []) {
    const next = folder.folders.get(part);
    if (!next) {
      folder = tree;
      base = "";
      break;
    }
    folder = next;
    base = joinPath(base, part);
  }
  const crumbs = base ? base.split("/") : [];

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
        <FileIcon className="size-5 shrink-0 text-kumo-subtle" />
        <span className="grid min-w-0 flex-1">
          <span className="truncate">{baseName(path)}</span>
          {folderPath && (
            <span className="truncate text-sm font-normal text-kumo-subtle">
              {folderPath}
            </span>
          )}
        </span>
      </ArtifactsLink>
    </li>
  );

  const searching = query.trim() !== "";
  const found = searching ? findPaths(paths ?? [], query) : [];
  const recent = recentFiles
    .filter((path) => path !== current && known.has(path))
    .slice(0, 3);
  const { folders, files, extra } = folderEntries(folder);

  return (
    <div className={SHEET_BODY_CLASSES}>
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
      {pending ?? (
        <div ref={rows} data-artifacts-rows="">
          {searching ? (
            found.length === 0 ? (
              <p className="m-0 py-6 text-center text-sm text-kumo-subtle">
                {labels.noFileMatches(query.trim())}
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {found.map((path) => fileRow(path, parentPath(path)))}
              </ul>
            )
          ) : (
            <>
              <ArtifactsSheetGroup title={labels.recentFiles}>
                {recent.map((path) => fileRow(path, parentPath(path)))}
              </ArtifactsSheetGroup>
              <nav
                aria-label={labels.path}
                className="flex flex-wrap items-center gap-x-1 pt-3 pb-1 text-xs font-medium text-kumo-subtle"
              >
                {[location.repo, ...crumbs].map((part, index) => {
                  const target = crumbs.slice(0, index).join("/");
                  const last = index === crumbs.length;
                  return (
                    <span key={target} className="flex items-center gap-x-1">
                      {index > 0 && <span aria-hidden>/</span>}
                      {last ? (
                        <span
                          aria-current="location"
                          className="text-kumo-default"
                        >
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
                  {labels.moreEntries(extra)}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
