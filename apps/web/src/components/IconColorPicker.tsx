import type { ProjectIconOverride } from "@t3tools/contracts/project";
import { useGT, useMessages } from "gt-react";
import { ChevronDownIcon, PlusIcon } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { namedHex, useCustomPalette } from "../localCustomColors";
import { PROJECT_ICON_COLORS } from "../projectIconColors";
import { useShade, useServerColor } from "./useIconShadeDraft";
import { hexToHsv } from "../lib/color";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "./ui/popover";
import { ColorHueSlider, ColorSaturationValuePlane } from "./ui/color-picker";

const IconColorWheel = lazy(() => import("./IconColorWheel"));
interface Props {
  value: string;
  project: boolean;
  name: string;
  icon: ProjectIconOverride | null;
  onInvalid: (invalid: boolean) => void;
  onChange: (hex: string) => void;
}
function Palette({
  value,
  project,
  onChange,
  onInvalid,
  add,
}: {
  value: string;
  project: boolean;
  onChange: Props["onChange"];
  onInvalid: Props["onInvalid"];
  add: () => void;
}) {
  const gt = useGT(),
    m = useMessages();
  const { colors } = useCustomPalette();
  const shade = useShade(value, (next) => {
    onInvalid(false);
    onChange(next);
  });
  const server = useServerColor(shade.hex);
  return (
    <div className="grid w-[min(314px,calc(100vw-22px))] gap-3 p-3.5 md:w-[234px] md:p-3">
      <div className="grid grid-cols-6 gap-y-0.5 border-b pb-2 md:grid-cols-9">
        {[
          ...PROJECT_ICON_COLORS.map((item) => ({
            hex: namedHex[item.value],
            label: m(item.label),
          })),
          ...colors.map((hex) => ({ hex, label: hex })),
        ].map(({ hex, label }) => (
          <button
            key={hex}
            type="button"
            aria-label={label}

            aria-pressed={value === hex}
            onClick={() => shade.update(hexToHsv(hex))}
            className="group grid h-11 place-items-center rounded-md focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:h-[21px]"
          >
            <span
              className="size-[23px] rounded-full group-aria-pressed:outline-1 group-aria-pressed:-outline-offset-1 group-aria-pressed:outline-foreground md:size-3.5"
              style={{ backgroundColor: hex }}
            />
          </button>
        ))}
      </div>
      <ColorSaturationValuePlane
        label={gt`Icon color`}
        value={shade.color}
        onChange={shade.update}
        className={
          colors.length > 6
            ? "h-[74px] md:h-[86px]"
            : colors.length
              ? "h-28 md:h-[86px]"
              : "h-[142px] md:h-[110px]"
        }
      />
      <ColorHueSlider
        label={gt`Hue`}
        value={shade.color.h}
        onChange={(h) => shade.update({ ...shade.color, h })}
      />
      <div className="flex items-center gap-2">
        <div className="w-[92px] shrink-0">
          <Input
            aria-label={gt`Custom hex`}
            spellCheck={false}
            maxLength={7}
            value={shade.text}
            aria-invalid={shade.invalid}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            onChange={(e) => onInvalid(!shade.edit(e.currentTarget.value))}
          />
        </div>
        <div
          className="min-w-0 flex-1 text-xs text-muted-foreground"
          aria-label={gt`Server color · ${{ server }}`}
        >
          {project ? (
            <>
              {gt`Server color`} <strong>{server}</strong>
            </>
          ) : (
            gt`On this device`
          )}
        </div>
        {project ? (
          <Button
            type="button"
            aria-label={gt`Add color`}
            size="icon-sm"
            variant="secondary"
            onClick={add}
          >
            <PlusIcon />
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function IconColorPicker(props: Props) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const [wheel, setWheel] = useState(false);
  const server = useServerColor(props.value);
  const label = Object.values(namedHex).includes(props.value) ? server : gt`Custom`;
  function toggle(next: boolean) {
    setOpen(next);
    if (!next) props.onInvalid(false);
  }
  return (
    <>
      <Popover open={open} onOpenChange={toggle}>
        <PopoverTrigger
          render={
            <Button
              type="button"
              className="max-md:min-h-11"
              variant="secondary"
              aria-label={gt`Icon color`}
            />
          }
        >
          <span
            className="size-3.5 shrink-0 rounded-full"
            style={{ backgroundColor: props.value }}
          />
          <span className="max-w-20 truncate text-xs max-md:max-w-12">{label}</span>
          <ChevronDownIcon />
        </PopoverTrigger>
        <PopoverPopup padding="none" align="end" sideOffset={6} aria-label={gt`Icon color`}>
          <Palette
            value={props.value}
            project={props.project}
            onChange={props.onChange}
            onInvalid={props.onInvalid}
            add={() => {
              toggle(false);
              setWheel(true);
            }}
          />
        </PopoverPopup>
      </Popover>
      {wheel ? (
        <Suspense fallback={null}>
          <IconColorWheel
            name={props.name}
            icon={props.icon}
            value={props.value}
            onClose={() => setWheel(false)}
            onChange={props.onChange}
          />
        </Suspense>
      ) : null}
    </>
  );
}
