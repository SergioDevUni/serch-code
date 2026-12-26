import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isAtomCommandInterrupted, settlePromise } from "@t3tools/client-runtime/state/runtime";
import { msg, useMessages } from "gt-react";
import { stackedThreadToast, toastManager } from "../components/ui/toast";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { writeDeferredTextToClipboard } from "./useCopyToClipboard";

export function useCopyTranscriptPath() {
  const m = useMessages();
  const locate = useAtomCommand(threadEnvironment.transcriptPath, { reportFailure: false });
  return async ({ environmentId, threadId }: ScopedThreadRef) => {
    const lookup = locate({ environmentId, input: { threadId } });
    const copied = await settlePromise(() =>
      writeDeferredTextToClipboard(
        lookup.then((result) => (result._tag === "Success" ? result.value : null)),
      ),
    );
    const result = await lookup;
    if (result._tag === "Failure" && isAtomCommandInterrupted(result)) return;
    if (copied._tag === "Success" && copied.value) return;
    toastManager.add(
      stackedThreadToast({
        type: "error",
        title:
          result._tag === "Success" && !result.value
            ? m(msg("Transcript unavailable"))
            : m(msg("Failed to copy path")),
      }),
    );
  };
}
