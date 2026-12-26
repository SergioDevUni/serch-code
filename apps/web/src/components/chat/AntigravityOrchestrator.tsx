import { orchestratorRoleChoices } from "@t3tools/client-runtime/model-traits";
import { ANTIGRAVITY_ROLES } from "@t3tools/contracts/model";
import { useGT } from "gt-react";
import {
  ArrowRightIcon,
  ChevronDownIcon,
  ClipboardListIcon,
  TerminalIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
import { AntigravityIcon } from "../Icons";
import { Popover, PopoverClose, PopoverPopup, PopoverTrigger, PopoverTitle } from "../ui/popover";
import { ComposerControl, type ComposerControlSize } from "./ComposerControl";
import { useComposerMenuProps } from "./composerEventScope";
import { useTraitsSelection, type TraitsSelectionInput } from "./TraitsPicker";

export function AntigravityOrchestrator({
  traits,
  size,
  disabled,
}: {
  traits: TraitsSelectionInput;
  size: ComposerControlSize;
  disabled: boolean;
}) {
  const gt = useGT();
  const menuProps = useComposerMenuProps();
  const { selectDescriptors, selectValue, changeSelect, updateModelOptions } =
    useTraitsSelection(traits);
  const roles = ANTIGRAVITY_ROLES.flatMap((id) => {
    const descriptor = selectDescriptors.find((item) => item.id === id);
    if (!descriptor) return [];
    const role = orchestratorRoleChoices(descriptor, selectValue(descriptor));
    if (!role) return [];
    return [
      {
        ...role,
        descriptor,
        label: id === "planner" ? gt`Planner` : gt`Executor`,
        Icon: id === "planner" ? ClipboardListIcon : TerminalIcon,
      },
    ];
  });
  const [planner, executor] = roles;
  if (!planner || !executor) return null;
  const single = planner.value === executor.value;
  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled}
        aria-label={`${planner.label} ${planner.shortName} ${planner.effort}, ${executor.label} ${executor.shortName} ${executor.effort}`}
        render={
          <ComposerControl
            size={size}
            className="min-w-8 shrink gap-1.5 data-popup-open:bg-accent max-sm:text-xs"
          />
        }
      >
        <span className="truncate">
          {planner.shortName} <span className="text-foreground">{planner.effort}</span>
        </span>
        {single ? (
          <span className="truncate">{gt`Single agent`}</span>
        ) : (
          <>
            <ArrowRightIcon className="size-3.5" />
            <span className="truncate">
              {executor.shortName} <span className="text-foreground">{executor.effort}</span>
            </span>
          </>
        )}
        <ChevronDownIcon className="size-3.5" />
      </PopoverTrigger>
      <PopoverPopup
        {...menuProps}
        side="top"
        align="center"
        sideOffset={10}
        className="w-[min(26.625rem,calc(100vw-1.5rem))]"
        padding="compact"
      >
        <div className="flex items-center gap-2 border-b border-border/70 pb-2">
          <AntigravityIcon className="size-5" />
          <PopoverTitle>{gt`Orchestrator`}</PopoverTitle>
          <PopoverClose className="ms-auto" aria-label={gt`Close`}>
            <XIcon className="size-4" />
          </PopoverClose>
        </div>
        {roles.map(({ descriptor, label, Icon, models, selected, levels, value }) => (
          <div
            key={descriptor.id}
            className="grid gap-2.5 border-b border-border/70 py-3.5 text-sm"
          >
            <label className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                <Icon className="size-4.5 text-muted-foreground" />
                {label}
              </span>
              <span className="relative w-[56%] min-w-40">
                <select
                  aria-label={label}
                  className="h-9 w-full appearance-none rounded-lg border border-border bg-muted ps-3 pe-7 text-foreground pointer-coarse:h-11"
                  value={selected}
                  onChange={(event) => {
                    const choices = models.get(event.target.value);
                    const choice =
                      choices?.find((item) => item.id.endsWith("-high")) ?? choices?.at(-1);
                    if (choice) changeSelect(descriptor, choice.id);
                  }}
                >
                  {Array.from(models.keys(), (name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon className="pointer-events-none absolute end-2 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              </span>
            </label>
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-sm text-muted-foreground">
              {gt`Effort`}
              <div
                role="group"
                aria-label={label}
                className="flex min-w-[75%] gap-0.5 rounded-lg bg-muted p-0.75"
              >
                {levels.map((level) => (
                  <button
                    key={level.id}
                    type="button"
                    aria-pressed={value === level.id}
                    className="h-7 flex-1 rounded-md px-1 hover:bg-accent aria-pressed:bg-primary/20 aria-pressed:text-foreground aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary/40 pointer-coarse:h-11"
                    onClick={() => changeSelect(descriptor, level.id)}
                  >
                    {level.effort}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ))}
        {single ? (
          <p
            role="status"
            className="pt-2 text-sm"
          >{gt`Both roles match. Antigravity will run a single agent.`}</p>
        ) : null}
        <button
          type="button"
          className="ms-auto mt-2 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() =>
            updateModelOptions(
              roles.map((role) => ({
                id: role.descriptor.id,
                value: role.defaultValue ?? role.value,
              })),
            )
          }
        >
          <RotateCcwIcon className="size-3.5" />
          {gt`Reset to defaults`}
        </button>
      </PopoverPopup>
    </Popover>
  );
}
