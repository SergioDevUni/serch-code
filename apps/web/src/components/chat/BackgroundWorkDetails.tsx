import { useSerchChat } from "~/hooks/useSerchChat";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import type { CommandOutputView } from "@t3tools/client-runtime/state/command-output";
import { commandDisplayText } from "@t3tools/client-runtime/work-log/command-label";
import { formatSubagentDisplayTitle } from "@t3tools/client-runtime/state/subagent-display";
import type { EnvironmentId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";
import {
  backgroundWorkHoldsCompletion,
  isPullRequestWatchTask,
} from "@t3tools/shared/orchestrationV2PendingBackgroundWork";
import * as DateTime from "effect/DateTime";
import { T, useGT, useMessages } from "gt-react";
import { ChevronRightIcon } from "lucide-react";
import { useId, useRef, useState, type ComponentProps } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { useSideThreadTrigger } from "../../hooks/useSideThreadTrigger";
import {
  useChildThreadInputs,
  useQuietThreadProjection,
  useQuietThreadShell,
  useQuietThreadShellSelector,
} from "../../state/entities";
import { Button } from "../ui/button";
import { orchestrationEnvironment } from "../../state/orchestration";
import { useEnvironmentQuery } from "../../state/query";
import { BackgroundWorkStatus } from "./AgentElapsed";
import { CommandOutputPanel, useCommandOutputStreaming } from "./CommandOutputPanel";
import { ShellCommandBlock } from "./ShellCommandBlock";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import { ThreadNowToggle, useThreadNowDisclosure } from "./ThreadNow";
import { threadRelationshipStatusLabel } from "./ThreadRelationshipIcon";
import { EnvironmentSubagentAvatar, SubagentTurnItemLink } from "./V2LifecycleRow";
import { WatchedPullRequests } from "./WatchedPullRequests";

interface BackgroundWorkCommonProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>;
  readonly turnItems: ThreadStructure["turnItems"];
  /** The single task's text as the line shows it; without it, Details is always offered. */
  readonly lineLabel: string | undefined;
}

export interface BackgroundWorkDetailsProps extends BackgroundWorkCommonProps {
  readonly onOpenThread: ComponentProps<typeof SubagentTurnItemLink>["onOpenThread"];
}

function buildBackgroundSections(
  tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>,
  turnItems: ThreadStructure["turnItems"],
  streamsOutput: boolean,
  lineLabel: string | undefined,
  gt: ReturnType<typeof useGT>,
) {
  const kindLabel = (kind: string) => {
    switch (kind) {
      case "subagent":
        return gt({ context: "kind of background work" })`subagent`;
      case "command":
        return gt({ context: "kind of background work" })`command`;
      case "monitor":
        return gt({ context: "kind of background work" })`monitor`;
      case "background_task":
        return gt({ context: "kind of background work" })`background task`;
      default:
        return kind.replaceAll("_", " ");
    }
  };
  return tasks
    .filter((task) => !isPullRequestWatchTask(task))
    .map((task) => {
      const itemKey = task.nativeItemId ?? task.taskId;
      const item = turnItems.findLast((candidate) =>
        task.itemId === undefined
          ? candidate.id === itemKey ||
            candidate.nativeItemRef?.nativeId === itemKey ||
            (task.kind === "subagent" &&
              candidate.type === "subagent" &&
              candidate.subagentId === task.taskId)
          : candidate.id === task.itemId,
      );
      const command = task.command ?? (item?.type === "command_execution" ? item.input : undefined);
      const description = task.description?.trim();
      const describedApart = !!description && description !== command?.trim();
      const title = describedApart
        ? description
        : command
          ? gt({ context: "title of a background shell command" })`Command`
          : kindLabel(task.kind);
      const outputItemId =
        streamsOutput && item?.type === "command_execution" && item.status === "running"
          ? item.id
          : undefined;
      const agent = task.kind === "subagent" && item?.type === "subagent" ? item : undefined;
      const childThreadId =
        task.kind === "subagent" ? (task.childThreadId ?? agent?.childThreadId) : undefined;
      const addsToLine =
        (describedApart && description !== lineLabel) ||
        (!!command && command.trim() !== lineLabel) ||
        !!childThreadId ||
        !!agent;
      return {
        task,
        item,
        command,
        commandAsTitle: !!command && !describedApart,
        title,
        outputItemId,
        childThreadId,
        agent,
        addsToLine,
      };
    });
}

function BackgroundWorkBranchRow({
  isLast,
  children,
}: {
  readonly isLast: boolean;
  readonly children: React.ReactNode;
}) {
  return (
    <div className="relative ps-6">
      {/* One opacity group so the spine and rounded branch never double-darken where they meet. */}
      <span
        aria-hidden
        className="pointer-events-none absolute start-2.5 -top-px bottom-0 w-3 text-muted-foreground opacity-45"
      >
        {isLast ? null : <span className="absolute inset-y-0 start-0 border-s border-current" />}
        <span className="absolute start-0 top-0 h-[calc(50%+1px)] w-full rounded-es-md border-s border-b border-current" />
      </span>
      {children}
    </div>
  );
}

function PendingSubagentRow({
  environmentId,
  childThreadId,
  title,
  action,
  onOpenThread,
}: {
  environmentId: EnvironmentId;
  childThreadId: ThreadId | null | undefined;
  title: string;
  action: React.ReactNode;
  onOpenThread: ComponentProps<typeof SubagentTurnItemLink>["onOpenThread"];
}) {
  const m = useMessages();
  const trigger = useSideThreadTrigger();
  const child = useQuietThreadShell(
    childThreadId ? scopeThreadRef(environmentId, childThreadId) : null,
  )?.source;
  const status = child?.activityRunStatus ?? child?.status ?? null;
  const displayTitle = formatSubagentDisplayTitle(title);
  return (
    <ThreadDetailsControl
      part="backgroundAgent"
      {...(childThreadId
        ? trigger(
            (intent) => {
              onOpenThread(childThreadId, undefined, intent);
            },
            { reference: { threadId: childThreadId, environmentId, title: displayTitle } },
          )
        : { render: <div /> })}
    >
      {child ? (
        <EnvironmentSubagentAvatar
          environmentId={environmentId}
          providerInstanceId={child.providerInstanceId}
          plain
        />
      ) : null}
      <span
        dir={textDirection(displayTitle)}
        className="min-w-0 flex-1 truncate text-left text-xs font-normal text-foreground"
      >
        {displayTitle}
      </span>
      {action ?? (
        <span className="shrink-0 text-xs font-normal text-muted-foreground/70">
          {threadRelationshipStatusLabel(status, m)}
        </span>
      )}
    </ThreadDetailsControl>
  );
}

export function BackgroundWorkDetailsTrigger(props: BackgroundWorkCommonProps) {
  const gt = useGT();
  const { open } = useThreadNowDisclosure();
  const streamsOutput = useCommandOutputStreaming(props.environmentId);
  const sections = buildBackgroundSections(
    props.tasks,
    props.turnItems,
    streamsOutput,
    props.lineLabel,
    gt,
  );
  const [only] = props.tasks.length === 1 ? sections : [];
  const [outputSeenFor, setOutputSeenFor] = useState<TurnItemId | null>(null);
  // Only the output says whether a running command has printed anything, so watch it until the
  // first text arrives, then stop. A silent command sends nothing after the first frame.
  const probedItemId =
    !open && only && !only.addsToLine && only.outputItemId !== outputSeenFor
      ? only.outputItemId
      : undefined;
  const probe = useEnvironmentQuery<CommandOutputView, unknown>(
    only && probedItemId
      ? orchestrationEnvironment.v2.commandOutput({
          environmentId: props.environmentId,
          input: {
            threadId: only.task.sourceThreadId ?? only.item?.threadId ?? props.threadId,
            itemId: probedItemId,
          },
        })
      : null,
  );
  if (probedItemId && probe.data && probe.data.output.text.length > 0) {
    setOutputSeenFor(probedItemId);
  }
  const repeatsLine =
    !!only && !only.addsToLine && (!only.outputItemId || only.outputItemId !== outputSeenFor);
  return <ThreadNowToggle onlyWhenClipped={repeatsLine} />;
}

type AgentRowsProps = {
  readonly parentRef: ScopedThreadRef;
  readonly rows: ReturnType<typeof buildBackgroundSections>;
  readonly onOpenThread: BackgroundWorkDetailsProps["onOpenThread"];
  readonly inPill: boolean;
};

function AgentDisclosure({
  childRef,
  title,
  onOpenThread,
  children,
}: {
  childRef: ScopedThreadRef | null;
  title: string;
  onOpenThread: AgentRowsProps["onOpenThread"];
  children: React.ReactNode;
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const [serchChat] = useSerchChat();
  const tasks = useQuietThreadShellSelector(
    serchChat ? childRef : null,
    (shell) => shell?.pendingBackgroundTasks,
  );
  const nested = tasks?.filter((task) => task.kind === "subagent");
  const projection = useQuietThreadProjection(open && nested?.length ? childRef : null);
  if (!childRef || !nested?.length)
    return <div className="col-start-2 flex min-w-0">{children}</div>;
  return (
    <div
      className="col-span-full grid grid-cols-subgrid items-center"
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          event.preventDefault();
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <Button
        ref={toggle}
        type="button"
        variant="ghost-muted"
        size="icon-xs-pill"
        data-nested-agents-toggle=""
        aria-label={`${gt`Subagents`}: ${title}`}
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <ChevronRightIcon className={open ? "rotate-90" : "rtl:rotate-180"} />
      </Button>
      <div className="flex min-w-0">{children}</div>
      {open ? (
        <div id={id} className="col-start-2 grid min-w-0 grid-cols-[auto_minmax(0,1fr)] ps-5">
          <AgentRows
            parentRef={childRef}
            inPill
            rows={buildBackgroundSections(
              nested,
              projection?.projection.turnItems ?? [],
              false,
              undefined,
              gt,
            )}
            onOpenThread={(threadId, environmentId, intent) =>
              onOpenThread(threadId, environmentId ?? childRef.environmentId, intent)
            }
          />
        </div>
      ) : null}
    </div>
  );
}

function AgentRows({ parentRef, rows, onOpenThread, inPill }: AgentRowsProps) {
  const requests = useChildThreadInputs(parentRef);
  return rows
    .map((row) => {
      const remote = row.agent?.remoteChild;
      const request = requests.find(
        (child) =>
          child.environmentId === (remote?.environmentId ?? parentRef.environmentId) &&
          child.id === (remote?.threadId ?? row.childThreadId),
      );
      const action = request ? (
        <span className="text-info-foreground group-hover/subagent:underline underline-offset-2">
          {request.hasPendingApprovals ? <T>Open approval</T> : <T>Open question</T>}
        </span>
      ) : null;
      return { ...row, action };
    })
    .sort((a, b) => Number(!!b.action) - Number(!!a.action))
    .map(({ task, agent, title, childThreadId, action }) => {
      const remote = agent?.remoteChild;
      const id = remote?.threadId ?? childThreadId;
      const childRef =
        inPill && id ? scopeThreadRef(remote?.environmentId ?? parentRef.environmentId, id) : null;
      return (
        <AgentDisclosure
          key={task.taskId}
          childRef={childRef}
          title={title}
          onOpenThread={onOpenThread}
        >
          {agent ? (
            <SubagentTurnItemLink
              parentRef={parentRef}
              item={agent}
              onOpenThread={onOpenThread}
              background={{ action, fallbackTitle: title, childThreadId }}
            />
          ) : (
            <PendingSubagentRow
              environmentId={parentRef.environmentId}
              childThreadId={childThreadId}
              title={title}
              action={action}
              onOpenThread={onOpenThread}
            />
          )}
        </AgentDisclosure>
      );
    });
}

function BackgroundWorkDetailsContent(
  props: BackgroundWorkDetailsProps & { readonly panelId: string; readonly inPill: boolean },
) {
  const gt = useGT();
  const subagentsId = useId();
  const streamsOutput = useCommandOutputStreaming(props.environmentId);
  const parentRef = scopeThreadRef(props.environmentId, props.threadId);
  const watches = props.tasks.filter(isPullRequestWatchTask);
  const sections = buildBackgroundSections(
    props.tasks,
    props.turnItems,
    streamsOutput,
    props.lineLabel,
    gt,
  );
  const agents = sections.filter((row) => row.task.kind === "subagent");
  const other = sections.filter((row) => row.task.kind !== "subagent");
  const showSubagentsHeading = other.length > 0 || watches.length > 0;
  return (
    <div
      id={props.panelId}
      data-agent-list={props.inPill && agents.length && !showSubagentsHeading ? "" : undefined}
      role="region"
      aria-label={gt`Background work`}
      className={cn(
        "grid grid-rows-[1fr] opacity-100 transition-[grid-template-rows,opacity] duration-200 ease-out starting:grid-rows-[0fr] starting:opacity-0 motion-reduce:transition-none",
        props.inPill && "[&>div>div]:mb-0 [&>div>div]:pe-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="relative mb-1.5 max-h-96 overflow-y-auto pe-0.5 [&>section:not(:first-child)]:pt-1">
          {agents.length > 0 ? (
            <section aria-labelledby={subagentsId} className="grid grid-cols-[auto_minmax(0,1fr)]">
              <h3
                id={subagentsId}
                className={cn(
                  "col-span-full flex min-h-5 items-center text-xs font-medium text-muted-foreground/75",
                  !props.inPill && "ps-6",
                  !showSubagentsHeading && "sr-only",
                )}
              >
                {gt`Subagents`}
              </h3>
              <AgentRows
                parentRef={parentRef}
                rows={agents}
                inPill={props.inPill}
                onOpenThread={props.onOpenThread}
              />
            </section>
          ) : null}
          {other.length > 0 ? (
            <section
              aria-label={
                other.every((row) => row.task.kind === "command") ? gt`Commands` : gt`Tasks`
              }
            >
              {other.map(({ task, title, command, commandAsTitle, outputItemId, item }, index) => {
                const output = outputItemId ? (
                  <CommandOutputPanel
                    environmentId={props.environmentId}
                    threadId={task.sourceThreadId ?? item?.threadId ?? props.threadId}
                    itemId={outputItemId}
                    resizable={props.tasks.length > 1 ? "compact" : "full"}
                  />
                ) : null;
                const isLast = index === other.length - 1 && watches.length === 0;
                const waiting = item?.status === "waiting" || backgroundWorkHoldsCompletion([task]);
                const status = (
                  <BackgroundWorkStatus
                    label={
                      waiting
                        ? gt({ context: "status of background work" })`Waiting`
                        : gt({ context: "status of background work" })`Running`
                    }
                    timing={
                      item?.startedAt
                        ? {
                            status: waiting && item.status === "running" ? "waiting" : item.status,
                            startedAt: DateTime.formatIso(item.startedAt),
                            completedAt: null,
                          }
                        : null
                    }
                  />
                );
                const singleInPill = props.inPill && props.tasks.length === 1;
                const showTitle =
                  !commandAsTitle && (!singleInPill || title !== props.lineLabel || !command);
                const content = (
                  <>
                    {showTitle ? (
                      <div className="flex items-baseline gap-2">
                        <span className="font-medium text-muted-foreground wrap-anywhere">
                          {title}
                        </span>
                        {!singleInPill ? status : null}
                      </div>
                    ) : null}
                    {command || outputItemId ? (
                      <ShellCommandBlock
                        flat={props.inPill}
                        command={command && commandDisplayText(command)}
                        status={commandAsTitle && !singleInPill ? status : null}
                      >
                        {output}
                      </ShellCommandBlock>
                    ) : null}
                  </>
                );
                return props.inPill ? (
                  <div
                    key={task.taskId}
                    dir={command ? "ltr" : undefined}
                    className="space-y-1.5 border-border py-2 text-xs first:pt-0 last:pb-0 not-first:border-t"
                  >
                    {content}
                  </div>
                ) : (
                  <BackgroundWorkBranchRow key={task.taskId} isLast={isLast}>
                    <div className="space-y-1 px-1.5 py-0.5 text-xs">{content}</div>
                  </BackgroundWorkBranchRow>
                );
              })}
            </section>
          ) : null}
          {watches.length > 0 ? (
            <div className={props.inPill ? undefined : "ps-6"}>
              <WatchedPullRequests threadRef={parentRef} tasks={watches} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function BackgroundWorkDetailsPanel(props: BackgroundWorkDetailsProps) {
  const { open, panelId, inPill } = useThreadNowDisclosure();
  if (!open) return null;
  return <BackgroundWorkDetailsContent {...props} panelId={panelId} inPill={inPill} />;
}
