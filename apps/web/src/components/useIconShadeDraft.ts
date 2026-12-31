import { useState } from "react";
import { useMessages } from "gt-react";
import { nearestServerProjectIconColor } from "../localCustomColors";
import { PROJECT_ICON_COLORS } from "../projectIconColors";
import { hexToHsv, hsvToHex, type HsvColor } from "../lib/color";
export function useShade(value: string, onChange?: (hex: string) => void) {
  const [color, setColor] = useState(() => hexToHsv(value));
  const [text, setText] = useState<string | null>(null);
  const hex = hsvToHex(color.h, color.s, color.v);
  const update = (next: HsvColor, input: string | null = null) => {
    setColor(next);
    setText(input);
    onChange?.(hsvToHex(next.h, next.s, next.v));
  };
  const edit = (input: string) => {
    const raw = input.replace(/^#/, "");
    if (!/^[a-f0-9]{6}$/i.test(raw)) {
      setText(input);
      return false;
    }
    update(hexToHsv("#" + raw), input);
    return true;
  };
  return {
    color,
    hex,
    text: text ?? hex.toUpperCase(),
    invalid: text !== null && !/^#?[a-f0-9]{6}$/i.test(text),
    update,
    edit,
  };
}
export function useServerColor(value: string) {
  const m = useMessages();
  const name = nearestServerProjectIconColor(value);
  const option = PROJECT_ICON_COLORS.find((entry) => entry.value === name);
  return option ? m(option.label) : name;
}
