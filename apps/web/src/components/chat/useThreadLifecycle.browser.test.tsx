import * as Cause from "effect/Cause";
import * as Atom from "effect/reactivity/Atom";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { ChildThreadApproval } from "@t3tools/client-runtime/state/thread-requests";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

const state = vi.hoisted(() => ({
  childThreadInputs: [] as EnvironmentThreadShell[],
  approvals: null as Atom.Atom<readonly ChildThreadApproval[]> | null,
  switchRef: (async () => undefined) as (input: unknown) => Promise<unknown>,
  threadActions: {} as Record<string, unknown>,
}));

vi.mock(import("../../state/session"), async (importOriginal) => ({
  ...(await importOriginal()),
  useEnvironmentScope: (() => true) as never,
  readEnvironmentScope: (() => true) as never,
}));

vi.mock(import("../../state/use-atom-command"), async (importOriginal) => ({
  ...(await importOriginal()),
  useAtomCommand: (() => (input: unknown) => state.switchRef(input)) as never,
}));

vi.mock(import("../../state/use-orchestration-command"), async (importOriginal) => ({
  ...(await importOriginal()),
  useOrchestrationCommand: (() => (input: unknown) => state.switchRef(input)) as never,
}));

vi.mock(import("../../hooks/useThreadActions"), async (importOriginal) => ({
  ...(await importOriginal()),
  useThreadActions: (() => state.threadActions) as never,
  useMarkThreadVisited: (() => () => undefined) as never,
}));

vi.mock(import("../../state/entities"), async (importOriginal) => ({
  ...(await importOriginal()),
  useChildThreadInputs: (() => state.childThreadInputs) as never,
}));

vi.mock(import("../../state/threads"), async (importOriginal) => {
  const threads = await importOriginal();
  return {
    ...threads,
    childThreadApprovalsAtom: (ref) => state.approvals ?? threads.childThreadApprovalsAtom(ref),
  };
});

import { selectThreadRightPanelState, useRightPanelStore } from "../../rightPanelStore";
import { render } from "../../../test/render";
import { useThreadLifecycle } from "./useThreadLifecycle";
import { projectThreadStatus, ThreadStatusPill } from "./ThreadStatusPill";
import { ComposerBannerStack } from "./ComposerBannerStack";

const environmentId = EnvironmentId.make("environment:test");

function setup() {
  state.approvals = null;
  state.childThreadInputs = [];
  state.switchRef = async () => undefined;
  state.threadActions = {};
}

function threadInput(threadId: string, branch: string) {
  const ref = scopeThreadRef(environmentId, ThreadId.make(threadId));
  const thread = { id: ref.threadId, environmentId, branch, worktreePath: null };
  return {
    routeThreadKey: scopedThreadKey(ref),
    activeThread: thread as never,
    activeThreadId: ref.threadId,
    activeThreadRef: ref,
    threadDetailRef: ref,
    activeThreadKey: scopedThreadKey(ref),
    localCheckoutBranchMismatch: { threadBranch: branch, currentBranch: "main" },
  };
}

type ThreadInput = ReturnType<typeof threadInput>;
type Shortcuts = ReturnType<typeof useThreadLifecycle>["shortcuts"];

it("keeps only uncovered child requests in the status when the parent shows a decision card", async () => {
  setup();
  const parent = threadInput("parent", "main");
  const id = ThreadId.make("child");
  const remote = EnvironmentId.make("remote");
  state.childThreadInputs = [
    { id, environmentId, title: "Local", hasPendingApprovals: true, lineage: {} },
    { id, environmentId: remote, title: "Remote", hasPendingApprovals: true, lineage: {} },
    {
      id: ThreadId.make("question"),
      environmentId,
      title: "Question",
      hasPendingApprovals: false,
      lineage: {},
    },
  ] as EnvironmentThreadShell[];
  state.approvals = Atom.make<readonly ChildThreadApproval[]>([
    { thread: scopeThreadRef(environmentId, id), title: "Local", approval: {} as never },
  ]);
  await using screen = await render(
    <RestoreBranchHarness
      thread={parent}
      currentRouteThreadKeyRef={{ current: parent.routeThreadKey }}
      refreshGitStatus={() => undefined}
      focusComposer={() => undefined}
    />,
  );
  await expect.element(screen.getByRole("button", { name: "Local" })).not.toBeInTheDocument();
  await expect.element(screen.getByRole("button", { name: "Remote" })).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Question", exact: true })).toBeVisible();
});

it.each([
  { remote: false, approval: false, link: "Open question" },
  { remote: true, approval: false, link: "Open question" },
  { remote: true, approval: true, link: "Open approval" },
])("opens the child in its environment ($remote, $link)", async ({ remote, approval, link }) => {
  setup();
  const parent = threadInput("parent", "main");
  const childEnvironmentId = remote ? EnvironmentId.make("remote") : environmentId;
  state.childThreadInputs = [
    {
      id: ThreadId.make("child"),
      environmentId: childEnvironmentId,
      title: "Child",
      hasPendingApprovals: approval,
      lineage: { sideChat: false },
    } as EnvironmentThreadShell,
  ];
  await using screen = await render(
    <RestoreBranchHarness
      thread={parent}
      currentRouteThreadKeyRef={{ current: parent.routeThreadKey }}
      refreshGitStatus={() => undefined}
      focusComposer={() => undefined}
    />,
    { router: "/environment:test/parent" },
  );
  const action = screen.getByRole("button", { name: link, exact: true });
  if (!remote) {
    const before = useRightPanelStore.getState();
    try {
      const route = screen.router?.state.location.pathname;
      await action.click();
      await screen.getByRole("button", { name: "Child", exact: true }).click();
      expect(
        selectThreadRightPanelState(
          useRightPanelStore.getState().byThreadKey,
          parent.activeThreadRef,
        ).surfaces.map((s) => s.id),
      ).toEqual(["thread:child"]);
      expect(screen.router?.state.location.pathname).toBe(route);
      await action.click({ button: "middle" });
    } finally {
      useRightPanelStore.setState(before);
    }
  } else await action.click();
  await vi.waitFor(() =>
    expect(screen.router?.state.location.pathname).toBe(
      `/${encodeURIComponent(childEnvironmentId)}/child`,
    ),
  );
});

function RestoreBranchHarness(props: {
  readonly thread: ThreadInput;
  readonly currentRouteThreadKeyRef: { readonly current: string | null };
  readonly refreshGitStatus: () => void;
  readonly focusComposer: () => void;
  readonly shell?: EnvironmentThreadShell;
  readonly onShortcuts?: (shortcuts: Shortcuts) => void;
  readonly resetLocalDispatch?: () => void;
  readonly setThreadError?: (threadId: ThreadId | null, error: string | null) => void;
}) {
  const lifecycle = useThreadLifecycle({
    ...props.thread,
    environmentId,
    currentRouteThreadKeyRef: props.currentRouteThreadKeyRef,
    canOperateThread: true,
    clientSettingsHydrated: true,
    activeThreadShell: props.shell ?? null,
    threadDriver: null,
    limitRecoveryHoldsSnooze: false,
    activeLatestRun: null as never,
    activeProjectCwd: "/repo",
    serverConfig: props.shell ? ({} as never) : null,
    runtimeMode: "full-access" as never,
    isWorking: false,
    runIsLive: false,
    pendingBackgroundTasks: [{ taskId: "background-command", kind: "command" }] as never,
    turnItems: [],
    activePendingApproval: null as never,
    activePendingUserInput: null as never,
    gitStatusQuery: { refresh: props.refreshGitStatus },
    composerRef: {
      current: {
        focusAtEnd: props.focusComposer,
        getSendContext: () => ({ providerAvailable: true, selectedModelSelection: null }),
      },
    } as never,
    composerDraftTarget: { kind: "thread", ref: props.thread.activeThreadRef } as never,
    sendInFlightRef: { current: false },
    setOptimisticUserMessages: () => undefined,
    setThreadError: props.setThreadError ?? (() => undefined),
    clearUsageLimitsFor: () => undefined,
    beginLocalDispatch: () => undefined,
    resetLocalDispatch: props.resetLocalDispatch ?? (() => undefined),
    scrollToEnd: () => undefined,
    persistThreadSettingsForNextTurn: async () => ({ _tag: "Success", value: undefined }) as never,
  });
  props.onShortcuts?.(lifecycle.shortcuts);
  return (
    <>
      {lifecycle.childInputNow?.description}
      {lifecycle.childInputNow?.actions}
      {lifecycle.workNow?.actions}
      <button
        type="button"
        disabled={lifecycle.isRestoringThreadBranch}
        onClick={lifecycle.handleSwitchCheckoutToThreadStable}
      >
        {lifecycle.isRestoringThreadBranch ? "Restoring..." : "Restore branch"}
      </button>
      <button
        type="button"
        onClick={() => void lifecycle.sendStandaloneCommand("/goal clear", "Failed")}
      >
        Clear goal
      </button>
    </>
  );
}

it.each(["a", "b", "navigation"] as const)(
  "isolates restore completion and queued focus for %s",
  async (scenario) => {
    const first = scenario === "b" ? "b" : "a";
    setup();
    const completions: Array<(result: unknown) => void> = [];
    const switchRef = vi.fn(() => new Promise<unknown>((resolve) => completions.push(resolve)));
    state.switchRef = switchRef;
    const threadA = threadInput("thread:a", "feature-a");
    const threadB = threadInput("thread:b", "feature-b");
    const currentRouteThreadKeyRef = { current: threadA.routeThreadKey };
    const refreshGitStatus = vi.fn();
    const focusComposer = vi.fn();
    const harness = (thread: ThreadInput) => (
      <RestoreBranchHarness
        thread={thread}
        currentRouteThreadKeyRef={currentRouteThreadKeyRef}
        refreshGitStatus={refreshGitStatus}
        focusComposer={focusComposer}
      />
    );
    await using screen = await render(harness(threadA));
    const focusFrames: FrameRequestCallback[] = [];
    using _frame = vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      focusFrames.push(callback);
      return 0;
    });

    await page.getByRole("button", { name: "Restore branch" }).click();
    await expect.element(page.getByRole("button", { name: "Restoring..." })).toBeDisabled();

    // ChatView stays mounted across server threads, so the hook sees thread B in place.
    currentRouteThreadKeyRef.current = threadB.routeThreadKey;
    await screen.rerender(harness(threadB));
    await expect.element(page.getByRole("button", { name: "Restore branch" })).toBeEnabled();
    await page.getByRole("button", { name: "Restore branch" }).click();
    expect(switchRef).toHaveBeenLastCalledWith(
      expect.objectContaining({ input: { cwd: "/repo", refName: "feature-b" } }),
    );

    // Back on thread A, its own restore is still pending, so it can't start a second one.
    currentRouteThreadKeyRef.current = threadA.routeThreadKey;
    await screen.rerender(harness(threadA));
    await expect.element(page.getByRole("button", { name: "Restoring..." })).toBeDisabled();
    currentRouteThreadKeyRef.current = threadB.routeThreadKey;
    await screen.rerender(harness(threadB));

    const completed = first === "a" ? threadA : threadB;
    const pending = first === "a" ? threadB : threadA;
    currentRouteThreadKeyRef.current = pending.routeThreadKey;
    await screen.rerender(harness(pending));
    completions[first === "a" ? 0 : 1]!({
      _tag: "Success",
      value: { refName: completed.localCheckoutBranchMismatch.threadBranch },
    });
    await vi.waitFor(() => expect(refreshGitStatus).toHaveBeenCalledOnce());
    expect(focusComposer).not.toHaveBeenCalled();
    await expect.element(page.getByRole("button", { name: "Restoring..." })).toBeDisabled();
    expect(switchRef).toHaveBeenCalledTimes(2);

    completions[first === "a" ? 1 : 0]!({
      _tag: "Success",
      value: { refName: pending.localCheckoutBranchMismatch.threadBranch },
    });
    await expect.element(page.getByRole("button", { name: "Restore branch" })).toBeEnabled();
    expect(refreshGitStatus).toHaveBeenCalledTimes(2);
    expect(focusComposer).not.toHaveBeenCalled();
    expect(focusFrames).toHaveLength(1);
    if (scenario === "navigation") {
      currentRouteThreadKeyRef.current = completed.routeThreadKey;
      await screen.rerender(harness(completed));
    }
    focusFrames[0]!(0);
    expect(focusComposer).toHaveBeenCalledTimes(scenario === "navigation" ? 0 : 1);
  },
);

it.each(["Success", "Failure"] as const)(
  "keeps background stop requests per thread after %s",
  async (outcome) => {
    setup();
    const completions: Array<(result: unknown) => void> = [];
    state.switchRef = vi.fn(() => new Promise((resolve) => completions.push(resolve)));
    const threadA = threadInput("thread:a", "feature-a");
    const threadB = threadInput("thread:b", "feature-b");
    const currentRouteThreadKeyRef = { current: threadA.routeThreadKey };
    const harness = (thread: ThreadInput) => (
      <RestoreBranchHarness
        thread={thread}
        currentRouteThreadKeyRef={currentRouteThreadKeyRef}
        refreshGitStatus={() => undefined}
        focusComposer={() => undefined}
      />
    );
    await using screen = await render(harness(threadA));
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "Stopping..." })).toBeDisabled();
    await screen.rerender(harness(threadB));
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await screen.rerender(harness(threadA));
    await expect.element(page.getByRole("button", { name: "Stopping..." })).toBeDisabled();
    completions[0]!(
      outcome === "Success"
        ? { _tag: "Success", value: undefined }
        : { _tag: "Failure", cause: Cause.fail(new Error("stop failed")) },
    );
    if (outcome === "Success") {
      await expect.element(page.getByRole("button", { name: "Stopping..." })).toBeDisabled();
    } else {
      await expect.element(page.getByRole("button", { name: "Stop", exact: true })).toBeEnabled();
    }
    await screen.rerender(harness(threadB));
    await expect.element(page.getByRole("button", { name: "Stopping..." })).toBeDisabled();
    expect(state.switchRef).toHaveBeenCalledTimes(2);
    completions[1]!({ _tag: "Success", value: undefined });
  },
);

it.each([{ switchThread: false, resets: 1 }])(
  "a failed goal command resets the local send only on its own thread (switch: $switchThread)",
  async ({ switchThread, resets }) => {
    setup();
    const completions: Array<(result: unknown) => void> = [];
    state.switchRef = vi.fn(() => new Promise((resolve) => completions.push(resolve)));
    const resetLocalDispatch = vi.fn();
    const setThreadError = vi.fn();
    const threadA = threadInput("thread:a", "main");
    const threadB = threadInput("thread:b", "main");
    const currentRouteThreadKeyRef = { current: threadA.routeThreadKey };
    const harness = (thread: ThreadInput) => (
      <RestoreBranchHarness
        thread={thread}
        currentRouteThreadKeyRef={currentRouteThreadKeyRef}
        refreshGitStatus={() => undefined}
        focusComposer={() => undefined}
        resetLocalDispatch={resetLocalDispatch}
        setThreadError={setThreadError}
      />
    );
    await using screen = await render(harness(threadA));
    await page.getByRole("button", { name: "Clear goal" }).click();
    await vi.waitFor(() => expect(completions).toHaveLength(1));
    if (switchThread) {
      // ChatView stays mounted, so thread B's own send shares this local dispatch state.
      currentRouteThreadKeyRef.current = threadB.routeThreadKey;
      await screen.rerender(harness(threadB));
    }
    completions[0]!({ _tag: "Failure", cause: Cause.fail(new Error("clear failed")) });
    await vi.waitFor(() =>
      expect(setThreadError).toHaveBeenLastCalledWith(threadA.activeThreadId, "clear failed"),
    );
    expect(resetLocalDispatch).toHaveBeenCalledTimes(resets);
  },
);

it("keeps competing send actions visible and routes secondary work through the disclosure", async () => {
  const stop = vi.fn();
  const cancel = vi.fn();
  const work = {
    id: "work",
    icon: null,
    title: "Tests",
    actions: (
      <button type="button" onClick={stop}>
        Stop
      </button>
    ),
  };
  const held = {
    id: "held-composer-send",
    variant: "info",
    icon: null,
    title: "Sending",
    actions: (
      <button type="button" onClick={cancel}>
        Cancel
      </button>
    ),
  } as const;
  const attention = { id: "request", icon: null, title: "Review required" };
  const display = projectThreadStatus([held], attention, work, null);
  if (!display?.pill) throw new Error("Expected an approval pill");
  await using screen = await render(
    <>
      <ThreadStatusPill status={display.pill} />
      <ComposerBannerStack items={display.banners} />
    </>,
  );
  await expect.element(screen.getByRole("alert")).toHaveTextContent("Review required");
  await screen.getByRole("button", { name: "Cancel" }).click();
  expect(cancel).toHaveBeenCalledOnce();
  const trigger = screen.getByRole("button", { name: /1 more/ });
  await trigger.click();
  await page.getByRole("button", { name: "Stop" }).click();
  expect(stop).toHaveBeenCalledOnce();
  await userEvent.keyboard("{Escape}");
  await expect.element(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.element(trigger).toHaveFocus();
});

it("keeps keyboard focus when a secondary action removes its row and then the disclosure", async () => {
  const work = {
    id: "work",
    icon: null,
    title: "Tests",
    actions: <button type="button">Stop</button>,
  };
  const goal = {
    id: "goal",
    icon: null,
    title: "Goal",
    actions: <button type="button">Clear</button>,
  };
  const attention = { id: "attention", icon: null, title: "Review required" };
  function view(count: number) {
    const display = projectThreadStatus(
      [],
      attention,
      count === 2 ? work : null,
      count > 0 ? goal : null,
    );
    return (
      <div data-chat-composer-stack="">
        {display?.pill ? <ThreadStatusPill status={display.pill} /> : null}
        <textarea data-testid="composer-editor" aria-label="Message" />
      </div>
    );
  }
  await using screen = await render(view(2));
  await screen.getByRole("button", { name: /2 more/ }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await screen.rerender(view(1));
  const trigger = screen.getByRole("button", { name: /1 more/ });
  await expect.element(trigger).toHaveFocus();
  if (trigger.element().getAttribute("aria-expanded") !== "true") await trigger.click();
  await page.getByRole("button", { name: "Clear" }).click();
  await screen.rerender(view(0));
  const editor = screen.getByRole("textbox");
  await expect.element(editor).toHaveFocus();
  await screen.rerender(view(2));
  await screen.rerender(view(0));
  await expect.element(editor).toHaveFocus();
});
