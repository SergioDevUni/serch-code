import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";

import { SidebarPointerSensor } from "../Sidebar.pointer";
import {
  dataTransferHasComposerMention,
  type ComposerMentionDragHandlers,
} from "./composerMentionDrag";
import { isInsideRestingComposerControlScope } from "./composerEventScope";
import type { ThreadContextDropRef } from "./threadContextDrop.logic";

export const THREAD_CONTEXT_DROP_EVENT = "t3-thread-context-drop";

export function startThreadContextDrag(
  event: PointerEvent,
  thread: ThreadContextDropRef,
  onStart: () => void = () => {},
) {
  if (!event.isPrimary || event.button !== 0 || event.pointerType === "touch") return;
  const doc = event.view?.document ?? document;
  return new SidebarPointerSensor({
    event,
    active: `${thread.environmentId}:${thread.threadId}`,
    options: {
      distance: 6,
      onAttach: () => {},
      onFinish: endThreadContextDrag,
      onDrop: (point) => dropThreadContext(point, [thread], doc),
    },
    onStart,
    onMove: (point) =>
      moveThreadContextDrag(point, { title: thread.title ?? thread.threadId, count: 1 }, doc),
    onPending: () => {},
    onAbort: () => {},
    onCancel: () => {},
    onEnd: () => {},
  });
}

export function useThreadContextDrop(
  targetRef: RefObject<HTMLElement | null>,
  environmentId: EnvironmentId,
  targetKey: string,
  onDrop: (refs: ReadonlyArray<ThreadContextDropRef>, isActive: () => boolean) => void,
  mentions?: {
    readonly handlers: ComposerMentionDragHandlers;
    readonly active: boolean;
    readonly setActive: (active: boolean) => void;
  },
) {
  const onEnter = useEffectEvent((event: DragEvent) => {
    if (!isInsideRestingComposerControlScope(event.target)) mentions?.handlers.onDragEnter(event);
  });
  const onOver = useEffectEvent((event: DragEvent) => {
    if (!isInsideRestingComposerControlScope(event.target)) mentions?.handlers.onDragOver(event);
  });
  const onMention = useEffectEvent((event: DragEvent) => {
    if (!isInsideRestingComposerControlScope(event.target)) mentions?.handlers.onDrop(event);
  });
  const onText = useEffectEvent((text: string) => mentions?.handlers.insertText(text));
  const handleDrop = useEffectEvent(onDrop);
  const clearMention = useEffectEvent(() => mentions?.setActive(false));
  const over = mentions?.active;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- the highlight belongs to the enclosing workspace, outside the composer
  useLayoutEffect(() => {
    if (!over) return;
    const target = composerDropTarget(targetRef.current);
    target?.setAttribute(DROP_OVER_ATTRIBUTE, "true");
    return () => target?.removeAttribute(DROP_OVER_ATTRIBUTE);
  }, [over, targetRef]);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes the target element to thread-context drop events and marks old drops inactive
  useEffect(() => {
    const target = composerDropTarget(targetRef.current);
    if (!target) return;
    let active = true;
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<readonly ThreadContextDropRef[] | string>).detail;
      if (typeof detail === "string") onText(detail);
      else handleDrop(detail, () => active);
    };
    const leave = (event: DragEvent) => {
      if (!event.dataTransfer || !dataTransferHasComposerMention(event.dataTransfer.types)) return;
      if (event.relatedTarget && target.contains(event.relatedTarget as Node)) return;
      clearMention();
    };
    target.setAttribute(DROP_TARGET_ATTRIBUTE, "true");
    target.addEventListener(THREAD_CONTEXT_DROP_EVENT, listener);
    target.addEventListener("dragenter", onEnter, true);
    target.addEventListener("dragover", onOver, true);
    target.addEventListener("dragleave", leave, true);
    target.addEventListener("drop", onMention, true);
    return () => {
      active = false;
      target.removeAttribute(DROP_OVER_ATTRIBUTE);
      clearMention();
      target.removeAttribute(DROP_TARGET_ATTRIBUTE);
      target.removeEventListener("dragenter", onEnter, true);
      target.removeEventListener("dragover", onOver, true);
      target.removeEventListener("dragleave", leave, true);
      target.removeEventListener("drop", onMention, true);
      target.removeEventListener(THREAD_CONTEXT_DROP_EVENT, listener);
    };
  }, [
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- A new environment or target ends the previous listener, so isActive reports false to drops still in flight for it.
    environmentId,
    targetKey,
    targetRef,
  ]);
}

const DROP_TARGET_ATTRIBUTE = "data-thread-context-drop";
const DROP_OVER_ATTRIBUTE = "data-thread-context-over";

export interface ThreadContextDragGhost {
  readonly x: number;
  readonly y: number;
  readonly title: string;
  readonly count: number;
}

let ghost: ThreadContextDragGhost | null = null;
const listeners = new Set<() => void>();

function setGhost(next: ThreadContextDragGhost | null) {
  if (ghost === next) return;
  ghost = next;
  for (const listener of listeners) listener();
}

export function useThreadContextDragGhost(): ThreadContextDragGhost | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => ghost,
    () => null,
  );
}

let overTarget: HTMLElement | null = null;

export function findDropTarget(
  point: { x: number; y: number },
  doc: Document = document,
): HTMLElement | null {
  return (
    doc.elementFromPoint(point.x, point.y)?.closest<HTMLElement>(`[${DROP_TARGET_ATTRIBUTE}]`) ??
    null
  );
}

export function moveThreadContextDrag(
  point: { x: number; y: number },
  label: { title: string; count: number },
  doc: Document = document,
) {
  const target = findDropTarget(point, doc);
  if (target !== overTarget) {
    overTarget?.removeAttribute(DROP_OVER_ATTRIBUTE);
    target?.setAttribute(DROP_OVER_ATTRIBUTE, "true");
    overTarget = target;
  }
  const el = doc.querySelector<HTMLElement>("[data-thread-drag-ghost]");
  if (el && ghost?.title === label.title && ghost.count === label.count) {
    el.style.transform = `translate3d(${point.x + 12}px,${point.y + 12}px,0)`;
  } else setGhost({ x: point.x, y: point.y, ...label });
}

export function endThreadContextDrag() {
  overTarget?.removeAttribute(DROP_OVER_ATTRIBUTE);
  overTarget = null;
  setGhost(null);
}

export function dropThreadContext(
  point: { x: number; y: number },
  threads: ReadonlyArray<ThreadContextDropRef> | string,
  doc: Document = document,
): boolean {
  const target = findDropTarget(point, doc);
  if (!target || threads.length === 0) return false;
  target.dispatchEvent(new CustomEvent(THREAD_CONTEXT_DROP_EVENT, { detail: threads }));
  return true;
}

function composerDropTarget(form: HTMLElement | null) {
  return form?.closest<HTMLElement>("[data-chat-workspace-drop-target]") ?? form;
}

export function dropThreadContextOnChat(threads: readonly ThreadContextDropRef[], doc: Document) {
  const targets = Array.from(
    doc.querySelectorAll<HTMLElement>(`[${DROP_TARGET_ATTRIBUTE}]`),
  ).filter((t) => t.getClientRects().length > 0);
  if (targets.length !== 1 || !threads.length) return false;
  targets[0]!.dispatchEvent(new CustomEvent(THREAD_CONTEXT_DROP_EVENT, { detail: threads }));
  return true;
}
