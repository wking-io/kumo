import {
  ArrowClockwiseIcon,
  CheckIcon,
  CopyIcon,
  DotsThreeVerticalIcon,
  DownloadSimpleIcon,
  GitForkIcon,
  LockSimpleIcon,
  TerminalIcon,
  TrashIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Banner } from "../../components/banner";
import { Button, type ButtonProps } from "../../components/button";
import { ClipboardText } from "../../components/clipboard-text";
import { Dialog } from "../../components/dialog";
import { DropdownMenu } from "../../components/dropdown";
import { Input } from "../../components/input";
import { LayerDialog } from "../../components/layer-dialog";
import { Loader } from "../../components/loader";
import { Popover } from "../../components/popover";
import { cn } from "../../utils/cn";
import { useActionLifetime, useArtifacts } from "./artifacts-context";
import { repoPath } from "./artifacts-data";
import { canDownload, downloadFile } from "./artifacts-files";
import { SHEET_ROW_CLASSES } from "./artifacts-shared";
import type {
  ArtifactsNewToken,
  ArtifactsRepo,
  ArtifactsTokenScope,
} from "./artifacts-types";
import {
  defaultCloneCommands,
  httpsRemote,
  NAME_MAX_LENGTH,
  NAME_PATTERN,
} from "./artifacts-utils";

function errorText(cause: unknown, fallback: string) {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

/** Kumo Button props the action parts pass to their trigger. */
export type ArtifactsActionButtonProps = Pick<
  ButtonProps,
  "variant" | "size" | "className"
> & {
  /** The trigger's text. */
  label?: string;
};

/** Fork, as a button that opens a dialog asking for the new name. Calls `onForkRepo`, then opens the fork. */
export function ArtifactsForkButton({
  variant,
  size = "sm",
  className,
  label,
}: ArtifactsActionButtonProps) {
  const { location, props, labels } = useArtifacts();
  const [open, setOpen] = useState(false);
  if (!props.onForkRepo || !location) return null;
  return (
    <>
      <Button
        size={size}
        {...(variant && { variant })}
        className={cn(className)}
        icon={<GitForkIcon />}
        onClick={() => setOpen(true)}
      >
        {label ?? labels.fork}
      </Button>
      <ForkDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Delete, as a button that opens a dialog asking to confirm. Calls `onDeleteRepo`, then goes back to the list. */
export function ArtifactsDeleteButton({
  variant = "secondary-destructive",
  size = "sm",
  className,
  label,
}: ArtifactsActionButtonProps) {
  const { location, props, labels } = useArtifacts();
  const [open, setOpen] = useState(false);
  if (!props.onDeleteRepo || !location) return null;
  return (
    <>
      <Button
        size={size}
        {...(variant && { variant })}
        className={cn(className)}
        icon={<TrashIcon />}
        {...(label
          ? { children: label }
          : {
              shape: "square" as const,
              "aria-label": labels.deleteLabel(location.repo),
            })}
        onClick={() => setOpen(true)}
      />
      <DeleteDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Use the same breakpoint as the header, even inside a narrow desktop panel. */
function isCompact(trigger: HTMLElement | null) {
  const root = trigger?.closest<HTMLElement>("[data-artifacts-root]");
  if (root?.clientWidth) {
    const style = getComputedStyle(root);
    return (
      root.clientWidth -
        parseFloat(style.paddingLeft || "0") -
        parseFloat(style.paddingRight || "0") <
      640
    );
  }
  return (
    typeof window.matchMedia === "function" &&
    !window.matchMedia("(min-width: 640px)").matches
  );
}

type RepoDialog = "actions" | "clone" | "fork" | "delete";

/**
 * The ⋮ menu: Fork and Delete (with `onForkRepo`, `onDeleteRepo`), each
 * opening a dialog. Below `sm` the same button opens an action sheet instead:
 * Clone (with `onCreateToken`), Fork and Tokens, then Copy path and Download
 * for the open file, then Delete.
 */
export function ArtifactsRepoMenu({ className }: { className?: string }) {
  const { location, props, labels, repoState } = useArtifacts();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialog, setDialog] = useState<RepoDialog | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!location) return null;
  const hasClone = Boolean(props.onCreateToken);
  const hasDesktopActions = Boolean(props.onForkRepo || props.onDeleteRepo);
  const hasOpenFile = repoState.openFile !== undefined;
  const hasPhoneActions =
    hasDesktopActions || hasClone || Boolean(props.tokens) || hasOpenFile;
  if (!hasPhoneActions) return null;
  const onOpenChange = (open: boolean) => !open && setDialog(null);
  return (
    <>
      <DropdownMenu
        open={menuOpen}
        onOpenChange={(open) => {
          if (open && isCompact(trigger.current)) setDialog("actions");
          else setMenuOpen(open);
        }}
      >
        <DropdownMenu.Trigger
          render={
            <Button
              ref={trigger}
              size="sm"
              shape="square"
              variant="ghost"
              // A thumb-sized target on phones; Button has no per-breakpoint size.
              className={cn(
                !hasDesktopActions && "@min-[640px]/artifacts:hidden",
                "@max-[640px]/artifacts:size-10",
                className,
              )}
              // The same 20px as the back arrow beside it on phones.
              icon={
                <DotsThreeVerticalIcon
                  weight="bold"
                  className="@max-[640px]/artifacts:size-5"
                />
              }
              aria-label={labels.repositoryActions}
              title={labels.repositoryActions}
            />
          }
        />
        <DropdownMenu.Content>
          {props.onForkRepo && (
            <DropdownMenu.Item
              icon={GitForkIcon}
              onClick={() => setDialog("fork")}
            >
              {labels.fork}
            </DropdownMenu.Item>
          )}
          {props.onDeleteRepo && (
            <DropdownMenu.Item
              icon={TrashIcon}
              variant="danger"
              onClick={() => setDialog("delete")}
            >
              {labels.delete}
            </DropdownMenu.Item>
          )}
        </DropdownMenu.Content>
      </DropdownMenu>
      <LayerDialog open={dialog === "actions"} onOpenChange={onOpenChange}>
        <LayerDialog.Content finalFocus={trigger}>
          <LayerDialog.Title>{labels.repositoryActions}</LayerDialog.Title>
          <LayerDialog.Body>
            <RepoActionRows choose={setDialog} />
          </LayerDialog.Body>
        </LayerDialog.Content>
      </LayerDialog>
      {props.onCreateToken && (
        <CloneSheet
          open={dialog === "clone"}
          onOpenChange={onOpenChange}
          finalFocus={trigger}
        />
      )}
      {props.onForkRepo && (
        <ForkDialog
          open={dialog === "fork"}
          onOpenChange={onOpenChange}
          finalFocus={trigger}
        />
      )}
      {props.onDeleteRepo && (
        <DeleteDialog
          open={dialog === "delete"}
          onOpenChange={onOpenChange}
          finalFocus={trigger}
        />
      )}
    </>
  );
}

/** One row of the phone action sheet. */
function SheetAction({
  icon: Icon,
  label,
  hint,
  danger,
  disabled,
  onClick,
}: {
  icon: typeof TerminalIcon;
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={cn(
          SHEET_ROW_CLASSES,
          "disabled:cursor-default disabled:opacity-50",
          danger && "text-kumo-danger",
        )}
      >
        <Icon
          aria-hidden
          className={cn(
            "size-5 shrink-0",
            danger ? "text-kumo-danger" : "text-kumo-subtle",
          )}
        />
        <span className="grid min-w-0 flex-1">
          <span className="truncate">{label}</span>
          {hint && (
            <span className="truncate text-sm text-kumo-subtle">{hint}</span>
          )}
        </span>
      </button>
    </li>
  );
}

/** The action sheet's rows, grouped: the repository, the open file, then Delete on its own. */
function RepoActionRows({
  choose,
}: {
  choose: (next: RepoDialog | null) => void;
}) {
  const { queries, location, props, labels, navigate, repoState } =
    useArtifacts();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!location) return null;
  const file = repoState.openFile;
  const groups: ReactNode[] = [];
  const canClone = Boolean(props.onCreateToken);
  if (canClone || props.onForkRepo || Boolean(props.tokens)) {
    groups.push(
      <ul key="repo" className="m-0 list-none p-0">
        {canClone && (
          <SheetAction
            icon={TerminalIcon}
            label={labels.clone}
            disabled={!queries.repo?.data}
            onClick={() => choose("clone")}
          />
        )}
        {props.onForkRepo && (
          <SheetAction
            icon={GitForkIcon}
            label={labels.fork}
            onClick={() => choose("fork")}
          />
        )}
        {Boolean(props.tokens) && (
          <SheetAction
            icon={LockSimpleIcon}
            label={labels.tokens}
            onClick={() => {
              choose(null);
              navigate(
                { repo: location.repo, ref: location.ref, tab: "tokens" },
                { focus: false },
              );
            }}
          />
        )}
      </ul>,
    );
  }
  if (file) {
    groups.push(
      <ul key="file" className="m-0 list-none p-0">
        <SheetAction
          icon={copied ? CheckIcon : CopyIcon}
          label={copied ? labels.copied : labels.copyPath}
          hint={repoPath(file.path)}
          onClick={() => {
            void navigator.clipboard.writeText(repoPath(file.path)).then(
              () => {
                setCopied(true);
                clearTimeout(timer.current);
                timer.current = setTimeout(() => setCopied(false), 1600);
              },
              () => {},
            );
          }}
        />
        {canDownload(file) && (
          <SheetAction
            icon={DownloadSimpleIcon}
            label={labels.download}
            onClick={() => downloadFile(file)}
          />
        )}
      </ul>,
    );
  }
  if (props.onDeleteRepo) {
    groups.push(
      <ul key="delete" className="m-0 list-none p-0">
        <SheetAction
          icon={TrashIcon}
          label={labels.deleteRepository}
          danger
          onClick={() => choose("delete")}
        />
      </ul>,
    );
  }
  return (
    <>
      {groups.map((group, index) => (
        <div key={index}>
          {index > 0 && <LayerDialog.Separator />}
          {group}
        </div>
      ))}
    </>
  );
}

/** Clone in a LayerDialog: a bottom sheet on phones. */
function CloneSheet({ open, onOpenChange, finalFocus }: ActionDialogProps) {
  const { location, labels } = useArtifacts();
  return (
    <LayerDialog open={open} onOpenChange={onOpenChange}>
      <LayerDialog.Content finalFocus={finalFocus}>
        <LayerDialog.Title>
          {labels.cloneTitle(location?.repo ?? "")}
        </LayerDialog.Title>
        <LayerDialog.Description>
          {labels.cloneDescription}
        </LayerDialog.Description>
        <LayerDialog.Body>
          <div className="grid gap-3.5">{open && <CloneBody size="lg" />}</div>
        </LayerDialog.Body>
      </LayerDialog.Content>
    </LayerDialog>
  );
}

interface ActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where focus goes on close. The menu passes its trigger, since the item that opened the dialog is gone. */
  finalFocus?: RefObject<HTMLElement | null>;
}

const DIALOG_TITLE_CLASSES = "m-0 text-base font-semibold text-kumo-default";

/** Asks for the fork's name. Its form mounts on open, so the name starts as `<repo>-fork` each time. */
function ForkDialog({ open, onOpenChange, finalFocus }: ActionDialogProps) {
  const [pending, setPending] = useState(false);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => !pending && onOpenChange(next)}
    >
      <Dialog className="p-6" finalFocus={finalFocus}>
        <ForkForm
          pending={pending}
          setPending={setPending}
          close={() => onOpenChange(false)}
        />
      </Dialog>
    </Dialog.Root>
  );
}

function ForkForm({
  pending,
  setPending,
  close,
}: {
  pending: boolean;
  setPending: (pending: boolean) => void;
  close: () => void;
}) {
  const { location, props, labels, navigate, target } = useArtifacts();
  const active = useActionLifetime();
  const source = location?.repo ?? "";
  const [name, setName] = useState(
    // Within the limit, still ending in `-fork`.
    `${source.slice(0, NAME_MAX_LENGTH - "-fork".length)}-fork`,
  );
  const [error, setError] = useState<string>();
  const valid = NAME_PATTERN.test(name.trim());
  const nameError = name.trim() && !valid ? labels.nameRule : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || pending || !props.onForkRepo || !target) return;
    setPending(true);
    setError(undefined);
    try {
      const fork = await props.onForkRepo(name.trim(), target);
      if (!active.current) return;
      setPending(false);
      close();
      navigate({ repo: fork.name });
    } catch (cause) {
      setError(errorText(cause, labels.somethingWentWrong));
      setPending(false);
    }
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      <Dialog.Title className={DIALOG_TITLE_CLASSES}>
        {labels.forkTitle(source)}
      </Dialog.Title>
      <Input
        label={labels.forkName}
        maxLength={NAME_MAX_LENGTH}
        required
        spellCheck={false}
        value={name}
        {...(nameError && { error: nameError })}
        onChange={(event) => setName(event.target.value)}
      />
      {error && (
        <Banner variant="error" title={labels.forkFailed} description={error} />
      )}
      <div className="flex justify-end gap-2">
        <Dialog.Close render={<Button disabled={pending} />}>
          {labels.cancel}
        </Dialog.Close>
        <Button
          type="submit"
          variant="primary"
          loading={pending}
          disabled={!valid}
        >
          {labels.forkRepository}
        </Button>
      </div>
    </form>
  );
}

/**
 * Asks to confirm by typing the repository name, aligned with Kumo's
 * DeleteResource block; uses `alertdialog` so an outside click does not close it.
 */
function DeleteDialog({ open, onOpenChange, finalFocus }: ActionDialogProps) {
  const { location, props, labels, navigate, target } = useArtifacts();
  const active = useActionLifetime();
  const [confirmationInput, setConfirmationInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const copyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const name = location?.repo ?? "";
  const isConfirmed = confirmationInput === name && name.length > 0;

  const reset = () => {
    setConfirmationInput("");
    setCopied(false);
    clearTimeout(copyTimer.current);
    setError(undefined);
  };

  const handleCopy = () => {
    void navigator.clipboard.writeText(name).then(
      () => {
        setCopied(true);
        clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(false), 1500);
      },
      () => {},
    );
  };

  const remove = async (event: FormEvent) => {
    event.preventDefault();
    if (!isConfirmed || pending || !props.onDeleteRepo || !target) return;
    setPending(true);
    setError(undefined);
    try {
      await props.onDeleteRepo(name, target);
      if (!active.current) return;
      setPending(false);
      reset();
      onOpenChange(false);
      navigate(null);
    } catch (cause) {
      setError(errorText(cause, labels.somethingWentWrong));
      setPending(false);
    }
  };

  return (
    <Dialog.Root
      role="alertdialog"
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <Dialog className="p-0" finalFocus={finalFocus}>
        <div className="flex items-center justify-between gap-2 border-b border-kumo-line px-6 py-4">
          <Dialog.Title className="m-0 min-w-0 truncate text-lg font-semibold text-kumo-default">
            {labels.deleteTitle(
              target?.namespace ? `${target.namespace}/${name}` : name,
            )}
          </Dialog.Title>
          <Dialog.Close
            render={({
              "aria-labelledby": _labelledBy,
              title: _title,
              ...closeProps
            }) => (
              <Button
                {...closeProps}
                className={cn(closeProps.className)}
                variant="ghost"
                shape="square"
                size="sm"
                aria-label={labels.close}
                disabled={pending}
              >
                <XIcon size={18} />
              </Button>
            )}
          />
        </div>

        <form onSubmit={remove}>
          <div className="flex flex-col gap-4 p-6">
            <div className="flex flex-col gap-2">
              {error && (
                <Banner
                  icon={<WarningCircleIcon />}
                  variant="error"
                  title={labels.deleteFailed}
                  description={error}
                />
              )}
              <Dialog.Description className="m-0 max-w-prose text-base text-pretty text-kumo-subtle">
                {labels.deleteDescription}
              </Dialog.Description>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-1.5 text-base">
                <span className="min-w-0 break-words">
                  {labels.deleteInstruction(
                    <button
                      type="button"
                      className="group inline max-w-full rounded-md bg-kumo-tint px-2 py-1 font-mono text-sm font-semibold break-all hover:cursor-pointer hover:bg-kumo-fill"
                      onClick={handleCopy}
                      aria-label={labels.copyToClipboard(name)}
                    >
                      {name}
                      {copied ? (
                        <CheckIcon
                          size={12}
                          weight="bold"
                          className="ml-1.5 inline"
                        />
                      ) : (
                        <CopyIcon
                          size={12}
                          weight="bold"
                          className="ml-1.5 inline text-kumo-subtle group-hover:text-kumo-default"
                        />
                      )}
                    </button>,
                  )}
                </span>
              </div>
              <Input
                placeholder={name}
                value={confirmationInput}
                onChange={(event) => setConfirmationInput(event.target.value)}
                disabled={pending}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-label={labels.deleteConfirmLabel(name)}
                className="w-full"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-kumo-line px-6 py-4">
            <Dialog.Close
              render={(closeProps) => (
                <Button
                  {...closeProps}
                  className={cn(closeProps.className)}
                  variant="secondary"
                  disabled={pending}
                >
                  {labels.cancel}
                </Button>
              )}
            />
            <Button
              type="submit"
              variant="destructive"
              disabled={!isConfirmed || pending}
              loading={pending}
            >
              {labels.deleteRepository}
            </Button>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  );
}

// =============================================================================
// CloneButton: Primary CTA ("Copy clone command") + Kumo ClipboardText Git URL
// =============================================================================

const COPIED_RESET_MS = 2500;

function ClonePanel({
  repo,
  size = "base",
}: {
  repo: ArtifactsRepo;
  size?: "base" | "lg";
}) {
  const { queries, props, labels, target, namespace } = useArtifacts();
  const { onCreateToken, allowWriteTokens } = props;
  const active = useActionLifetime();
  const [token, setToken] = useState<ArtifactsNewToken>();
  const [minting, setMinting] = useState(false);
  const [tokenError, setTokenError] = useState<string>();
  const [copiedText, setCopiedText] = useState<string>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const remote = httpsRemote(repo.remote);

  if (!remote) {
    return (
      <Banner
        variant="error"
        title={labels.noRemote}
        description={labels.noRemoteDescription}
      />
    );
  }

  const activeScope: ArtifactsTokenScope = allowWriteTokens ? "write" : "read";

  const copyWithToken = async () => {
    if (minting || !onCreateToken || !target) return;
    let minted: ArtifactsNewToken | undefined =
      token?.scope === activeScope && Date.parse(token.expires_at) > Date.now()
        ? token
        : undefined;
    setTokenError(undefined);
    if (!minted) setMinting(true);

    const getCommand = async () => {
      if (!minted) {
        const created = await onCreateToken(activeScope, target);
        if (
          !active.current ||
          created.scope !== activeScope ||
          !(Date.parse(created.expires_at) > Date.now())
        ) {
          throw new Error(labels.tokenFailed);
        }
        queries.tokens?.refetch?.();
        minted = created;
        setToken(created);
      }
      const input = {
        repo,
        remote,
        namespace: namespace ?? undefined,
        token: minted,
      };
      return defaultCloneCommands(input).git;
    };

    try {
      const clipboard = navigator.clipboard;
      if (
        !minted &&
        typeof ClipboardItem === "function" &&
        typeof clipboard?.write === "function"
      ) {
        // Start the clipboard write inside the click gesture so Safari accepts an async mint.
        const commandPromise = getCommand();
        const item = new ClipboardItem({
          "text/plain": commandPromise.then(
            (text) => new Blob([text], { type: "text/plain" }),
          ),
        });
        try {
          await clipboard.write([item]);
          await commandPromise;
        } catch (cause) {
          const command = await commandPromise;
          await clipboard.writeText(command).catch(() => {
            throw cause;
          });
        }
      } else {
        const command = await getCommand();
        await clipboard.writeText(command);
      }
      if (active.current && minted) {
        const time = new Date(minted.expires_at).toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        });
        setCopiedText(labels.copiedUntil(time));
        clearTimeout(timer.current);
        timer.current = setTimeout(
          () => setCopiedText(undefined),
          COPIED_RESET_MS,
        );
      }
    } catch (cause) {
      setCopiedText(undefined);
      setTokenError(errorText(cause, labels.tokenFailed));
    } finally {
      setMinting(false);
    }
  };

  return (
    <>
      <div className="relative">
        <Button
          variant="primary"
          size={size}
          className={cn(
            "w-full justify-center transition-opacity duration-150 motion-reduce:transition-none",
            copiedText && "opacity-0",
          )}
          loading={minting}
          icon={tokenError ? <ArrowClockwiseIcon /> : <CopyIcon />}
          onClick={() => {
            void copyWithToken();
          }}
        >
          {tokenError ? labels.tryAgain : labels.copyCloneCommand}
        </Button>
        <output
          aria-live="polite"
          className={
            copiedText
              ? "pointer-events-none absolute inset-0 flex items-center justify-center gap-1.5 rounded-lg border border-kumo-success/30 bg-kumo-success-tint px-3 text-sm font-medium text-kumo-success"
              : "sr-only"
          }
        >
          {copiedText && (
            <CheckIcon aria-hidden="true" className="size-4 shrink-0" />
          )}
          {copiedText ?? ""}
        </output>
      </div>

      {tokenError && (
        <Banner
          role="alert"
          variant="error"
          size="sm"
          icon={<WarningCircleIcon size={16} />}
          description={tokenError}
        />
      )}

      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-kumo-subtle">
          {labels.gitUrl}
        </span>
        <ClipboardText
          text={remote}
          size={size}
          className="w-full"
          labels={{ copyAction: labels.copyRow(labels.gitUrl) }}
        />
      </div>
    </>
  );
}

export interface ArtifactsCloneButtonProps extends ArtifactsActionButtonProps {
  /** Below `sm`, render as an icon-only button with `aria-label`. Used in `RepoHeader`. */
  compactOnPhone?: boolean;
}

/**
 * Clone, in a popover without an arrow (a bottom sheet below `sm`): primary
 * "Copy clone command" CTA that mints a short-lived token lazily on click,
 * followed by Kumo's `ClipboardText` for the Git URL. Hidden when
 * `onCreateToken` is not provided.
 */
export function ArtifactsCloneButton({
  variant = "primary",
  size = "sm",
  className,
  label,
  compactOnPhone = false,
}: ArtifactsCloneButtonProps) {
  const { queries, location, props, labels } = useArtifacts();
  const [popover, setPopover] = useState(false);
  const [sheet, setSheet] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (!location || !props.onCreateToken) return null;
  const repo = queries.repo;
  const text = label ?? labels.clone;

  return (
    <>
      <Popover.Root
        open={popover}
        onOpenChange={(open) => {
          // Below `sm` it opens as a bottom sheet instead.
          if (open && isCompact(trigger.current)) setSheet(true);
          else setPopover(open);
        }}
      >
        <Popover.Trigger
          render={
            <Button
              ref={trigger}
              variant={variant}
              size={size}
              className={cn(
                // A thumb-sized icon-only target on phones; Button has no per-breakpoint size.
                compactOnPhone &&
                  "@max-[640px]/artifacts:size-10 @max-[640px]/artifacts:px-0",
                className,
              )}
              icon={
                <TerminalIcon
                  className={
                    compactOnPhone ? "@max-[640px]/artifacts:size-5" : undefined
                  }
                />
              }
              aria-label={compactOnPhone ? text : undefined}
              disabled={!repo?.data}
            />
          }
        >
          <span
            className={
              compactOnPhone ? "@max-[640px]/artifacts:sr-only" : undefined
            }
          >
            {text}
          </span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner side="bottom" align="end" sideOffset={6}>
            <Popover.Popup className="grid w-[min(22rem,calc(100vw-2rem))] gap-3 p-4">
              <div className="grid gap-0.5">
                <Popover.Title className="m-0 text-sm leading-5 font-semibold text-kumo-default">
                  {labels.cloneTitle(location.repo)}
                </Popover.Title>
                <Popover.Description className="m-0 text-xs leading-4 text-kumo-subtle">
                  {labels.cloneDescription}
                </Popover.Description>
              </div>
              {popover && <CloneBody />}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      <CloneSheet open={sheet} onOpenChange={setSheet} finalFocus={trigger} />
    </>
  );
}

/** The clone panel once the repository has loaded. */
function CloneBody({ size = "base" }: { size?: "base" | "lg" }) {
  const { queries, props } = useArtifacts();
  const repo = queries.repo;
  return repo?.data ? (
    // The root scopes us to a target. A new remote or permission also invalidates the command.
    <ClonePanel
      key={JSON.stringify([repo.data.remote, !!props.allowWriteTokens])}
      repo={repo.data}
      size={size}
    />
  ) : repo?.error ? (
    <Banner variant="error" description={repo.error.message} />
  ) : (
    <Loader />
  );
}
