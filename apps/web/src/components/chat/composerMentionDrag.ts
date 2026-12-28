import { PullRequestContextMetadata } from "@t3tools/contracts/composerContext";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

export const COMPOSER_MENTION_DRAG_TYPE = "application/x-t3code-composer-mention";

export const COMPOSER_PULL_REQUEST_DRAG_TYPE = "application/x-t3code-pull-request";

const PullRequestDragPayload = Schema.fromJsonString(PullRequestContextMetadata);
const decodePullRequestPayload = Schema.decodeUnknownOption(PullRequestDragPayload);

export const encodePullRequestDragPayload = Schema.encodeSync(PullRequestDragPayload);

export function composerMentionFromTreePath(treePath: string): string | null {
  const relativePath = treePath.replace(/\/+$/, "");
  if (relativePath.length === 0) {
    return null;
  }
  return serializeComposerFileLink(relativePath);
}

export function composerLinkMention(value: string): string | null {
  const url = value
    .split(/\r?\n/)
    .find((line) => line && !line.startsWith("#"))
    ?.trim();
  if (!url || !URL.canParse(url)) return null;
  const parsed = new URL(url);
  return (parsed.protocol === "https:" || parsed.protocol === "http:") &&
    !parsed.username &&
    !parsed.password
    ? parsed.href
    : null;
}

export function dataTransferHasComposerMention(types: ReadonlyArray<string>): boolean {
  return (
    types.includes(COMPOSER_MENTION_DRAG_TYPE) ||
    types.includes(COMPOSER_PULL_REQUEST_DRAG_TYPE) ||
    (types.includes("text/uri-list") && !types.includes("Files"))
  );
}

interface ComposerMentionDragTransfer {
  readonly types: ReadonlyArray<string>;
  getData(format: string): string;
  readonly effectAllowed?: string;
  dropEffect: string;
}

interface ComposerMentionDragEvent {
  readonly dataTransfer: ComposerMentionDragTransfer | null;
  readonly nativeEvent?: { stopPropagation(): void };
  preventDefault(): void;
  stopPropagation(): void;
}

/** Insertion focuses next frame; synchronous focus would overwrite the unreconciled mention. */
export interface ComposerMentionDropHost {
  insertMentionAtEnd(text: string): boolean;
  insertPullRequestAtEnd(pullRequest: PullRequestContextMetadata): boolean;
  setDragActive(active: boolean): void;
  onInsertRejected(): void;
}

export interface ComposerMentionDragHandlers {
  onDragEnter(event: ComposerMentionDragEvent): void;
  onDragOver(event: ComposerMentionDragEvent): void;
  onDrop(event: ComposerMentionDragEvent): void;
  insertText(text: string): void;
}

export function makeComposerMentionDragHandlers(
  host: ComposerMentionDropHost,
): ComposerMentionDragHandlers {
  // Stop native propagation so the editor cannot process claimed drags.
  const claim = (event: ComposerMentionDragEvent) => {
    if (!event.dataTransfer || !dataTransferHasComposerMention(event.dataTransfer.types)) {
      return null;
    }
    event.preventDefault();
    event.stopPropagation();
    event.nativeEvent?.stopPropagation();
    return event.dataTransfer;
  };
  const insertText = (text: string) => {
    if (text && !host.insertMentionAtEnd(text + " ")) host.onInsertRejected();
  };
  return {
    insertText,
    onDragEnter(event) {
      if (claim(event)) {
        host.setDragActive(true);
      }
    },
    onDragOver(event) {
      const transfer = claim(event);
      if (!transfer) return;
      // Tree drags allow only "move"; other drop effects cancel delivery.
      transfer.dropEffect = transfer.effectAllowed === "move" ? "move" : "copy";
      host.setDragActive(true);
    },
    onDrop(event) {
      const transfer = claim(event);
      if (!transfer) return;
      host.setDragActive(false);
      if (transfer.types.includes(COMPOSER_PULL_REQUEST_DRAG_TYPE)) {
        const pullRequest = decodePullRequestPayload(
          transfer.getData(COMPOSER_PULL_REQUEST_DRAG_TYPE),
        );
        if (Option.isSome(pullRequest) && !host.insertPullRequestAtEnd(pullRequest.value)) {
          host.onInsertRejected();
        }
        return;
      }
      const mention = transfer.types.includes(COMPOSER_MENTION_DRAG_TYPE)
        ? transfer.getData(COMPOSER_MENTION_DRAG_TYPE)
        : composerLinkMention(transfer.getData("text/uri-list"));
      if (mention) insertText(mention);
    },
  };
}
