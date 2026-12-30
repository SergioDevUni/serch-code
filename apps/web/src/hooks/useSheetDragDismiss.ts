import { useRef, type PointerEvent, type RefObject } from "react";
import { useOwnerWindow } from "../lib/ownerWindow";

interface Drag {
  id: number;
  start: number;
  last: number;
  time: number;
  velocity: number;
  frame: number | null;
}

export function useSheetDragDismiss(sheet: RefObject<HTMLElement | null>, dismiss: () => void) {
  const view = useOwnerWindow();
  const drag = useRef<Drag | null>(null);
  const settle = useRef<Animation | null>(null);

  function finish(event: PointerEvent<HTMLElement>, released: boolean) {
    const current = drag.current;
    if (!current || event.pointerId !== current.id) return;
    drag.current = null;
    if (current.frame !== null) view.cancelAnimationFrame(current.frame);
    const node = sheet.current;
    if (!node) return;
    const dy = event.clientY - current.start;
    const flick = event.timeStamp - current.time < 100 && current.velocity > 0.55;
    if (released && (dy > node.offsetHeight * 0.3 || (dy > 12 && flick))) {
      dismiss();
    } else {
      const from = node.style.transform;
      node.style.removeProperty("transform");
      if (from && !view.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        settle.current = node.animate([{ transform: from }, { transform: "translateY(0)" }], {
          duration: 240,
          easing: view.getComputedStyle(node).getPropertyValue("--ease-fluid").trim() || "ease-out",
        });
      }
    }
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!event.isPrimary || event.button !== 0 || drag.current) return;
      settle.current?.cancel();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = {
        id: event.pointerId,
        start: event.clientY,
        last: event.clientY,
        time: event.timeStamp,
        velocity: 0,
        frame: null,
      };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = drag.current;
      if (!current || event.pointerId !== current.id) return;
      current.velocity =
        (event.clientY - current.last) / Math.max(1, event.timeStamp - current.time);
      current.last = event.clientY;
      current.time = event.timeStamp;
      if (current.frame !== null) return;
      current.frame = view.requestAnimationFrame(() => {
        current.frame = null;
        if (!sheet.current || drag.current !== current) return;
        const dy = current.last - current.start;
        const offset = dy < 0 ? dy / (1 + Math.abs(dy) / 140) : dy;
        sheet.current.style.transform = `translateY(${offset}px)`;
      });
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => finish(event, true),
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => finish(event, false),
    onPointerCancel: (event: PointerEvent<HTMLElement>) => finish(event, false),
  };
}
