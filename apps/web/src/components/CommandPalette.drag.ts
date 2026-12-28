import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { flushSync } from "react-dom";
import { dispatchCommandPalette } from "../commandPaletteStore";
import { startThreadContextDrag } from "./chat/threadContextDrag";

export function startPaletteThreadDrag(
  event: PointerEvent,
  thread: ScopedThreadRef,
  title: string,
) {
  return startThreadContextDrag(event, { ...thread, title }, () => {
    flushSync(() => dispatchCommandPalette({ _tag: "SetOpen", open: false }));
  });
}
