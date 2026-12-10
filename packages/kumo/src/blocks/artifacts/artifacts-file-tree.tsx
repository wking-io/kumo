import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  CaretRightIcon,
  FileIcon,
  FolderIcon,
  TreeViewIcon,
} from "@phosphor-icons/react";
import { Button } from "../../components/button";
import { Popover } from "../../components/popover";
import { cn } from "../../utils/cn";
import {
  ArtifactsLink,
  ArtifactsSkeletonText,
  SKELETON_WIDTHS,
  onRowKeyDown,
  renderPart,
  useArtifacts,
  useNeed,
  type PartProps,
} from "./artifacts-context";

interface TreeFolder {
  folders: Map<string, TreeFolder>;
  files: string[];
}

/** Every path as nested folders. */
function buildTree(paths: string[]): TreeFolder {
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
    folder.files.push(parts[parts.length - 1]);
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

const TREE_ROW_CLASSES =
  "flex w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-md py-1 pr-2 text-left text-sm text-kumo-default no-underline hover:bg-kumo-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-kumo-brand data-current:bg-kumo-tint data-current:font-medium data-shown:bg-kumo-tint data-shown:font-medium";

/** Indent per level; no token fits a depth-based inset. */
const indent = (depth: number) => ({ paddingLeft: 8 + depth * 14 });

export interface ArtifactsFileTreeProps extends PartProps<{
  /** The open file, if any. */
  file: string | null | undefined;
}> {
  /**
   * The file to mark as showing. Default `location.file`; a layout that
   * shows a folder's README beside the tree passes the README's path.
   */
  current?: string;
}

/**
 * Every file at the current ref as a tree, for moving between files. The
 * open file's folders start open and it is marked current. Reads `paths`;
 * without it, renders nothing. Up and Down move between rows, Right opens a
 * folder and Left closes it.
 */
export function ArtifactsFileTree({
  current,
  className,
  render,
}: ArtifactsFileTreeProps) {
  const { location, props, labels } = useArtifacts();
  useNeed("paths");
  const paths = props.paths?.data;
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

  if (!location || !props.has.paths) return null;
  const toggle = (path: string, next = !open.has(path)) =>
    setOpen((was) => {
      const set = new Set(was);
      if (next) set.add(path);
      else set.delete(path);
      return set;
    });

  const level = (folder: TreeFolder, base: string, depth: number) => {
    const folders = [...folder.folders.keys()].sort(byName);
    const files = [...folder.files].sort(byName);
    const extra = folders.length + files.length - MAX_TREE_ENTRIES;
    return (
      <>
        {folders.slice(0, MAX_TREE_ENTRIES).map((name) => {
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
        {files
          .slice(0, Math.max(0, MAX_TREE_ENTRIES - folders.length))
          .map((name) => {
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

  return renderPart("nav", {
    render,
    className,
    baseClassName: "overflow-y-auto p-1.5",
    state: { file },
    props: {
      ref: box,
      "aria-label": labels.files,
      "data-artifacts-part": "file-tree",
      "aria-busy": paths ? undefined : true,
      children: paths ? (
        <ul className="relative m-0 list-none p-0" data-artifacts-rows="">
          {level(tree, "", 0)}
        </ul>
      ) : (
        // Rows the height of the real ones, so nothing moves when they come.
        <div aria-hidden className="grid">
          {SKELETON_WIDTHS.slice(0, 8).map((width, index) => (
            <div key={index} className="py-1 pr-2" style={indent(0)}>
              <ArtifactsSkeletonText width={width} delay={index * 0.08} />
            </div>
          ))}
        </div>
      ),
    },
  });
}
ArtifactsFileTree.displayName = "Artifacts.FileTree";

/**
 * Below `lg`, where the tree has no column: a button in the file bar that
 * opens it in a popover. Picking a file closes it.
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
  if (!props.has.paths) return null;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            size="sm"
            shape="square"
            variant="ghost"
            className="lg:hidden"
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
