import type { ProjectIconOverride } from "@t3tools/contracts/project";
import { useGT } from "gt-react";
import { useId, type PointerEvent } from "react";
import { hexToHsv } from "../lib/color";
import { useCustomPalette } from "../localCustomColors";
import { useShade, useServerColor } from "./useIconShadeDraft";
import { ProjectIconGlyph } from "./ProjectFavicon";
import { Button } from "./ui/button";
import { Dialog, DialogPopup, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";

export default function IconColorWheel(props: {
  value: string;
  name: string;
  icon: ProjectIconOverride | null;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const gt = useGT(),
    id = useId();
  const { remember } = useCustomPalette();
  const shade = useShade(props.value);
  const { h, s, v } = shade.color;
  const angle = (h * Math.PI) / 180;
  const server = useServerColor(shade.hex);
  function move(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * 2) / rect.width - 1;
    const y = ((e.clientY - rect.top) * 2) / rect.height - 1;
    const radius = Math.min(1, Math.hypot(x, y));
    shade.update({
      h: radius ? ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360 : h,
      s: radius,
      v,
    });
  }
  const accept = () => {
    if (shade.invalid) return;
    remember(shade.hex);
    props.onChange(shade.hex);
    props.onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) props.onClose();
      }}
    >
      <DialogPopup bottomStickOnMobile={false} className="max-w-[350px]">
        <div className="grid min-h-0 gap-3 overflow-y-auto scrollbar-gutter-both p-4 sm:p-5">
          <DialogTitle>{gt`Add color`}</DialogTitle>
          <div className="flex items-center gap-2">
            {props.icon ? (
              <ProjectIconGlyph icon={props.icon} shade={shade.hex} className="size-7" />
            ) : null}
            <div className="min-w-0 flex-1">
              <div dir="auto" className="truncate text-sm font-medium">
                {props.name}
              </div>
              <div className="text-xs text-muted-foreground">{gt`Server color · ${{ server }}`}</div>
            </div>
            <button
              type="button"
              className="h-8 w-14 rounded-md focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              aria-label={gt`Restore original color`}
              onClick={() => shade.update(hexToHsv(props.value))}
              style={{ background: `linear-gradient(90deg, ${props.value} 50%, ${shade.hex} 50%)` }}
            />
          </div>
          <div
            role="slider"
            aria-label={gt`Hue and saturation`}
            aria-describedby={id}
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(h)}
            aria-valuetext={`${Math.round(h)}° · ${Math.round(s * 100)}%`}
            tabIndex={0}
            className="relative mx-auto aspect-square w-full max-w-[212px] cursor-crosshair touch-none rounded-full focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            style={{
              background:
                "radial-gradient(circle closest-side,white,transparent), conic-gradient(red,yellow,lime,cyan,blue,magenta,red)",
            }}
            onPointerDown={(e) => {
              if (e.isPrimary && e.button === 0) {
                e.currentTarget.setPointerCapture(e.pointerId);
                move(e);
              }
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e);
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 10 : 1;
              if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"].includes(e.key)) return;
              e.preventDefault();
              const hue = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
              const saturation = e.key === "ArrowUp" ? step : e.key === "ArrowDown" ? -step : 0;
              shade.update({
                h: (h + hue + 360) % 360,
                s: Math.min(1, Math.max(0, s + saturation / 100)),
                v,
              });
            }}
          >
            <span
              className="pointer-events-none absolute inset-0 rounded-full bg-black"
              style={{ opacity: 1 - v }}
            />
            <span
              className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-sm"
              style={{
                left: `${50 + 50 * s * Math.sin(angle)}%`,
                top: `${50 - 50 * s * Math.cos(angle)}%`,
                backgroundColor: shade.hex,
              }}
            />
          </div>
          <p
            className="text-center text-xs text-muted-foreground"
            id={id}
          >{gt`Drag to choose a shade or use the arrow keys.`}</p>
          <label className="grid gap-1 text-sm">
            <span className="flex justify-between">
              {gt`Brightness`}
              <span>{Math.round(v * 100)}%</span>
            </span>
            <input
              type="range"
              aria-label={gt`Brightness`}
              min={0}
              max={100}
              step={0.1}
              value={100 * v}
              onChange={(e) => shade.update({ h, s, v: e.currentTarget.valueAsNumber / 100 })}
              style={{ accentColor: shade.hex }}
            />
          </label>
          <div className="flex items-center gap-2 text-xs">
            <label className="flex items-center gap-2">
              {gt`Hex`}
              <Input
                className="w-24"
                aria-label={gt`Custom hex`}
                maxLength={7}
                spellCheck={false}
                value={shade.text}
                aria-invalid={shade.invalid}
                onChange={(e) => shade.edit(e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    accept();
                  }
                }}
              />
            </label>
            <span className="ms-auto text-end text-muted-foreground">{gt`Saved on this device`}</span>
          </div>
          {shade.invalid ? (
            <p
              role="alert"
              className="text-xs text-destructive-foreground"
            >{gt`Enter six hex digits.`}</p>
          ) : null}
          <div className="flex justify-end gap-2 border-t pt-3">
            <Button type="button" variant="outline" onClick={props.onClose}>{gt`Cancel`}</Button>
            <Button type="button" disabled={shade.invalid} onClick={accept}>{gt`Use color`}</Button>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
