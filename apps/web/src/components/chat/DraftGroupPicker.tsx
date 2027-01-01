import { useAtomValue } from "@effect/atom-react";
import {
  searchableThreadGroups,
  threadGroupSearch,
} from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import { useGT } from "gt-react";
import { CheckIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import type { DraftId } from "~/composerDraftStore";
import { selectDraftThreadGroup } from "~/lib/draftThreadGroup";
import { readNewThreadUsage } from "~/lib/newThreadUsage";
import { cn } from "~/lib/utils";
import { groupColorKey } from "~/localCustomColors";
import { groupIconColor, projectIconColorClassName } from "~/projectIconColors";
import { environmentThreadShells } from "~/state/threads";
import { ThreadGroupIcon } from "../ProjectFavicon";
import { openThreadGroupDialog } from "../ThreadGroupDialog";
import { Button } from "../ui/button";
import {
  Combobox,
  ComboboxItem,
  ComboboxList,
  ComboboxPopup,
  ComboboxSearchInput,
  ComboboxTrigger,
} from "../ui/combobox";

export function DraftGroupPicker({
  draftId,
  environmentId,
  group,
}: {
  draftId: DraftId;
  environmentId: EnvironmentId;
  group: ThreadGroup | undefined;
}) {
  const gt = useGT();
  const listed = useAtomValue(environmentThreadShells.listedThreadGroupsAtom);
  const [usage] = useState(() => readNewThreadUsage());
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = listed.find((item) => item.id === group?.id) ?? group;
  const last = (item: ThreadGroup) => usage["group:" + item.id]?.last ?? "";
  const recent = listed.toSorted((a, b) => last(b).localeCompare(last(a)));
  const chips = recent.slice(0, 3);
  if (selected && !chips.some((item) => item.id === selected.id)) chips.splice(2, 1, selected);
  const matches = searchableThreadGroups(recent)
    .filter(threadGroupSearch(query.trim()))
    .map((item) => item.group);
  const select = (item: ThreadGroup) =>
    selectDraftThreadGroup(draftId, item.id === selected?.id ? null : item);
  const create = () => {
    setOpen(false);
    openThreadGroupDialog({
      kind: "create",
      name: query.trim(),
      onSelect: (item) => selectDraftThreadGroup(draftId, item),
    });
    setQuery("");
  };
  const icon = (item: ThreadGroup) => (
    <ThreadGroupIcon
      icon={item.icon}
      colorKey={groupColorKey(environmentId, item.id)}
      className="size-4 shrink-0 [&_svg]:text-inherit!"
    />
  );
  return (
    <div
      data-draft-group-picker
      className="pointer-events-auto mt-3 flex max-w-full items-center justify-center gap-1.5 px-2"
    >
      {chips.map((item, index) => {
        const active = selected?.id === item.id;
        const color = groupIconColor(item.icon);
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => select(item)}
            className={cn(
              "inline-flex h-8 min-w-0 max-w-44 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring",
              active
                ? "border-current/60 bg-current/10"
                : "border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
              active && color && projectIconColorClassName(color),
              !active && index === 2 && "max-sm:hidden",
            )}
          >
            {icon(item)}
            <span className="truncate">{item.name}</span>
            {active ? <CheckIcon aria-hidden className="size-3.5 shrink-0" /> : null}
          </button>
        );
      })}
      <Combobox<ThreadGroup>
        items={recent}
        filteredItems={matches}
        itemToStringLabel={(item) => item.name}
        autoHighlight
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
        value={null}
        onValueChange={(item) => {
          if (item) select(item);
        }}
      >
        <ComboboxTrigger
          aria-label={gt`Search or create a group`}
          render={<Button variant="outline" size="icon-sm-pill" />}
        >
          <PlusIcon />
        </ComboboxTrigger>
        <ComboboxPopup align="end" className="w-72 overflow-hidden">
          <ComboboxSearchInput
            aria-label={gt`Search groups`}
            placeholder={gt`Search groups…`}
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing && !matches.length) {
                event.preventDefault();
                event.stopPropagation();
                create();
              }
            }}
          />
          <div className="flex border-b border-border p-1">
            <Button variant="ghost" size="sm" onClick={create}>
              <PlusIcon />
              <span className="truncate">
                {query.trim() ? gt`Create group “${{ name: query.trim() }}”` : gt`Create group…`}
              </span>
            </Button>
          </div>
          <ComboboxList scrollAreaClassName="max-h-56">
            {(item: ThreadGroup) => (
              <ComboboxItem key={item.id} value={item} hideIndicator>
                {icon(item)}
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {item.id === selected?.id ? <CheckIcon className="size-4" /> : null}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxPopup>
      </Combobox>
    </div>
  );
}
