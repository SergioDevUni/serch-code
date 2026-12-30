import { useAtomValue } from "@effect/atom-react";
import {
  choosePrimaryUsageLimit,
  accountInitials,
  collectLimitAccounts,
  remainingPercent,
  sortUsageLimitAccounts,
  sortUsageWindows,
  usageLimitUrgency,
  type LimitAccount,
} from "@t3tools/shared/usageLimits";
import { formatResetsIn } from "@t3tools/shared/usageLimitsCopy";
import { useGT, useMessages } from "gt-react";
import { ChartNoAxesColumnIcon } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type RefObject } from "react";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useSheetDragDismiss } from "../../hooks/useSheetDragDismiss";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { environmentPresentations } from "../../state/presentation";
import { Button } from "../ui/button";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { ScrollArea } from "../ui/scroll-area";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Sheet, SheetPopup } from "../ui/sheet";
import { SidebarMenuButton } from "../ui/sidebar";

function labelAccounts(accounts: readonly LimitAccount[]) {
  const seen = new Map<string, number>();
  return accounts.map((account) => {
    const provider = providerClients.get(account.driver)?.label ?? String(account.driver);
    const display = account.displayName;
    const identity = account.email
      ? accountInitials(account.email)
      : (account.sourceLabel ?? account.environments[0]?.label);
    const label = display && display !== provider && !display.includes("@") ? display : identity;
    const key = JSON.stringify([provider, label]);
    const index = (seen.get(key) ?? 0) + 1;
    seen.set(key, index);
    return {
      ...account,
      provider,
      name: index === 1 ? label : [label, index].filter(Boolean).join(" · "),
    };
  });
}

function SubscriptionAccount({
  account,
  now,
}: {
  account: Pick<
    ReturnType<typeof labelAccounts>[number],
    "provider" | "driver" | "name" | "limits"
  >;
  now: number;
}) {
  const gt = useGT();
  const m = useMessages();
  const { provider, name } = account;
  const windows = sortUsageWindows(account.driver, account.limits.windows);
  return (
    <li className="py-2.5 [content-visibility:auto] [contain-intrinsic-size:auto_84px]">
      <div className="flex items-center gap-1.5 font-medium">
        <ProviderInstanceIcon
          driverKind={account.driver}
          displayName={provider}
          showBadge={false}
          className="size-4"
          iconClassName="size-4"
        />
        <span className="truncate">{provider}</span>
        {name && (
          <span className="truncate font-normal text-muted-foreground">
            · <bdi>{name}</bdi>
          </span>
        )}
      </div>
      {windows.length === 0 ? (
        <div className="mt-1 text-muted-foreground">{gt`Unavailable`}</div>
      ) : null}
      {windows.map((window) => {
        const left = remainingPercent(window) || (window.usedPercent < 100 ? "<1" : 0);
        const reset = formatResetsIn(window, now, m, "refill");
        const urgency = usageLimitUrgency(window);
        return (
          <div key={window.id} data-urgency={urgency} className="subscription-window">
            <span className="text-muted-foreground">{window.label}</span>
            <span aria-hidden className="h-1 overflow-hidden rounded-full bg-foreground/15">
              <span
                className="block h-full rounded-full bg-current"
                style={{ width: `${Math.max(0, 100 - window.usedPercent)}%` }}
              />
            </span>
            <span className="text-end font-medium">{gt`${{ left }}% left`}</span>
            <span className="text-end text-muted-foreground">{reset}</span>
          </div>
        );
      })}
    </li>
  );
}

function SubscriptionSummary({
  list,
  drag,
}: {
  list: RefObject<HTMLDivElement | null>;
  drag?: ReturnType<typeof useSheetDragDismiss>;
}) {
  const gt = useGT();
  const presentations = useAtomValue(environmentPresentations.presentationsWithProvidersAtom);
  const accounts = sortUsageLimitAccounts(
    labelAccounts(collectLimitAccounts(presentations, { includeUnavailable: true })),
  );
  const count = accounts.length;
  const now = Date.parse(`${useNowMinute()}:00Z`);
  const title = gt`Subscription limits`;
  return (
    <div className={drag ? "text-sm tabular-nums" : "leading-snug tabular-nums"}>
      <div {...drag} className={drag ? "touch-none select-none border-b" : "border-b"}>
        {drag && (
          <div aria-hidden className="mx-auto mt-2 h-1 w-9 rounded-full bg-muted-foreground/60" />
        )}
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <span className="font-semibold">{title}</span>
          <span className="text-end text-xs text-muted-foreground">
            {count === 1 ? gt`1 account` : gt`${{ count }} accounts`}
          </span>
        </div>
      </div>
      {count === 0 ? (
        <div className="px-3.5 py-3 text-muted-foreground">{gt`No subscription limits reported.`}</div>
      ) : (
        <ScrollArea
          ref={list}
          scrollFade
          hideScrollbars
          observeContent
          focusRing={!!drag}
          className={drag ? "h-auto max-h-[55dvh]" : "h-auto max-h-[min(21rem,50dvh)]"}
        >
          <ul aria-label={title} className="divide-y px-3.5">
            {accounts.map((account) => (
              <SubscriptionAccount key={account.key} account={account} now={now} />
            ))}
          </ul>
        </ScrollArea>
      )}
    </div>
  );
}

export function SubscriptionLimitsPopover({ onClick }: { onClick: () => void }) {
  const gt = useGT();
  const view = useOwnerWindow();
  const [open, setOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useSheetDragDismiss(sheet, () => setOpen(false));
  const list = useRef<HTMLDivElement>(null);
  const hold = useRef<{ x: number; y: number; timer: number } | null>(null);
  const suppressClick = useRef(false);
  function cancelHold() {
    if (hold.current) view.clearTimeout(hold.current.timer);
    hold.current = null;
  }
  function scroll(event: KeyboardEvent) {
    const viewport = list.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]');
    if (!viewport || event.altKey || event.metaKey || event.ctrlKey) return;
    const distances: Record<string, number> = {
      ArrowUp: -42,
      ArrowDown: 42,
      PageUp: -viewport.clientHeight,
      PageDown: viewport.clientHeight,
      Home: -viewport.scrollHeight,
      End: viewport.scrollHeight,
    };
    const delta = distances[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    viewport.scrollTop += delta;
  }
  return (
    <>
      <SharedTooltipTrigger
        side="top"
        sideOffset={8}
        disabled={open}
        variant="summary"
        selectable
        label={<SubscriptionSummary list={list} />}
        render={
          <SidebarMenuButton
            size="icon"
            aria-label={gt`Usage`}
            aria-description={gt`Subscription limits`}
            onKeyDown={scroll}
            onPointerDown={(event) => {
              suppressClick.current = false;
              cancelHold();
              if (!event.isPrimary || event.pointerType !== "touch") return;
              const button = event.currentTarget;
              hold.current = {
                x: event.clientX,
                y: event.clientY,
                timer: view.setTimeout(() => {
                  hold.current = null;
                  if (!button.isConnected) return;
                  suppressClick.current = true;
                  setOpen(true);
                }, 400),
              };
            }}
            onPointerMove={(event) => {
              const start = hold.current;
              if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
                suppressClick.current = true;
                cancelHold();
              }
            }}
            onPointerUp={cancelHold}
            onPointerCancel={cancelHold}
            onLostPointerCapture={cancelHold}
            onContextMenu={(event) => {
              if (hold.current || suppressClick.current) event.preventDefault();
            }}
            onClick={(event) => {
              if (suppressClick.current && event.detail !== 0) {
                event.preventDefault();
                return;
              }
              onClick();
            }}
          >
            <ChartNoAxesColumnIcon />
          </SidebarMenuButton>
        }
      />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetPopup
          ref={sheet}
          side="bottom"
          aria-label={gt`Subscription limits`}
          showCloseButton={false}
          transitionDurationMs={240}
          bottomDrawer
        >
          <SubscriptionSummary list={list} drag={drag} />
        </SheetPopup>
      </Sheet>
    </>
  );
}
export function PickerLimits({ provider }: { provider: ProviderInstanceEntry }) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const limits = provider.snapshot.usageLimits;
  const primary = choosePrimaryUsageLimit(limits?.windows ?? []);
  if (!primary || !limits) return null;
  const left = remainingPercent(primary) || (primary.usedPercent < 100 ? "<1" : 0);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        openOnHover
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) setOpen(true);
        }}
        className="ms-auto"
        render={<Button variant="ghost" size="sm" />}
        aria-label={`${provider.displayName} · ${primary.label} · ${gt`${{ left }}% left`}`}
      >
        <ProviderInstanceIcon
          driverKind={provider.driverKind}
          displayName={provider.displayName}
          showBadge={false}
          className="size-4"
          iconClassName="size-4"
        />
        <span className="hidden max-w-16 truncate text-muted-foreground sm:block">
          {primary.label}
        </span>
        <span
          aria-hidden
          className="hidden h-1 w-16 overflow-hidden rounded-full bg-foreground/15 sm:block"
        >
          <span
            className="block h-full rounded-full bg-current"
            style={{ width: `${Math.max(0, 100 - primary.usedPercent)}%` }}
          />
        </span>
        <span
          data-urgency={usageLimitUrgency(primary)}
          className="whitespace-nowrap font-medium data-[urgency=low]:text-warning-foreground data-[urgency=critical]:text-destructive-foreground data-[urgency=exhausted]:text-destructive-foreground"
        >{gt`${{ left }}% left`}</span>
      </PopoverTrigger>
      <PopoverPopup side="top" width="md" padding="compact" initialFocus={false} finalFocus={false}>
        {open && (
          <PickerLimitDetails
            account={{
              driver: provider.driverKind,
              provider: provider.displayName,
              name: "",
              limits,
            }}
          />
        )}
      </PopoverPopup>
    </Popover>
  );
}

function PickerLimitDetails({
  account,
}: Pick<Parameters<typeof SubscriptionAccount>[0], "account">) {
  const now = Date.parse(`${useNowMinute()}:00Z`);
  return (
    <ul className="max-h-64 overflow-y-auto text-xs">
      <SubscriptionAccount account={account} now={now} />
    </ul>
  );
}
