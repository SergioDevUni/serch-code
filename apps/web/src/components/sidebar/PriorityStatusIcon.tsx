import type { ThreadListStatus } from "@t3tools/client-runtime/state/thread-status";
import {
  AlarmClockIcon,
  CircleCheckIcon,
  CircleHelpIcon,
  CircleIcon,
  CircleXIcon,
  GaugeIcon,
  HandIcon,
  HourglassIcon,
  LoaderIcon,
  ShieldIcon,
  UnplugIcon,
  UserPlusIcon,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { cn } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import "./workingWaveform.css";

function WorkingWaveform() {
  return (
    <span
      ref={observeVisibleAnimation}
      className="flex size-full items-center justify-center gap-px"
    >
      {[0.45, 1, 0.72, 0.55].map((height, index) => (
        <span
          key={height}
          className="h-full w-0.75 rounded-full bg-current"
          style={{ transform: `scaleY(${height})`, animationDelay: `${index * 150 - 1000}ms` }}
        />
      ))}
    </span>
  );
}

const icons = {
  approval: ShieldIcon,
  input: CircleHelpIcon,
  action: HandIcon,
  request: UserPlusIcon,
  working: WorkingWaveform,
  preparing: LoaderIcon,
  waiting: HourglassIcon,
  done: CircleCheckIcon,
  failed: CircleXIcon,
  limited: GaugeIcon,
  woke: AlarmClockIcon,
  connection: UnplugIcon,
  idle: CircleIcon,
};

const lift = { transform: ["none", "translateY(-2px)", "none"] };
const cues = {
  approval: lift,
  input: { transform: ["none", "rotate(-16deg)", "none"] },
  action: lift,
  request: { transform: ["translateX(3px)", "none"] },
  working: null,
  preparing: { transform: ["rotate(-90deg)", "none"] },
  waiting: { transform: ["rotate(-180deg)", "none"] },
  done: { transform: ["scale(.7)", "scale(1.13)", "none"] },
  failed: { transform: ["none", "translateX(-2px)", "translateX(2px)", "none"] },
  limited: { transform: ["rotate(-22deg)", "none"] },
  woke: { transform: ["none", "rotate(16deg)", "rotate(-14deg)", "none"] },
  connection: { transform: ["translateX(-2px)", "none"] },
  idle: null,
} satisfies Record<keyof typeof icons, PropertyIndexedKeyframes | null>;

export function PriorityStatusIcon(props: {
  status: ThreadListStatus | undefined;
  icon: keyof typeof icons | null;
  className?: string | undefined;
  label?: string;
}) {
  const { status } = props;
  const name = status === "preparing" || status === "limited" ? status : props.icon;
  const mark = useRef<HTMLSpanElement>(null);
  const previous = useRef(name);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Play a DOM animation on a status change and cancel it when the row changes or unmounts.
  useEffect(() => {
    if (previous.current === name) return;
    previous.current = name;
    if (!name) return;
    const node = mark.current;
    const cue = cues[name];
    if (
      !node ||
      !cue ||
      node.ownerDocument.hidden ||
      node.ownerDocument.defaultView?.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const animation = node.animate(cue, {
      duration: 320,
      easing: "ease-out",
    });
    return () => animation.cancel();
  }, [name]);

  if (!name) return null;
  const Icon = icons[name];
  return (
    <span
      role={props.label ? "img" : undefined}
      aria-label={props.label}
      aria-hidden={props.label ? undefined : true}
      ref={mark}
      data-priority-icon={name}
      className={cn("inline-flex size-4 shrink-0", props.className)}
    >
      <Icon className="size-full" />
    </span>
  );
}
