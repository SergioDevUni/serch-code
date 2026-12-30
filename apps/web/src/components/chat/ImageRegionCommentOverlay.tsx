import { useAtomValue } from "@effect/atom-react";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  formatImageRegion,
  imageRegionLabel,
  pixelPoint,
  resolveRegionImage,
  type ImageRegion,
  type ImageRegionSource,
  type PixelRect,
} from "@t3tools/shared/imageRegionComment";
import { useGT } from "gt-react";
import { CrosshairIcon } from "lucide-react";
import { use, useRef, useState, type PointerEvent } from "react";
import { useAssetUrlState } from "../../assets/assetUrls";
import { environmentThreadDetails } from "../../state/threads";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { useMediaActions, type MediaActionSource } from "../media/MediaActions";
import { TimelineRowCtx } from "./timelineRowContext";
import { ZoomableImageNaturalSize } from "./ZoomableImage";

export type AttachImageComment = (
  readFile: () => Promise<File>,
  comment: { text: string; done: () => void },
) => Promise<void>;

export function ImageRegionPill({
  region,
  threadRef,
}: {
  region: ImageRegion;
  threadRef: ScopedThreadRef;
}) {
  const ctx = use(TimelineRowCtx);
  const rows = useAtomValue(environmentThreadDetails.quietVisibleTurnItemsAtom(threadRef));
  const source = resolveRegionImage(
    region,
    threadRef.threadId,
    rows.flatMap(({ item }) =>
      (item.type === "user_message" || item.type === "assistant_message") &&
      item.messageId === region.messageId
        ? [{ id: item.messageId, attachments: item.attachments }]
        : [],
    ),
  );
  const url = useAssetUrlState(
    threadRef.environmentId,
    source ? { _tag: "attachment", attachmentId: source.id } : null,
  );
  const label = imageRegionLabel(region);
  if (!source || source.type !== "image" || url._tag !== "Success") return <bdi>{label}</bdi>;
  return (
    <button
      type="button"
      className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-foreground/10 px-2 text-xs tabular-nums hover:bg-foreground/15 focus-visible:outline-ring"
      onClick={() =>
        ctx.onImageExpand({
          index: 0,
          images: [
            {
              name: source.name,
              mimeType: source.mimeType,
              src: url.url,
              regionSource: region,
              highlight: region,
            },
          ],
        })
      }
    >
      <CrosshairIcon className="size-3" />
      <bdi>{label}</bdi>
    </button>
  );
}

function geometry(r: PixelRect, width: number, height: number) {
  return {
    left: `${(r.x / width) * 100}%`,
    top: `${(r.y / height) * 100}%`,
    width: `${(r.width / width) * 100}%`,
    height: `${(r.height / height) * 100}%`,
  };
}

export function RegionPulse({ region, onDone }: { region: ImageRegion; onDone: () => void }) {
  const { width, height } = use(ZoomableImageNaturalSize);
  const matches = width === region.imageWidth && height === region.imageHeight;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute rounded border-2 border-warning-foreground bg-warning-foreground/20"
      style={matches ? geometry(region, width, height) : { display: "none" }}
      ref={(el) => {
        if (!el) return;
        const animation = el.animate(
          [{ opacity: 1 }, { opacity: 0.95, offset: 0.6 }, { opacity: 0 }],
          {
            duration: 350,
            easing: getComputedStyle(el).getPropertyValue("--ease-micro").trim() || "ease-out",
          },
        );
        animation.onfinish = onDone;
        return () => animation.cancel();
      }}
    />
  );
}

export function ImageRegionCommentOverlay({
  source,
  media,
  onAttach,
  onCancel,
  onDone,
  initial,
}: {
  source: ImageRegionSource;
  media: MediaActionSource;
  onAttach: AttachImageComment;
  onCancel: () => void;
  onDone: () => void;
  initial?: PixelRect | undefined;
}) {
  const gt = useGT();
  const size = use(ZoomableImageNaturalSize);
  const { width, height } = size;
  const { readAttachmentFile, canReadMedia } = useMediaActions(media);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; bounds: DOMRect } | null>(null);
  const [rect, setRect] = useState<PixelRect>(
    initial ?? {
      x: Math.floor(width / 4),
      y: Math.floor(height / 4),
      width: Math.ceil(width / 2),
      height: Math.ceil(height / 2),
    },
  );
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const point = (e: PointerEvent<HTMLElement>) =>
    pixelPoint(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect(), size);
  const move = (e: PointerEvent<HTMLElement>) => {
    const anchor = drag.current;
    if (!anchor || anchor.id !== e.pointerId) return null;
    const end = pixelPoint(e.clientX, e.clientY, anchor.bounds, size);
    const next = {
      x: Math.min(width - 1, anchor.x, end.x),
      y: Math.min(height - 1, anchor.y, end.y),
      width: Math.max(1, Math.abs(anchor.x - end.x)),
      height: Math.max(1, Math.abs(anchor.y - end.y)),
    };
    if (box.current) Object.assign(box.current.style, geometry(next, width, height));
    return next;
  };
  const label = gt`Comment on image`;
  return (
    <>
      <div
        role="group"
        tabIndex={0}
        aria-label={label}
        aria-description={gt`Use arrows to move, Shift and arrows to resize, Enter to comment and Escape to cancel.`}
        className="absolute inset-0 touch-none cursor-crosshair select-none focus-visible:outline-ring"
        ref={(el) => {
          if (el && !el.parentElement?.contains(el.ownerDocument.activeElement))
            el.focus({ preventScroll: true });
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            input.current?.focus();
            return;
          }
          const dx = Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft");
          const dy = Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp");
          if (!dx && !dy) return;
          e.preventDefault();
          setRect(
            e.shiftKey
              ? {
                  ...rect,
                  width: Math.max(1, Math.min(width - rect.x, rect.width + dx)),
                  height: Math.max(1, Math.min(height - rect.y, rect.height + dy)),
                }
              : {
                  ...rect,
                  x: Math.max(0, Math.min(width - rect.width, rect.x + dx)),
                  y: Math.max(0, Math.min(height - rect.height, rect.y + dy)),
                },
          );
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || busy) return;
          e.currentTarget.focus({ preventScroll: true });
          const corner = (e.target as HTMLElement).dataset.corner;
          const anchor = corner
            ? {
                x: corner === "start" ? rect.x + rect.width : rect.x,
                y: corner === "start" ? rect.y + rect.height : rect.y,
              }
            : point(e);
          drag.current = {
            id: e.pointerId,
            ...anchor,
            bounds: e.currentTarget.getBoundingClientRect(),
          };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={(e) => {
          const next = move(e);
          if (!next) return;
          drag.current = null;
          setRect(next);
          if (e.pointerType === "mouse") input.current?.focus();
        }}
        onLostPointerCapture={(e) => {
          if (drag.current?.id === e.pointerId) {
            drag.current = null;
            if (box.current) Object.assign(box.current.style, geometry(rect, width, height));
          }
        }}
      >
        <div
          ref={box}
          style={geometry(rect, width, height)}
          className="absolute rounded border border-dashed border-warning-foreground"
        >
          {["start", "end"].map((corner) => (
            <span
              data-corner={corner}
              key={corner}
              className="absolute hidden size-7 cursor-nwse-resize items-center justify-center data-[corner=start]:-top-3.5 data-[corner=start]:-left-3.5 data-[corner=end]:-right-3.5 data-[corner=end]:-bottom-3.5 pointer-coarse:flex"
            >
              <span className="pointer-events-none size-2 rounded-full bg-warning-foreground" />
            </span>
          ))}
        </div>
      </div>
      <form
        className="absolute top-full left-1/2 mt-2 grid w-[min(340px,var(--media-width))] -translate-x-1/2 gap-1.5 rounded-lg bg-background p-2 text-foreground"
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || !canReadMedia || !comment.trim()) return;
          setBusy(true);
          const marker = formatImageRegion({
            ...source,
            ...rect,
            imageWidth: width,
            imageHeight: height,
          });
          void onAttach(readAttachmentFile, {
            text: `${marker} (${width} × ${height})\n${comment.trim()}`,
            done: onDone,
          }).finally(() => setBusy(false));
        }}
      >
        <span
          className="flex items-center gap-1 text-xs tabular-nums text-muted-foreground"
          aria-live="polite"
        >
          <CrosshairIcon className="size-3" />
          <bdi>{imageRegionLabel(rect)}</bdi>
        </span>
        <Textarea
          ref={input}
          aria-label={label}
          rows={2}
          value={comment}
          onChange={(e) => setComment(e.currentTarget.value)}
        />
        <div className="flex justify-end gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={onCancel}
          >{gt`Cancel`}</Button>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            disabled={busy || !canReadMedia || !comment.trim()}
          >{gt`Comment`}</Button>
        </div>
      </form>
    </>
  );
}
