import { describe, expect, it } from "@effect/vitest";

import {
  COMPOSER_MENTION_DRAG_TYPE,
  COMPOSER_PULL_REQUEST_DRAG_TYPE,
  type ComposerMentionDropHost,
  makeComposerMentionDragHandlers,
} from "./composerMentionDrag.ts";

const makeDragEvent = (options?: {
  mention?: string;
  types?: ReadonlyArray<string>;
  format?: string;
  effectAllowed?: string;
}) => {
  const mention = options?.mention ?? "[index.md](docs/index.md)";
  const format = options?.format ?? COMPOSER_MENTION_DRAG_TYPE;
  const calls: Array<string> = [];
  const event = {
    dataTransfer: {
      effectAllowed: options?.effectAllowed ?? "copy",
      types: options?.types ?? [format, "text/plain"],
      getData: (requested: string) => (requested === format ? mention : ""),
      dropEffect: "none",
    },
    nativeEvent: {
      stopPropagation: () => void calls.push("nativeStopPropagation"),
    },
    preventDefault: () => void calls.push("preventDefault"),
    stopPropagation: () => void calls.push("stopPropagation"),
  };
  return { event, calls };
};

const makeHost = (insertResult = true) => {
  const log: Array<string> = [];
  const host: ComposerMentionDropHost = {
    insertMentionAtEnd: (text) => {
      log.push(`insert:${text}`);
      return insertResult;
    },
    insertPullRequestAtEnd: (pullRequest) => {
      log.push(`pr:${pullRequest.number}`);
      return insertResult;
    },
    setDragActive: (active) => void log.push(`active:${active}`),
    onInsertRejected: () => void log.push("rejected"),
  };
  return { host, log };
};

describe("makeComposerMentionDragHandlers", () => {
  it("claims the first safe URI once and leaves the original tree move effect intact", () => {
    const { host, log } = makeHost();
    const handlers = makeComposerMentionDragHandlers(host);
    const link = makeDragEvent({
      format: "text/uri-list",
      mention: "# comment\r\nhttps://example.org/docs\r\nhttps://example.org/extra",
    }).event;
    handlers.onDragOver(link);
    expect(link.dataTransfer.dropEffect).toBe("copy");
    handlers.onDrop(link);
    const tree = makeDragEvent({ effectAllowed: "move" }).event;
    handlers.onDragOver(tree);
    expect(tree.dataTransfer.dropEffect).toBe("move");
    handlers.onDrop(tree);
    expect(log.filter((entry) => entry.startsWith("insert:"))).toEqual([
      "insert:https://example.org/docs ",
      "insert:[index.md](docs/index.md) ",
    ]);
  });

  it("never falls through from invalid PR metadata or unsafe links to plain text", () => {
    const { host, log } = makeHost();
    const handlers = makeComposerMentionDragHandlers(host);
    for (const mention of [
      "javascript:void(0)",
      "file:///tmp/test",
      "https://user:pass@example.org",
      "invalid",
    ]) {
      handlers.onDrop(makeDragEvent({ format: "text/uri-list", mention }).event);
    }
    handlers.onDrop(
      makeDragEvent({
        format: "text/uri-list",
        mention: "https://example.org/",
        types: [COMPOSER_PULL_REQUEST_DRAG_TYPE, "text/uri-list"],
      }).event,
    );
    expect(log.filter((entry) => entry !== "active:false")).toEqual([]);
  });

  it("leaves drags without the mention payload alone", () => {
    const { host, log } = makeHost();
    const handlers = makeComposerMentionDragHandlers(host);
    const { event, calls } = makeDragEvent({ types: ["Files", "text/uri-list"] });
    handlers.onDragEnter(event);
    handlers.onDragOver(event);
    handlers.onDrop(event);
    expect(calls).toEqual([]);
    expect(log).toEqual([]);
  });
});
