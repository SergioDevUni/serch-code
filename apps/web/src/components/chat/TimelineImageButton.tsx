import { useGT } from "gt-react";
import { use, useRef, useState, type ReactNode } from "react";
import { pixelPoint, type PixelRect } from "@t3tools/shared/imageRegionComment";
import { TimelineRowCtx } from "./timelineRowContext";
import { useAssetUrlRefresh } from "../../assets/assetUrls";
import { Button } from "../ui/button";

export function TimelineImageButton({
  name,
  attachmentId,
  onExpand,
  children,
}: {
  name: string;
  attachmentId: string;
  onExpand: (selection?: PixelRect) => void;
  children: ReactNode;
}) {
  const gt = useGT();
  const { activeThreadEnvironmentId } = use(TimelineRowCtx);
  const refresh = useAssetUrlRefresh(activeThreadEnvironmentId, {
    _tag: "attachment",
    attachmentId,
  });
  const [attempt, retry] = useState(0);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const drag = useRef<{ x: number; y: number; id: number; bounds: DOMRect } | null>(null);
  const box = useRef<HTMLSpanElement>(null);
  const ignoreClick = useRef(false);
  if (status === "failed")
    return (
      <div className="flex min-h-24 flex-col items-center justify-center gap-1 text-xs">
        <span>{gt`This image could not be loaded.`}</span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setStatus("loading");
            void refresh().finally(() => retry((n) => n + 1));
          }}
        >{gt`Retry`}</Button>
      </div>
    );
  return (
    <button
      key={attempt}
      type="button"
      className="relative block h-full w-full cursor-zoom-in overflow-hidden"
      aria-label={gt`Preview ${{ label: name }}`}
      aria-busy={status === "loading"}
      onLoadCapture={() => setStatus("ready")}
      onErrorCapture={() => setStatus("failed")}
      onClick={() => {
        if (!ignoreClick.current) onExpand();
        ignoreClick.current = false;
      }}
      onDragStart={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        ignoreClick.current = false;
        if (e.pointerType !== "mouse" || e.button !== 0 || status !== "ready") return;
        drag.current = {
          x: e.clientX,
          y: e.clientY,
          id: e.pointerId,
          bounds: e.currentTarget.getBoundingClientRect(),
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (!box.current || start?.id !== e.pointerId) return;
        const parent = start.bounds;
        Object.assign(box.current.style, {
          display: "block",
          left: `${Math.min(start.x, e.clientX) - parent.left}px`,
          top: `${Math.min(start.y, e.clientY) - parent.top}px`,
          width: `${Math.abs(start.x - e.clientX)}px`,
          height: `${Math.abs(start.y - e.clientY)}px`,
        });
      }}
      onLostPointerCapture={() => {
        drag.current = null;
        if (box.current) box.current.style.display = "none";
      }}
      onPointerUp={(e) => {
        const start = drag.current;
        const img = e.currentTarget.querySelector("img");
        if (
          !img ||
          start?.id !== e.pointerId ||
          Math.abs(start.x - e.clientX) < 4 ||
          Math.abs(start.y - e.clientY) < 4
        )
          return;
        const b = img.getBoundingClientRect();
        const size = { width: img.naturalWidth, height: img.naturalHeight };
        const fit = getComputedStyle(img).objectFit === "cover" ? Math.max : Math.min;
        const scale = fit(b.width / size.width, b.height / size.height);
        const width = size.width * scale,
          height = size.height * scale;
        const bounds = {
          width,
          height,
          left: b.left + (b.width - width) / 2,
          top: b.top + (b.height - height) / 2,
        };
        const a = pixelPoint(start.x, start.y, bounds, size),
          z = pixelPoint(e.clientX, e.clientY, bounds, size);
        if (a.x === z.x || a.y === z.y) return;
        ignoreClick.current = true;
        onExpand({
          x: Math.min(a.x, z.x),
          y: Math.min(a.y, z.y),
          width: Math.abs(z.x - a.x),
          height: Math.abs(z.y - a.y),
        });
      }}
    >
      {children}
      {status === "loading" && (
        <span className="absolute inset-0 grid place-items-center bg-muted text-xs text-muted-foreground">{gt`Loading…`}</span>
      )}
      <span
        ref={box}
        className="pointer-events-none absolute hidden rounded border border-dashed border-warning-foreground"
      />
    </button>
  );
}
