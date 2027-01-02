import { useSerchChat } from "~/hooks/useSerchChat";
import { groupColorKey, storeIconShade } from "../localCustomColors";
import { useAtomValue } from "@effect/atom-react";
import { cn, randomUUID } from "../lib/utils";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import { enabledEnvironmentIds } from "@t3tools/client-runtime/state/connections";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  searchableThreadGroups,
  threadGroupSummaries,
  threadGroupName,
  threadGroupSearch,
} from "@t3tools/client-runtime/state/thread-groups";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";
import { T, useGT, useMessages, plural, part } from "gt-react";
import { CornerDownLeftIcon, ListTreeIcon, PlusIcon, SearchIcon } from "lucide-react";
import { lazy, Suspense, useId, useState } from "react";
import { create } from "zustand";

import { environmentCatalog } from "../connection/catalog";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { readEnvironmentThreadGroupsEnabled, readThreadShells } from "../state/entities";
import { environmentThreadShells, threadEnvironment, threadFamilies } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { textDirection } from "../textDirection";
import { Button } from "./ui/button";
import { DialogWindow } from "./DialogWindow";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogFooter,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { Kbd } from "./ui/kbd";
import { toastManager } from "./ui/toast";
import { ThreadGroupIcon } from "./ProjectFavicon";

// The full Lucide set loads only when a group is edited.
const IconColorEditor = lazy(() => import("./settings/ProjectIconPickerDialog"));

type Thread = EnvironmentThreadShell;
type Request =
  | { kind: "add"; threads: readonly Thread[] }
  | { kind: "rename" | "dissolve"; threads: readonly Thread[]; group: ThreadGroup };

interface NewGroupRequest {
  kind: "create";
  name: string;
  onSelect: (group: ThreadGroup) => void;
}
const useRequest = create<{ request: ((Request | NewGroupRequest) & { key: string }) | null }>(
  () => ({
    request: null,
  }),
);
export function openThreadGroupDialog(request: Request | NewGroupRequest) {
  useRequest.setState({ request: { ...request, key: randomUUID() } });
}

export function ThreadGroupDialogHost() {
  const request = useRequest((s) => s.request);
  if (!request) return null;
  const close = () => {
    if (useRequest.getState().request === request) useRequest.setState({ request: null });
  };
  return (
    <DialogWindow key={request.key} onWindowClosed={close}>
      {request.kind === "create" ? (
        <NewDraftGroup request={request} close={close} />
      ) : (
        <ThreadGroupDialog request={request} close={close} />
      )}
    </DialogWindow>
  );
}

const draftIcons = [
  { kind: "lucide", name: "hammer", color: "orange" },
  { kind: "lucide", name: "star", color: "blue" },
  { kind: "lucide", name: "telescope", color: "violet" },
  { kind: "lucide", name: "rocket", color: "green" },
  { kind: "lucide", name: "database", color: "cyan" },
  { kind: "lucide", name: "bug", color: "red" },
] as const satisfies readonly ThreadGroup["icon"][];

function NewDraftGroup({ request, close }: { request: NewGroupRequest; close: () => void }) {
  const gt = useGT();
  const [name, setName] = useState(request.name);
  const [icon, setIcon] = useState<ThreadGroup["icon"]>(draftIcons[0]);
  const groups = useAtomValue(searchableGroupsAtom);
  const normalized = threadGroupName(name);
  const existing = groups.find((entry) => entry.lowercaseName === normalized?.toLowerCase())?.group;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup className="sm:max-w-sm">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!normalized) return;
            close();
            request.onSelect(
              existing ?? { id: randomUUID(), name: normalized, ...(icon ? { icon } : {}) },
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <T>Create group</T>
            </DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <Input
              autoFocus
              aria-label={gt`Group name`}
              placeholder={gt`Group name`}
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.currentTarget.value)}
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {draftIcons.map((choice) => (
                <Button
                  type="button"
                  key={choice.name}
                  aria-label={choice.name}
                  aria-pressed={choice === icon}
                  variant={choice === icon ? "outline" : "ghost"}
                  size="icon-sm"
                  disabled={!!existing}
                  onClick={() => setIcon(choice)}
                >
                  <ThreadGroupIcon icon={choice} className="size-4" />
                </Button>
              ))}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" disabled={!normalized}>
              {existing ? gt`Add to group` : gt`Create group`}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

type GroupChange = { readonly thread: Thread; readonly group: ThreadGroup | null };

/** The changes that take each grouped thread out of its group. */
export function ungrouped(threads: readonly Thread[]): GroupChange[] {
  return threads.flatMap((thread) => (thread.group ? [{ thread, group: null }] : []));
}

/**
 * The groups a menu offers for `threads`, by name: each unsettled group that does not hold all
 * of them.
 * Null when a thread's machine has Thread groups off, so the menu has no group items.
 */
export function joinableGroups(threads: readonly Thread[]): ThreadGroup[] | null {
  if (!threads.every((thread) => readEnvironmentThreadGroupsEnabled(thread.environmentId)))
    return null;
  return appAtomRegistry
    .get(environmentThreadShells.listedThreadGroupsAtom)
    .filter((group) => threads.some((thread) => thread.group?.id !== group.id));
}

/**
 * Moves threads into or out of groups, each on its own environment. A thread that changed group
 * since the caller read it keeps its newer group. Returns the failed threads and their errors.
 */
export function useSetThreadGroups() {
  const gt = useGT();
  const m = useMessages();
  const setGroup = useOrchestrationCommand(threadEnvironment.setGroup, { reportFailure: false });
  return async (changes: readonly GroupChange[]) => {
    const results = await Promise.all(
      changes.map(({ thread, group }) =>
        setGroup({
          environmentId: thread.environmentId,
          input: { threadId: thread.id, group, expectedGroup: thread.group ?? null },
        }),
      ),
    );
    const failed = changes.flatMap(({ thread }, index) => {
      const result = results[index];
      if (result?._tag !== "Failure") return [];
      const error = squashAtomCommandFailure(result);
      const conflict =
        error instanceof Error && error.message.startsWith("The thread group changed.");
      const message = thrownErrorMessage(error, m) ?? gt`Check the connection and try again.`;
      return [{ index, thread, conflict, message }];
    });
    if (failed.length > 0) {
      const conflict = failed.find((failure) => failure.conflict);
      const other = failed.find((failure) => !failure.conflict);
      toastManager.add({
        type: "error",
        title: gt`Some threads could not be updated`,
        description: [conflict?.message, other?.message].filter(Boolean).join(" "),
      });
    }
    return failed;
  };
}

const searchableGroupsAtom = Atom.make((get) =>
  searchableThreadGroups(get(environmentThreadShells.listedThreadGroupsAtom)),
);
const EMPTY_SEARCHABLE_GROUPS_ATOM = Atom.make<Atom.Type<typeof searchableGroupsAtom>>([]);
const ZERO_MEMBER_COUNT_ATOM = Atom.make(0);

const visibleThreadsAtom = Atom.make((get) =>
  filterVisibleThreadListThreads(get(environmentThreadShells.threadShellsAtom), {
    delegatedUnderParent: get(environmentThreadShells.delegatedUnderParentAtom),
  }),
);

const visibleGroupMemberCountAtom = Atom.family((groupId: string) =>
  Atom.make(
    (get) => get(visibleThreadsAtom).filter((thread) => thread.group?.id === groupId).length,
  ),
);

// The server's row. The shown one already has the group a save in flight asks for.
function serverThread(get: <A>(atom: Atom.Atom<A>) => A, { environmentId, id }: Thread) {
  return get(threadFamilies.snapshotAtom(environmentId))?.threads.find((t) => t.id === id);
}

// A partially created group may be settled or still in flight. Respect a subsequent rename.
const createdGroupsAtom = Atom.family((created: readonly ThreadGroup[]) =>
  Atom.make((get) => {
    const previous = Option.getOrElse(get.self<readonly ThreadGroup[]>(), () => created);
    const environmentIds = [...enabledEnvironmentIds(get(environmentCatalog.catalogValueAtom))];
    return previous.map((group) => {
      const members = environmentIds.flatMap((id) =>
        (get(threadFamilies.snapshotAtom(id))?.threads ?? []).filter(
          (thread) => thread.archivedAt === null && thread.group?.id === group.id,
        ),
      );
      return (members.find((thread) => thread.group?.icon) ?? members[0])?.group ?? group;
    });
  }),
);

const groupSummariesAtom = Atom.make((get) =>
  threadGroupSummaries(get(environmentThreadShells.navigationThreadShellsAtom)),
);

function GroupResults({
  name,
  setName,
  canCreate,
  onCancel,
  onCreate,
  groups,
  thread,
  busy,
  onSelect,
}: {
  name: string;
  setName: (name: string) => void;
  canCreate: boolean;
  onCancel: () => void;
  onCreate: () => void;
  groups: readonly ThreadGroup[];
  thread: Thread | undefined;
  busy: boolean;
  onSelect: (group: ThreadGroup) => void;
}) {
  const gt = useGT();
  const [serchChat] = useSerchChat();
  const summaries = useAtomValue(groupSummariesAtom);
  const listId = useId();
  const [highlight, setHighlight] = useState<string>();
  const selected =
    highlight === undefined
      ? groups.find((group) => group.name.toLowerCase() === name.trim().toLowerCase())?.id
      : highlight;
  const active = groups.length
    ? Math.max(
        0,
        groups.findIndex((group) => group.id === selected),
      )
    : -1;
  const choose = (index: number) => {
    const group = groups[index];
    if (busy) return;
    if (group) onSelect(group);
    else if (canCreate) onCreate();
  };
  const optionId = (index: number) => listId + "-" + index;
  return (
    <>
      <div className="mx-2 flex items-center border-b border-foreground/7 px-2 py-2.5 text-base">
        <SearchIcon aria-hidden className="size-4.5 shrink-0 text-muted-foreground" />
        <Input
          unstyled
          className="min-w-0 flex-1"
          role="combobox"
          aria-label={gt`Group name`}
          aria-autocomplete="list"
          aria-expanded={groups.length > 0}
          aria-controls={listId}
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          autoFocus
          placeholder={gt`Find or create a group…`}
          value={name}
          maxLength={80}
          disabled={busy}
          onChange={(event) => {
            setName(event.target.value);
            setHighlight(undefined);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter") {
              event.preventDefault();
              choose(active);
            } else if (groups.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
              event.preventDefault();
              const next =
                event.key === "ArrowDown"
                  ? (active + 1) % groups.length
                  : active <= 0
                    ? groups.length - 1
                    : active - 1;
              setHighlight(groups[next]?.id);
              event.currentTarget.ownerDocument
                .getElementById(optionId(next))
                ?.scrollIntoView({ block: "nearest" });
            }
          }}
        />
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={gt`Search groups`}
        className="mx-2 my-2 max-h-[40dvh] overflow-y-auto overscroll-contain empty:hidden"
      >
        {groups.map((group, index) => {
          const summary = summaries.get(group.id);
          return (
            <div
              id={optionId(index)}
              key={group.id}
              role="option"
              aria-selected={active === index}
              aria-disabled={busy}
              onPointerMove={() => {
                if (index !== active) setHighlight(group.id);
              }}
              onClick={() => choose(index)}
              className="flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-base aria-selected:bg-foreground/8 aria-disabled:cursor-default"
            >
              <span
                className={
                  serchChat
                    ? "flex size-9 shrink-0 items-center justify-center rounded-lg bg-foreground/5 text-muted-foreground"
                    : "text-muted-foreground"
                }
              >
                <ThreadGroupIcon
                  colorKey={thread ? groupColorKey(thread.environmentId, group.id) : undefined}
                  icon={group.icon}
                  className="size-4.5 [&_svg]:text-inherit!"
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate leading-5" dir={textDirection(group.name)}>
                  {group.name}
                </span>
                {serchChat && summary ? (
                  <span className="block truncate text-sm leading-4.5 text-muted-foreground">
                    {gt`${plural({ count: summary.count }, { one: part`${{ count: summary.count }} thread`, other: part`${{ count: summary.count }} threads` })}`}
                    {summary.latestTitle ? (
                      <>
                        {" "}
                        · <bdi>{summary.latestTitle}</bdi>
                      </>
                    ) : null}
                  </span>
                ) : null}
              </span>
              {serchChat && active === index ? (
                <Kbd variant="outline" aria-hidden>
                  <CornerDownLeftIcon className="size-3.5" />
                </Kbd>
              ) : null}
            </div>
          );
        })}
      </div>
      <div
        className={cn(
          "mx-2 flex flex-wrap items-center justify-end gap-2 px-1 py-2.5",
          groups.length > 0 && "border-t border-foreground/7",
        )}
      >
        <Button
          type="button"
          size={serchChat ? "sm-pill" : "sm"}
          variant="ghost-muted"
          disabled={busy}
          onClick={onCancel}
        >
          <T>Cancel</T>
        </Button>
        <Button
          type="button"
          size={serchChat ? "sm-pill" : "sm"}
          variant="secondary"
          disabled={busy || !canCreate}
          onClick={onCreate}
        >
          <PlusIcon aria-hidden />
          <T>Create group</T>
        </Button>
      </div>
    </>
  );
}

type PendingThread = { thread: Thread; conflict: boolean };

// The conflict can arrive before the shell update. Capture only the first move so a later
// change while the dialog is open still fails the next membership check.
const pendingThreadsAtom = Atom.family((failed: readonly PendingThread[]) =>
  Atom.make((get) => {
    const previous = Option.getOrElse(get.self<readonly PendingThread[]>(), () => failed);
    return previous.map((entry) => {
      if (!entry.conflict) return entry;
      const { thread } = entry;
      const current = serverThread(get, thread);
      // A missing row is not a move. It returns when the thread leaves the archive.
      if (
        !current ||
        (current.group?.id === thread.group?.id && current.group?.name === thread.group?.name)
      ) {
        return entry;
      }
      return { thread: { ...thread, group: current.group }, conflict: false };
    });
  }),
);

function ThreadGroupDialog({ request, close }: { request: Request; close: () => void }) {
  const gt = useGT();
  const listedGroups = useAtomValue(
    request.kind === "add" ? searchableGroupsAtom : EMPTY_SEARCHABLE_GROUPS_ATOM,
  );
  const memberCount = useAtomValue(
    request.kind === "rename"
      ? visibleGroupMemberCountAtom(request.group.id)
      : ZERO_MEMBER_COUNT_ATOM,
  );
  const [name, setName] = useState(request.kind === "rename" ? request.group.name : "");
  // The heading may miss the icon when a filter hides the member that holds it.
  const [icon] = useState<ThreadGroup["icon"] | null>(() =>
    request.kind === "rename"
      ? (request.group.icon ??
        readThreadShells().find(
          (thread) => thread.group?.id === request.group.id && thread.group.icon,
        )?.group?.icon)
      : undefined,
  );
  const [busy, setBusy] = useState(false);
  // A new group is in the list before the reply, but the dialog that makes it must not offer it.
  const [groups, setOfferedGroups] = useState(listedGroups);
  if (!busy && groups !== listedGroups) setOfferedGroups(listedGroups);
  const [failedThreads, setFailedThreads] = useState<readonly PendingThread[]>([]);
  const pending = useAtomValue(pendingThreadsAtom(failedThreads));
  const pendingThreads =
    pending.length > 0 ? pending.map((entry) => entry.thread) : request.threads;
  const [created, setCreated] = useState<readonly ThreadGroup[]>([]);
  const retryGroups = useAtomValue(createdGroupsAtom(created));
  const setGroups = useSetThreadGroups();
  const removing = request.kind === "dissolve";
  const groupName = threadGroupName(name);
  // Only groups created by this dialog can be retried outside the list of offered groups.
  const namedGroup =
    groups.find((g) => g.lowercaseName === groupName?.toLowerCase())?.group ??
    retryGroups.find((g) => g.name === groupName);
  const matchesSearch = threadGroupSearch(groupName ?? "");

  const apply = async (target: ThreadGroup | null, shade?: string) => {
    setBusy(true);
    // A rename or ungroup covers every member, including threads a filter or the archive hides.
    const targets =
      request.kind === "add"
        ? pendingThreads
        : readThreadShells().filter((thread) => thread.group?.id === request.group.id);
    // A thread may move away and back while another server is still saving.
    const attempt = pendingThreadsAtom(
      request.kind === "add" ? targets.map((thread) => ({ thread, conflict: true })) : [],
    );
    // A new group can be renamed and hidden before the last server replies.
    const creating =
      request.kind === "add" &&
      targets.length > 1 &&
      target &&
      !groups.some((g) => g.group.id === target.id) &&
      !retryGroups.some((g) => g.id === target.id)
        ? createdGroupsAtom([target, ...retryGroups])
        : undefined;
    const releaseCreated = creating && appAtomRegistry.mount(creating);
    const release = appAtomRegistry.mount(attempt);
    const failed = await setGroups(targets.map((thread) => ({ thread, group: target })));
    const duringSave = appAtomRegistry.get(attempt);
    const observed = creating && appAtomRegistry.get(creating);
    releaseCreated?.();
    release();
    if (failed.length === 0) {
      if (request.kind !== "add" && targets.length > 0) {
        storeIconShade(
          [
            ...new Set(
              targets.map(({ environmentId }) => groupColorKey(environmentId, request.group.id)),
            ),
          ],
          target?.icon,
          shade,
        );
      }
      close();
      return;
    }
    if (request.kind === "add") {
      if (observed && failed.length < targets.length) setCreated(observed);
      setFailedThreads(
        failed.map((failure) => {
          const firstMove = duringSave[failure.index];
          if (!failure.conflict || !firstMove || firstMove.conflict) return failure;
          const { thread } = failure;
          const current = serverThread((atom) => appAtomRegistry.get(atom), thread);
          // Only a return to the submitted membership supersedes the first move.
          return current &&
            current.group?.id === thread.group?.id &&
            current.group?.name === thread.group?.name
            ? { thread, conflict: false }
            : firstMove;
        }),
      );
    }
    setBusy(false);
  };

  if (request.kind === "rename") {
    const environmentId = request.threads[0]?.environmentId;
    return (
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !busy) close();
        }}
      >
        <Suspense fallback={null}>
          <IconColorEditor
            name={request.group.name}
            current={icon}
            count={memberCount}
            colorKey={environmentId ? groupColorKey(environmentId, request.group.id) : undefined}
            busy={busy}
            onCancel={close}
            onSave={async (edit) => {
              const normalized = threadGroupName(edit.name);
              if (normalized && !busy)
                await apply(
                  {
                    id: request.group.id,
                    name: normalized,
                    ...(edit.icon ? { icon: edit.icon } : {}),
                  },
                  edit.shade,
                );
            }}
          />
        </Suspense>
      </Dialog>
    );
  }
  const moving = request.threads.some((thread) => thread.group);
  const title = removing ? gt`Ungroup threads` : moving ? gt`Move to group` : gt`Add to group`;
  const available = groups
    .filter((g) => pendingThreads.some((t) => t.group?.id !== g.group.id) && matchesSearch(g))
    .map(({ group }) => group);
  if (
    namedGroup &&
    !available.some((group) => group.id === namedGroup.id) &&
    retryGroups.includes(namedGroup)
  ) {
    available.push(namedGroup);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup
        className={removing ? "sm:max-w-md" : "max-w-[29rem]"}
        showCloseButton={removing}
        bottomStickOnMobile={removing}
      >
        {removing ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void apply(null);
            }}
          >
            <DialogHeader>
              <DialogTitle>
                <span className="flex items-center gap-2">
                  <ListTreeIcon className="size-4" />
                  {title}
                </span>
              </DialogTitle>
              <DialogDescription>
                <T>Threads stay in their current lists.</T>
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={close}>
                <T>Cancel</T>
              </Button>
              <Button type="submit" disabled={busy}>
                {title}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <>
            <DialogTitle>
              <span className="block px-4 pt-4 text-sm font-medium">{title}</span>
            </DialogTitle>
            <GroupResults
              name={name}
              setName={setName}
              canCreate={!!groupName && !namedGroup}
              onCancel={close}
              onCreate={() => {
                if (groupName) void apply({ id: randomUUID(), name: groupName });
              }}
              groups={available}
              thread={request.threads[0]}
              busy={busy}
              onSelect={(group) => void apply(group)}
            />
          </>
        )}
      </DialogPopup>
    </Dialog>
  );
}
