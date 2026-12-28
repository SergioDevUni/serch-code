import {
  selectThreadStatusPill,
  type ThreadStatusKind,
} from "@t3tools/client-runtime/thread-status-pill";
import { T, Var, useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";

import { type ReactNode, useId, useRef, useState, type RefObject } from "react";
import { cn } from "~/lib/utils";
import { Button } from "../ui/button";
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

export interface Pill {
  readonly primary: Status;
  readonly more: readonly Status[];
  readonly banner: ComposerBannerStackItem | undefined;
}

interface Status {
  readonly kind: ThreadStatusKind;
  readonly item: ThreadNowItem;
  readonly keepCard?: boolean;
}

export function projectThreadStatus(
  banners: readonly ComposerBannerStackItem[],
  attention: ThreadNowItem | null,
  work: ThreadNowItem | null,
  goal: ThreadNowItem | null,
) {
  if (!attention && !work && !goal) return null;
  const items: Status[] = [];
  if (attention) items.push({ kind: "attention", item: attention });
  for (const item of banners) {
    if (item.id === HELD_COMPOSER_SEND_BANNER_ID) {
      items.push({ kind: "blocked", item });
    } else if (item.id.startsWith("branch-mismatch:")) {
      items.push({ kind: "warning", item });
    } else if (item.id.startsWith("environment-unavailable:")) {
      items.push({ kind: "blocked", item, keepCard: true });
    } else if (item.variant === "error" || item.id.startsWith("usage-limit-recovery:")) {
      items.push({ kind: "error", item, keepCard: true });
    } else if (item.variant === "warning") {
      items.push({ kind: "warning", item, keepCard: true });
    }
  }
  if (work) items.push({ kind: "background", item: work });
  if (goal) items.push({ kind: "activity", item: goal });
  const pill = selectThreadStatusPill(items);
  if (!pill) return null;
  const banner = banners.find((item) => item === pill.primary.item);
  // Preserve diagnosis, retry controls and alert semantics on notices that need a full card.
  if (banner && pill.primary.keepCard) {
    if (!pill.more.length) return null;
    return {
      banners: banners.map((item) =>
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
    pill: { ...pill, banner },
    banners: banner ? banners.filter((item) => item !== banner) : banners,
  };
}

export function MoreStatuses({
  more,
  anchor,
  onExpand,
}: {
  readonly more: readonly Status[];
  readonly anchor?: RefObject<HTMLDivElement | null>;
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
        render={<Button type="button" size="xs" variant="ghost-muted" className="shrink-0" />}
      >
        <T>
          +<Var>{more.length}</Var> more
        </T>
        <ChevronDownIcon aria-hidden="true" className="[[aria-expanded=true]>&]:rotate-180" />
      </PopoverTrigger>
      <PopoverPopup
        side="top"
        sideOffset={8}
        align="center"
        anchor={anchor}
        padding="none"
        className="w-[min(35rem,calc(100vw-2rem))]"
        aria-label={gt`Show more`}
      >
        <div className="@container/status w-full max-h-[min(55dvh,var(--available-height))] overflow-y-auto overscroll-contain px-3">
          <div className="pt-2 text-xs font-medium text-muted-foreground">
            {gt`Activity`} · {more.length + 1}
          </div>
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
  expanded,
  onCollapse,
  children,
}: {
  expanded: boolean;
  onCollapse: () => void;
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
      className={cn(
        "mx-auto min-w-0 shrink-0 max-w-full border border-border bg-popover text-xs text-foreground [--composer-banner-icon-column:--spacing(5)]",
        expanded ? "w-full rounded-2xl" : "w-fit rounded-full",
      )}
      onKeyDown={(event) => {
        if (
          expanded &&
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
  const { item, kind } = status;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const primary = more !== undefined;
  const showFullText =
    !item.work && (open || (kind === "attention" && item.id.startsWith("run-stop:")));
  const command = item.work?.command;
  const onRow = (node: HTMLDivElement) => {
    const button = trigger?.current ?? null;
    const stack = (button ?? node).closest("[data-chat-composer-stack]");
    return () => restoreStatusFocus(node, button, stack);
  };
  const panel =
    open && item.work?.details ? (
      <div className="col-span-full mx-auto w-full max-w-[35rem] min-w-0 overflow-auto rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-sm max-h-[min(42dvh,24rem)]">
        {item.work?.details}
      </div>
    ) : null;
  return (
    <ThreadNowDisclosureContext value={{ open, setOpen, panelId }}>
      <div
        ref={onRow}
        className={cn(
          primary
            ? "@container/status flex min-w-0 flex-col items-center gap-2"
            : "col-span-full grid min-w-0 grid-cols-subgrid gap-y-2 py-2",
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
        {primary ? panel : null}
        <div
          ref={anchor}
          data-thread-now-line=""
          className={cn(
            "items-center gap-y-1 text-xs text-foreground",
            primary
              ? "flex w-fit max-w-full rounded-2xl border border-border bg-popover px-2.5"
              : "col-span-full grid min-w-0 grid-cols-subgrid",
            primary && (showFullText ? "flex-wrap py-1" : "h-8"),
          )}
        >
          <div
            className={cn(
              "flex min-w-0 items-center",
              primary && "gap-1.5",
              !item.work?.elapsed && "col-span-2 @[30rem]/status:col-span-1",
            )}
          >
            {item.work?.trigger ??
              (showFullText && !open ? null : <ThreadNowToggle onlyWhenClipped />)}
            <span aria-hidden className="shrink-0 text-muted-foreground [&_svg]:size-3.5">
              {item.icon}
            </span>
            <span
              id={!item.work ? panelId : undefined}
              role={kind === "attention" ? "alert" : undefined}
              ref={observeThreadNowText}
              dir="auto"
              className={cn(
                "min-w-0 font-medium",
                !primary && "ms-1.5",
                item.id.startsWith("branch-mismatch:") &&
                  (showFullText
                    ? "[&>span]:flex-wrap [&_code]:whitespace-normal [&_code]:wrap-anywhere"
                    : "[&_code]:shrink-0"),
                showFullText
                  ? "whitespace-normal wrap-anywhere [&_span]:whitespace-normal [--inline-button-white-space:normal]"
                  : "truncate",
              )}
            >
              {command ? (
                <>
                  {command.waiting
                    ? gt({ context: "status of background work" })`Waiting`
                    : gt({ context: "status of background work" })`Running`}{" "}
                  <code dir="ltr" className="font-mono font-normal text-muted-foreground">
                    {command.label}
                  </code>
                </>
              ) : showFullText ? (
                (item.expandedTitle ?? item.title)
              ) : (
                item.title
              )}
              {item.description ? (
                <span className="ms-1 font-normal text-muted-foreground">{item.description}</span>
              ) : null}
            </span>
          </div>
          {item.work?.elapsed ? (
            <span
              className={cn(
                "col-start-2 row-start-1 ms-2 whitespace-nowrap text-muted-foreground",
                primary && more?.length && "hidden @[25rem]/status:inline",
              )}
            >
              {item.work.elapsed}
            </span>
          ) : null}
          {item.actions ? (
            <div
              className={cn(
                "flex flex-wrap items-center gap-1.5 justify-self-start @[30rem]/status:ms-3 [&>button]:min-h-7 [&>button]:rounded-full [&>button]:bg-foreground/10 [&>button]:px-2.5 [&>button]:text-foreground [&>span[aria-hidden]]:hidden",
                primary
                  ? "ms-2 max-w-full shrink-0"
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
              className={cn(
                "col-start-2 row-start-2 flex shrink-0 items-center justify-self-end text-muted-foreground @[30rem]/status:col-start-4 @[30rem]/status:row-start-1",
                item.actions && "ms-1 border-s border-border ps-1",
              )}
            >
              <MoreStatuses anchor={anchor} more={more} onExpand={() => setOpen(false)} />
            </div>
          ) : null}
        </div>
        {!primary ? panel : null}
      </div>
    </ThreadNowDisclosureContext>
  );
}

export function ThreadStatusPill({ status }: { readonly status: Pill }) {
  const gt = useGT();
  const { primary, more, banner } = status;
  const item = banner?.onDismiss
    ? {
        ...banner,
        actions: (
          <>
            {banner.actions}
            <ComposerBanner.Dismiss
              aria-label={banner.dismissLabel ?? gt`Dismiss warning`}
              onClick={banner.onDismiss}
            />
          </>
        ),
      }
    : primary.item;
  return (
    <div data-thread-status-pill="" className="mb-2 min-w-0">
      <StatusRow key={item.id} status={{ ...primary, item }} more={more} />
    </div>
  );
}
