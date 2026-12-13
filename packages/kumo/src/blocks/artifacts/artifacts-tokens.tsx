import { LockSimpleIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import { Badge } from "../../components/badge";
import { Button } from "../../components/button";
import { cn } from "../../utils/cn";
import { useArrivalFocus, useArtifactsView } from "./artifacts-context";
import {
  ArtifactsEmpty,
  ArtifactsErrorBanner,
  ArtifactsSkeletonRows,
  ArtifactsSkeletonShape,
  ArtifactsSkeletonText,
  FOOTER_CLASSES,
  LIST_CLASSES,
  resourceState,
  ROW_CLASSES,
  SKELETON_WIDTHS,
  staleError,
  statusOf,
} from "./artifacts-shared";

// Give actions their own line on small screens, even before confirmation.
const TOKEN_ROW = cn(
  ROW_CLASSES,
  "@max-[420px]/artifacts:flex-wrap @max-[420px]/artifacts:gap-y-1",
);
const TOKEN_DETAILS =
  "grid min-w-0 flex-1 gap-0.5 @max-[420px]/artifacts:basis-[calc(100%-2rem)]";
const TOKEN_ACTIONS = "ml-auto flex shrink-0 items-center gap-1.5";

const STATE_BADGE = {
  active: "success",
  expired: "neutral",
  revoked: "error",
} as const;

/** A token row's loading look: scope and state, dates, id, Revoke. */
function TokenRowSkeleton(index: number) {
  const delay = index * 0.08;
  return (
    <div className={TOKEN_ROW}>
      <ArtifactsSkeletonShape className="size-4 rounded-sm" delay={delay} />
      <span className={TOKEN_DETAILS}>
        <span className="flex items-center gap-2">
          <ArtifactsSkeletonText width={100} delay={delay} className="w-24" />
          <ArtifactsSkeletonShape
            className="h-5 w-12 rounded-full"
            delay={delay}
          />
        </span>
        <ArtifactsSkeletonText
          size="xs"
          width={SKELETON_WIDTHS[index]!}
          delay={delay}
        />
      </span>
      <ArtifactsSkeletonText
        size="xs"
        width={100}
        delay={delay}
        className="hidden w-28 shrink-0 @min-[640px]/artifacts:flex"
      />
      <ArtifactsSkeletonShape
        className="ml-auto h-6.5 w-16 rounded-md"
        delay={delay}
      />
    </div>
  );
}

export type ArtifactsTokensProps = { className?: string };

/**
 * The repository's tokens, newest first, with Revoke on active ones when the
 * root has `onRevokeToken`. Revoked and expired tokens start hidden.
 * Reads `tokens`. The block never shows a token's secret here.
 */
export function ArtifactsTokens({ className }: ArtifactsTokensProps) {
  const { queries, props, labels } = useArtifactsView();
  const { onRevokeToken } = props;
  const { tokens } = queries;
  const [confirming, setConfirming] = useState<string | null>(null);
  const pending = Boolean(tokens?.revoking);
  const confirmation = tokens?.revoking ?? confirming;
  const [failure, setFailure] = useState<string>();
  const [showInactive, setShowInactive] = useState(false);
  const status = statusOf(tokens, (list) => list.length === 0);
  const focus = useArrivalFocus(status !== "loading" || !props.tokens);

  const newestFirst = useMemo(() => {
    const rows = [...(tokens?.data ?? [])];
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return rows;
  }, [tokens?.data]);

  const revoke = async (id: string) => {
    if (pending || !tokens) return;
    setFailure(undefined);
    try {
      await tokens.revoke(id);
      setConfirming(null);
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : String(cause));
    }
  };

  let body = resourceState(tokens, {
    title: labels.loadTokensFailed,
    skeleton: <ArtifactsSkeletonRows count={3} row={TokenRowSkeleton} />,
    configured: Boolean(props.tokens),
  });
  if (!body && tokens?.data) {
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
            title={inactive ? labels.noActiveTokens : labels.noTokens}
            description={labels.noTokensHint}
          />
        ) : (
          <ul className={LIST_CLASSES}>
            {visible.map((token) => (
              <li key={token.id}>
                <div className={TOKEN_ROW} data-state={token.state}>
                  <LockSimpleIcon className="size-4 shrink-0 text-kumo-subtle" />
                  <span className={TOKEN_DETAILS}>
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
                    className="hidden max-w-28 truncate font-mono text-xs text-kumo-subtle @min-[640px]/artifacts:inline"
                    title={token.id}
                  >
                    {token.id}
                  </span>
                  {token.state === "active" && onRevokeToken && (
                    <span className={TOKEN_ACTIONS}>
                      <Button
                        type="button"
                        size="sm"
                        disabled={pending}
                        onClick={() => {
                          setFailure(undefined);
                          setConfirming(
                            confirmation === token.id ? null : token.id,
                          );
                        }}
                      >
                        {confirmation === token.id
                          ? labels.keep
                          : labels.revoke}
                      </Button>
                      {confirmation === token.id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          loading={pending}
                          onClick={() => void revoke(token.id)}
                        >
                          {labels.revokeToken}
                        </Button>
                      )}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {toggle}
      </>
    );
  }

  return (
    <div
      {...focus}
      data-artifacts-part="tokens"
      data-status={status}
      className={cn("outline-none", className)}
    >
      {body}
    </div>
  );
}
