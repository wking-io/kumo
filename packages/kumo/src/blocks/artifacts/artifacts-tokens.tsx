import { useState } from "react";
import { LockSimpleIcon } from "@phosphor-icons/react";
import { Badge } from "../../components/badge";
import { Button } from "../../components/button";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsSkeletonRows,
  ArtifactsSkeletonShape,
  ArtifactsSkeletonText,
  LIST_CLASSES,
  SKELETON_WIDTHS,
  renderPart,
  resourceState,
  ROW_CLASSES,
  staleError,
  statusOf,
  useArrivalFocus,
  useArtifacts,
  useNeed,
  type ArtifactsStatus,
  type PartProps,
} from "./artifacts-context";
import { FOOTER_CLASSES } from "./artifacts-repo-list";

const STATE_BADGE = {
  active: "success",
  expired: "neutral",
  revoked: "error",
} as const;

/** A token row's loading look: scope and state, dates, id, Revoke. */
function TokenRowSkeleton(index: number) {
  const delay = index * 0.08;
  return (
    <div className={ROW_CLASSES}>
      <ArtifactsSkeletonShape className="size-4 rounded-sm" delay={delay} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="flex items-center gap-2">
          <ArtifactsSkeletonText width={100} delay={delay} className="w-24" />
          <ArtifactsSkeletonShape
            className="h-5 w-12 rounded-full"
            delay={delay}
          />
        </span>
        <ArtifactsSkeletonText
          size="xs"
          width={SKELETON_WIDTHS[index]}
          delay={delay}
        />
      </span>
      <ArtifactsSkeletonText
        size="xs"
        width={100}
        delay={delay}
        className="hidden w-28 shrink-0 sm:flex"
      />
      <ArtifactsSkeletonShape className="h-6.5 w-16 rounded-md" delay={delay} />
    </div>
  );
}

export interface ArtifactsTokensState {
  status: ArtifactsStatus;
  /** Revoked and expired tokens are showing. */
  showInactive: boolean;
}

export type ArtifactsTokensProps = PartProps<ArtifactsTokensState>;

/**
 * The repository's tokens, newest first, with Revoke on active ones when the
 * root has `onRevokeToken`. Revoked and expired tokens start hidden.
 * Reads `tokens`. The block never shows a token's secret here.
 */
export function ArtifactsTokens({ className, render }: ArtifactsTokensProps) {
  const { props, labels, target } = useArtifacts();
  const { tokens, onRevokeToken } = props;
  const [confirming, setConfirming] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [showInactive, setShowInactive] = useState(false);
  useNeed("tokens");
  const status = statusOf(tokens, (list) => list.length === 0);
  const focus = useArrivalFocus(status !== "loading" || !props.has.tokens);

  const revoke = async (id: string) => {
    if (!onRevokeToken || !target) return;
    setPending(true);
    setFailure(undefined);
    try {
      await onRevokeToken(id, target);
      setConfirming(null);
      tokens?.refetch?.();
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPending(false);
    }
  };

  let body = resourceState(tokens, {
    title: labels.loadTokensFailed,
    skeleton: <ArtifactsSkeletonRows count={3} row={TokenRowSkeleton} />,
    configured: props.has.tokens,
  });
  if (!body && tokens?.data) {
    const all = tokens.data;
    const newestFirst = [...all].sort((a, b) =>
      a.created_at < b.created_at ? 1 : -1,
    );
    const inactive = newestFirst.filter((t) => t.state !== "active").length;
    const visible = showInactive
      ? newestFirst
      : newestFirst.filter((t) => t.state === "active");
    const toggle = inactive > 0 && (
      <div className={FOOTER_CLASSES}>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={showInactive}
          onClick={() => setShowInactive((shown) => !shown)}
        >
          {showInactive
            ? labels.hideInactive(inactive)
            : labels.showInactive(inactive)}
        </Button>
      </div>
    );
    body = (
      <>
        {staleError(tokens, labels.loadTokensFailed)}
        {failure && (
          <ArtifactsErrorBanner
            title={labels.revokeFailed}
            error={{ message: failure }}
          />
        )}
        {visible.length === 0 ? (
          <ArtifactsEmpty
            icon={<LockSimpleIcon size={32} />}
            title={all.length === 0 ? labels.noTokens : labels.noActiveTokens}
            description={labels.noTokensHint}
          />
        ) : (
          <ul className={LIST_CLASSES}>
            {visible.map((token) => (
              <li key={token.id}>
                <div className={ROW_CLASSES} data-state={token.state}>
                  <LockSimpleIcon className="size-4 shrink-0 text-kumo-subtle" />
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="flex items-center gap-2">
                      <span className="font-medium">
                        {labels.tokenScope(token.scope)}
                      </span>
                      <Badge variant={STATE_BADGE[token.state]}>
                        {labels.tokenState[token.state]}
                      </Badge>
                    </span>
                    <span
                      className="truncate text-xs text-kumo-subtle"
                      suppressHydrationWarning
                    >
                      {labels.created(
                        labels.timeAgo(Date.parse(token.created_at)),
                      )}{" "}
                      ·{" "}
                      {token.state === "revoked"
                        ? labels.tokenState.revoked
                        : token.state === "expired"
                          ? labels.expired(
                              labels.timeAgo(Date.parse(token.expires_at)),
                            )
                          : labels.expires(
                              new Date(token.expires_at).toLocaleString([], {
                                dateStyle: "medium",
                                timeStyle: "short",
                              }),
                            )}
                    </span>
                  </span>
                  <span
                    className="hidden max-w-28 truncate font-mono text-xs text-kumo-subtle sm:inline"
                    title={token.id}
                  >
                    {token.id}
                  </span>
                  {token.state === "active" &&
                    onRevokeToken &&
                    (confirming === token.id ? (
                      <span className="flex items-center gap-1.5">
                        <Button size="sm" onClick={() => setConfirming(null)}>
                          {labels.keep}
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          loading={pending}
                          onClick={() => void revoke(token.id)}
                        >
                          {labels.revokeToken}
                        </Button>
                      </span>
                    ) : (
                      <Button size="sm" onClick={() => setConfirming(token.id)}>
                        {labels.revoke}
                      </Button>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        )}
        {toggle}
      </>
    );
  }

  return renderPart("div", {
    render,
    className,
    state: { status, showInactive },
    props: {
      ...focus,
      className: "outline-none",
      "data-artifacts-part": "tokens",
      "data-status": status,
      children: body,
    },
  });
}
ArtifactsTokens.displayName = "Artifacts.Tokens";
