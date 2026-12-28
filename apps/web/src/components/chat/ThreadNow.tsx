import { ChevronRightIcon, CircleAlertIcon, RefreshCwIcon } from "lucide-react";
import { createContext, use, useId, useState, type ReactNode } from "react";

import {
  threadErrorText,
  type ThreadSyncError,
  type ThreadSyncPhase,
} from "@t3tools/client-runtime/state/threads";

import { observeResize } from "~/lib/observeResize";
import { threadSyncLabel } from "../../threadSync";
import { cn } from "~/lib/utils";
import { T, useGT, useMessages } from "gt-react";

interface ThreadNowDisclosureState {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly panelId: string;
}

export const ThreadNowDisclosureContext = createContext<ThreadNowDisclosureState | null>(null);

export function useThreadNowDisclosure(): ThreadNowDisclosureState {
  const ctx = use(ThreadNowDisclosureContext);
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const fallbackPanelId = useId();
  return ctx ?? { open: fallbackOpen, setOpen: setFallbackOpen, panelId: fallbackPanelId };
}

/** A line of thread state for the end of the timeline. */
export interface ThreadNowItem {
  readonly id: string;
  readonly icon: ReactNode;
  readonly title: ReactNode;
  readonly expandedTitle?: ReactNode;
  readonly description?: ReactNode;
  readonly actions?: ReactNode;
  readonly work?: {
    readonly elapsed: ReactNode;
    readonly trigger: ReactNode;
    readonly command: { readonly label: string; readonly waiting: boolean } | undefined;
    readonly details: ReactNode;
  };
}

export function ThreadNowToggle({ onlyWhenClipped = false }: { onlyWhenClipped?: boolean }) {
  const { open, setOpen, panelId } = useThreadNowDisclosure();
  return (
    <button
      type="button"
      data-status-toggle=""
      aria-expanded={open}
      aria-controls={panelId}
      className={cn(
        "inline-flex size-6 shrink-0 cursor-pointer items-center justify-center self-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:size-11",
        !open && onlyWhenClipped && "hidden in-data-text-cut-off:inline-flex",
      )}
      onClick={() => setOpen(!open)}
    >
      <ChevronRightIcon aria-hidden className={cn("size-4", open && "rotate-90")} />
      <span className="sr-only">{open ? <T>Hide</T> : <T>Details</T>}</span>
    </button>
  );
}

// A label can change while its box stays the same size. Observe just the label, outside the live timer.
export function observeThreadNowText(text: HTMLSpanElement) {
  const row = text.closest<HTMLElement>("[data-thread-now-line]");
  if (!row) return;
  const measure = () =>
    row.toggleAttribute("data-text-cut-off", text.scrollWidth > text.clientWidth);
  measure();
  const stop = observeResize(text, measure);
  const observer = new MutationObserver(measure);
  observer.observe(text, { childList: true, characterData: true, subtree: true });
  return () => {
    observer.disconnect();
    stop();
  };
}

/** Matches ThreadStatusLine, so every line at the end of the timeline reads as one family. */
const lineClassName = cn(
  "mx-auto flex w-full min-w-0 max-w-(--chat-content-max-width) items-center gap-1.5 px-1 pb-2 text-xs text-muted-foreground [&_svg]:size-3.5 [&_svg]:shrink-0",
  // Inline actions keep their text size but get a finger-sized hit area on touch.
  "pointer-coarse:[&_[data-slot=inline-button]]:relative pointer-coarse:[&_[data-slot=inline-button]]:after:absolute pointer-coarse:[&_[data-slot=inline-button]]:after:-inset-x-1.5 pointer-coarse:[&_[data-slot=inline-button]]:after:-inset-y-3.5",
  "transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none",
);

/** One line of thread state at the end of the timeline: icon, title, detail, then actions. */
function ThreadNowLine({
  item,
  announce = false,
}: {
  readonly item: ThreadNowItem;
  /** Announces the line when it appears; only for something that needs the user. */
  readonly announce?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <ThreadNowDisclosureContext value={{ open, setOpen, panelId }}>
      <div className="mx-auto w-full max-w-(--chat-content-max-width)">
        <div
          className={cn(lineClassName, "items-baseline", open && item.work?.details && "pb-0.5")}
          data-thread-now-line="true"
        >
          {item.work?.trigger}
          <span
            aria-hidden
            className="flex size-3.5 shrink-0 self-center items-center justify-center"
          >
            {item.icon}
          </span>
          {/* Actions stay outside the alert: their timer would be announced every second. */}
          <span
            role={announce ? "alert" : undefined}
            dir="auto"
            ref={item.work ? observeThreadNowText : undefined}
            className="min-w-0 truncate"
          >
            {item.title}
            {item.description ? (
              <>
                {" "}
                <span className="ms-0.5 text-muted-foreground/60 light:text-muted-foreground/80">
                  {item.description}
                </span>
              </>
            ) : null}
          </span>
          {item.work?.elapsed}
          {item.actions ? (
            <span className="ms-1.5 flex shrink-0 items-baseline gap-2.5">{item.actions}</span>
          ) : null}
        </div>
        {item.work?.details}
      </div>
    </ThreadNowDisclosureContext>
  );
}

export function ThreadSyncStatus({
  phase,
  loadError,
}: {
  readonly phase: ThreadSyncPhase;
  /** Why the thread has no messages to show; null once any have loaded. */
  readonly loadError: ThreadSyncError | null;
}) {
  const gt = useGT();
  const m = useMessages();
  return (
    <div
      className={cn(lineClassName, "pb-0")}
      role={phase === "failed" ? "alert" : "status"}
      data-composer-sync-status={phase}
    >
      {phase === "failed" ? <CircleAlertIcon aria-hidden /> : <RefreshCwIcon aria-hidden />}
      {loadError === null ? (
        <span className="truncate">{threadSyncLabel(phase, m)}</span>
      ) : (
        <span dir="auto" className="min-w-0 wrap-break-word">
          {gt`Could not load conversation`}{" "}
          <span className="ms-0.5 text-muted-foreground/60 light:text-muted-foreground/80">
            {threadErrorText(loadError, m)}
          </span>
        </span>
      )}
    </div>
  );
}

/**
 * What the thread is doing now, at the end of the timeline: what needs you, background work,
 * then the goal.
 */
export function ThreadNow({
  attention,
  work,
  goal,
}: {
  /** Something that needs you elsewhere, such as a subagent's question. */
  readonly attention: ThreadNowItem | null;
  readonly work: ThreadNowItem | null;
  readonly goal: ThreadNowItem | null;
}): ReactNode {
  return (
    <>
      {attention ? <ThreadNowLine item={attention} announce /> : null}
      {work ? <ThreadNowLine item={work} /> : null}
      {goal ? <ThreadNowLine item={goal} /> : null}
    </>
  );
}
