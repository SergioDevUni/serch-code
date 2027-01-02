import {
  selectThreadStatusPill,
  type ThreadStatusKind,
} from "@t3tools/client-runtime/thread-status-pill";
import { T, Var, useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";

import { type ReactNode, useId, useRef, useState, type RefObject } from "react";
import { cn } from "~/lib/utils";
import { InlineButton } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ComposerBanner } from "./ComposerBanner";
import type { ComposerBannerStackItem } from "./ComposerBannerStack";
import { HELD_COMPOSER_SEND_BANNER_ID } from "./ComposerHeldSendBanner";
import {
  ThreadNowDisclosureContext,
  ThreadNowToggle,
  observeThreadNowText,
  type ThreadNowItem,
} from "./ThreadNow";

const capsuleClass =
  "mx-auto flex min-h-[41px] w-fit min-w-0 max-w-full items-center justify-center rounded-3xl border border-border bg-popover px-3 py-1.5 text-foreground shadow-md";
export const requestPanelClass =
  "mx-auto w-full min-w-0 max-w-[34.75rem] rounded-2xl border border-border bg-popover text-popover-foreground shadow-md";

export function RequestPill({ children }: { children: ReactNode }) {
  return (
    <div
      data-status-surface="pill"
      className={cn(
        capsuleClass,
        "gap-1 [&>[data-status-more]]:ms-1.5 [&>[data-status-more]]:border-s [&>[data-status-more]]:border-border [&>[data-status-more]]:ps-2.5",
      )}
    >
      {children}
    </div>
  );
}

export interface Pill {
  readonly primary: Status;
  readonly more: readonly Status[];
}

interface Status {
  readonly kind: ThreadStatusKind;
  readonly item: ThreadNowItem;
  readonly notice?: ComposerBannerStackItem;
  readonly keepCard?: boolean;
}

export function projectThreadStatus(
  banners: readonly ComposerBannerStackItem[],
  attention: ThreadNowItem | null,
  work: ThreadNowItem | null,
  goal: ThreadNowItem | null,
  serchChat = true,
) {
  const items: Status[] = [];
  if (attention) items.push({ kind: "attention", item: attention });
  for (const item of banners) {
    if (item.id === HELD_COMPOSER_SEND_BANNER_ID && (attention || work || goal)) {
      items.push({ kind: "blocked", item });
    } else if (
      (serchChat && item.id.startsWith("branch-mismatch:")) ||
      item.id.startsWith("usage-limits:") ||
      item.id.startsWith("usage-limit-recovery:")
    ) {
      items.push({ kind: "notice", item, notice: item });
    } else if (item.id.startsWith("environment-unavailable:")) {
      items.push({ kind: "blocked", item, keepCard: true });
    } else if (item.variant === "error") {
      items.push({ kind: "error", item, keepCard: true });
    } else if (item.variant === "warning") {
      items.push({ kind: "warning", item, keepCard: true });
    }
  }
  if (work) items.push({ kind: "background", item: work });
  if (goal) items.push({ kind: "activity", item: goal });
  const pill = selectThreadStatusPill(items);
  if (!pill) return null;
  const remaining = banners.filter((item) => !pill.more.some((entry) => entry.item === item));
  const banner = banners.find((item) => item === pill.primary.item);
  // Preserve diagnosis, retry controls and alert semantics on notices that need a full card.
  if (banner && pill.primary.keepCard) {
    if (!pill.more.length) return null;
    return {
      banners: remaining.map((item) =>
        item === banner
          ? {
              ...item,
              actions: (
                <>
                  <MoreStatuses key={item.id} more={pill.more} />
                  {item.actions}
                </>
              ),
            }
          : item,
      ),
      pill: null,
    };
  }
  return {
    pill,
    banners: banner ? remaining.filter((item) => item !== banner) : remaining,
  };
}

export function MoreStatuses({
  more,
  onExpand,
}: {
  readonly more: readonly Status[];
  readonly onExpand?: () => void;
}) {
  const gt = useGT();
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) onExpand?.();
      }}
    >
      <PopoverTrigger
        ref={trigger}
        data-status-more=""
        render={<InlineButton tone="muted" touchTarget="padded" />}
      >
        <T>
          +<Var>{more.length}</Var> more
        </T>
        <ChevronDownIcon
          aria-hidden="true"
          className="size-3.5 [[aria-expanded=true]>&]:rotate-180"
        />
      </PopoverTrigger>
      <PopoverPopup
        side="top"
        sideOffset={8}
        align="center"
        anchor={() =>
          trigger.current?.closest<HTMLElement>('[data-status-surface="pill"]') ?? trigger.current
        }
        padding="none"
        data-status-surface="panel"
        className="w-[min(34.75rem,calc(100vw-2rem))]"
        aria-label={gt`Show more`}
      >
        <div className="@container/status w-full max-h-[min(55dvh,var(--available-height))] overflow-y-auto overscroll-contain px-3 py-0.5">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] divide-y divide-border @[30rem]/status:grid-cols-[minmax(0,1fr)_auto_auto]">
            {more.map((entry) => (
              <StatusRow key={entry.item.id} status={entry} trigger={trigger} />
            ))}
          </div>
        </div>
      </PopoverPopup>
    </Popover>
  );
}

// A resolved action can remove both its row and the trigger before the popover restores focus.
function restoreStatusFocus(row: HTMLElement, trigger: HTMLElement | null, stack: Element | null) {
  const doc = row.ownerDocument;
  // React removes the portalled panel before detaching the secondary rows.
  const panelId = row.querySelector("[data-status-more]")?.getAttribute("aria-controls");
  if (
    !row.contains(doc.activeElement) &&
    !(panelId && doc.getElementById(panelId)?.contains(doc.activeElement))
  )
    return;
  queueMicrotask(() => {
    if (doc.activeElement !== doc.body) return;
    const target = trigger?.isConnected
      ? trigger
      : (stack?.querySelector<HTMLElement>("[data-thread-status-pill] [data-status-more]") ??
        stack?.querySelector<HTMLElement>(
          '[data-chat-composer-transition-prompt], [data-testid="composer-editor"]',
        ));
    target?.focus({ preventScroll: true });
  });
}

export function RequestSurface({
  expanded = true,
  onCollapse,
  children,
}: {
  expanded?: boolean;
  onCollapse?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <div
      ref={(node) => {
        if (!node) return;
        const stack = node.closest("[data-chat-composer-stack]");
        return () => restoreStatusFocus(node, null, stack);
      }}
      data-thread-request={expanded ? "expanded" : "collapsed"}
      className="flex w-full min-w-0 shrink-0 flex-col-reverse gap-2 text-xs text-foreground [--composer-banner-icon-column:--spacing(5)]"
      onKeyDown={(event) => {
        if (
          expanded &&
          onCollapse &&
          event.key === "Escape" &&
          !event.defaultPrevented &&
          event.currentTarget.contains(event.target as Node)
        ) {
          event.preventDefault();
          event.stopPropagation();
          onCollapse();
          event.currentTarget
            .querySelector<HTMLButtonElement>("[data-request-toggle]")
            ?.focus({ preventScroll: true });
        }
      }}
    >
      {children}
    </div>
  );
}

function StatusRow({
  status,
  more,
  trigger,
}: {
  readonly status: Status;
  readonly more?: readonly Status[];
  readonly trigger?: RefObject<HTMLButtonElement | null>;
}) {
  const gt = useGT();
  const { item, kind, notice } = status;
  const branch = notice?.id.startsWith("branch-mismatch:");
  const [open, setOpen] = useState(!!notice && !branch);
  const panelId = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const primary = more !== undefined;
  const usage = notice && !branch;
  const stackActions = primary && more.length > 0 && item.id.startsWith("child-input:");
  const showFullText =
    !notice && !item.work && ((!primary && open) || item.id.startsWith("run-stop:"));
  const command = item.work?.command;
  const onRow = (node: HTMLDivElement) => {
    const button = trigger?.current ?? null;
    const stack = (button ?? node).closest("[data-chat-composer-stack]");
    return () => restoreStatusFocus(node, button, stack);
  };
  const details = notice ? (
    <div
      id={panelId}
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-2 text-xs",
        branch && "min-h-[30px] @max-[28rem]/status:gap-1.5",
      )}
    >
      <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
        {branch ? (
          <div className="[&>span]:flex-wrap [&_code]:whitespace-normal [&_code]:wrap-anywhere">
            {notice.title}
          </div>
        ) : (
          notice.description
        )}
      </div>
      {notice.actions ? (
        <div className={cn("flex max-w-full flex-wrap items-center gap-1", branch && "ms-auto")}>
          {notice.actions}
        </div>
      ) : null}
      {notice.children ? <div className="w-full">{notice.children}</div> : null}
    </div>
  ) : (
    (item.work?.details ??
    (primary && open ? (
      <div
        id={panelId}
        className="text-xs wrap-anywhere [&_span]:whitespace-normal [--inline-button-white-space:normal]"
      >
        {item.expandedTitle ?? item.title}
        {item.description ? (
          <span className="ms-1 text-muted-foreground">{item.description}</span>
        ) : null}
      </div>
    ) : null))
  );
  const panel =
    open && details ? (
      <div
        data-status-surface={primary ? "panel" : undefined}
        className={cn(
          "col-span-full w-full min-w-0 max-h-[min(42dvh,24rem)] overflow-auto overscroll-contain",
          usage
            ? "px-3 py-2"
            : "min-h-[42px] content-center px-3.75 py-2 has-data-[agent-list]:px-2 has-data-[agent-list]:py-1",
          branch && "py-1.25 @max-[28rem]/status:py-2.5",
          primary
            ? [requestPanelClass, "has-data-[agent-list]:max-w-sm"]
            : "rounded-xl border border-border bg-background",
        )}
      >
        {details}
      </div>
    ) : null;
  return (
    <ThreadNowDisclosureContext value={{ open, setOpen, panelId, inPill: true }}>
      <div
        ref={onRow}
        className={cn(
          primary
            ? "flex w-full min-w-0 flex-col-reverse items-center gap-2"
            : "col-span-full grid min-w-0 grid-cols-subgrid",
          !primary && (usage ? "gap-y-2 py-2" : "gap-y-1 px-0.75 first:pt-0.5 last:pb-0.5"),
          !primary && !usage && panel && "pb-1.5 last:pb-2",
        )}
        onKeyDown={(event) => {
          if (open && event.key === "Escape" && !event.defaultPrevented) {
            event.preventDefault();
            event.stopPropagation();
            setOpen(false);
            anchor.current?.querySelector<HTMLButtonElement>("[data-status-toggle]")?.focus();
          }
        }}
      >
        <div
          ref={anchor}
          data-status-surface={primary ? "pill" : undefined}
          data-thread-now-line=""
          className={cn(
            "items-center gap-y-1 text-xs text-foreground",
            primary ? capsuleClass : "col-span-full grid min-w-0 grid-cols-subgrid",
            !primary && !usage && "min-h-8",
            primary && usage && "min-h-10",
            primary && showFullText && "flex-wrap gap-y-1.5 @max-[28rem]/status:rounded-2xl",
            stackActions &&
              "@max-[28rem]/status:grid @max-[28rem]/status:grid-cols-[auto_auto] @max-[28rem]/status:gap-y-1.25",
          )}
        >
          <div
            className={cn(
              "flex min-w-0 items-center",
              primary && "gap-1.5",
              stackActions &&
                "@max-[28rem]/status:col-span-full @max-[28rem]/status:justify-center",
              (notice || item.work) &&
                "relative [&_[data-status-toggle]]:after:absolute [&_[data-status-toggle]]:after:inset-0",
              !primary && !item.work?.elapsed && "col-span-2 @[30rem]/status:col-span-1",
            )}
          >
            {item.work?.trigger ??
              (showFullText && !open ? null : <ThreadNowToggle onlyWhenClipped={!notice} />)}
            <span
              aria-hidden
              className={cn(
                "inline-flex shrink-0 items-center text-muted-foreground [&_svg]:size-3.5",
                notice && "text-warning-foreground",
              )}
            >
              {item.icon}
            </span>
            <span
              id={!primary && !item.work && !notice ? panelId : undefined}
              role={kind === "attention" || notice?.variant === "warning" ? "alert" : undefined}
              ref={observeThreadNowText}
              dir="auto"
              className={cn(
                "min-w-0 font-medium",
                !primary && "ms-1.5",
                showFullText
                  ? "whitespace-normal wrap-anywhere [&_span]:whitespace-normal [--inline-button-white-space:normal]"
                  : "truncate",
              )}
            >
              {branch ? (
                <T>Branch changed</T>
              ) : command ? (
                <>
                  {command.waiting
                    ? gt({ context: "status of background work" })`Waiting`
                    : gt({ context: "status of background work" })`Running`}{" "}
                  <code
                    dir="ltr"
                    className="font-mono leading-none font-normal text-muted-foreground"
                  >
                    {command.label}
                  </code>
                </>
              ) : showFullText ? (
                (item.expandedTitle ?? item.title)
              ) : (
                item.title
              )}
              {item.description && !item.work && !notice ? (
                <span className="ms-1 font-normal text-muted-foreground">{item.description}</span>
              ) : null}
            </span>
          </div>
          {item.work?.elapsed ? (
            <span
              className={cn(
                "col-start-2 row-start-1 ms-2 whitespace-nowrap text-muted-foreground",
                primary &&
                  (more?.length
                    ? "hidden @[25rem]/status:inline"
                    : "hidden @[21rem]/status:inline"),
              )}
            >
              {item.work.elapsed}
            </span>
          ) : null}
          {notice?.onDismiss ? (
            <ComposerBanner.Dismiss
              aria-label={notice.dismissLabel ?? gt`Dismiss warning`}
              onClick={notice.onDismiss}
            />
          ) : null}
          {!notice && item.actions ? (
            <div
              className={cn(
                "flex flex-wrap items-center gap-1.5 justify-self-start [&>button]:min-h-[27px] [&>button]:rounded-full [&>button]:bg-foreground/10 [&>button]:px-3 [&>button]:text-foreground [&>span[aria-hidden]]:hidden",
                !primary && "@[30rem]/status:ms-3",
                stackActions && "@max-[28rem]/status:ms-0 @max-[28rem]/status:justify-self-end",
                item.id.startsWith("run-stop:") && "text-muted-foreground @max-[28rem]/status:ms-0",
                primary
                  ? "ms-2 max-w-full shrink-0 pointer-coarse:[&>button]:min-h-10"
                  : "col-span-full row-start-2 @[30rem]/status:row-start-1 @[30rem]/status:justify-self-stretch @[30rem]/status:[&>button:only-child]:flex-1 @[30rem]/status:[&>button:only-child]:justify-center @[30rem]/status:col-span-1 @[30rem]/status:col-start-3 @[30rem]/status:border-s @[30rem]/status:border-border @[30rem]/status:ps-3",
                item.id.startsWith("child-input:") &&
                  "[&>button]:bg-info/10 [&>button]:text-info-foreground",
              )}
            >
              {item.actions}
            </div>
          ) : null}
          {more?.length ? (
            <div
              ref={onRow}
              className="ms-2.5 flex shrink-0 items-center border-s border-border ps-2.5 text-muted-foreground"
            >
              <MoreStatuses more={more} onExpand={() => setOpen(false)} />
            </div>
          ) : null}
        </div>
        {panel}
      </div>
    </ThreadNowDisclosureContext>
  );
}

export function ThreadStatusPill({ status }: { readonly status: Pill }) {
  const { primary, more } = status;
  return (
    <div data-thread-status-pill="" className="@container/status mb-2 min-w-0">
      <StatusRow key={primary.item.id} status={primary} more={more} />
    </div>
  );
}
