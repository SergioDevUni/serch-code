import { useAtomValue } from "@effect/atom-react";
import {
  mostUsedThreadTargets,
  searchableThreadGroups,
  threadGroupSearch,
} from "@t3tools/client-runtime/state/thread-groups";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";
import * as Atom from "effect/reactivity/Atom";
import { useGT } from "gt-react";
import { CheckIcon, PlusIcon } from "lucide-react";
import { readNewThreadUsage } from "../lib/newThreadUsage";
import { groupColorKey } from "../localCustomColors";
import { environmentThreadShells } from "../state/threads";
import {
  type CommandPaletteActionItem,
  type CommandPaletteGroup,
  ITEM_ICON_CLASS,
} from "./CommandPalette.logic";
import { ThreadGroupIcon } from "./ProjectFavicon";
import { openThreadGroupDialog } from "./ThreadGroupDialog";

const emptyGroups = Atom.make<readonly ThreadGroup[]>([]);

export function useNewThreadPickerGroups({
  open,
  environmentId,
  projectName,
  query,
  sections,
  projects,
  selectedGroup,
  projectKeys,
  select,
}: {
  open: boolean;
  environmentId: EnvironmentId | undefined;
  projectName: string | undefined;
  query: string;
  sections: readonly CommandPaletteGroup[];
  projects: readonly CommandPaletteActionItem[];
  selectedGroup: ThreadGroup | undefined;
  projectKeys: (value: string) => readonly string[];
  select: (group: ThreadGroup, toggle: boolean) => Promise<void>;
}): readonly CommandPaletteGroup[] {
  const gt = useGT();
  const listed = useAtomValue(
    environmentId ? environmentThreadShells.listedThreadGroupsAtom : emptyGroups,
  );
  if (!open) return sections;
  const groups: CommandPaletteActionItem[] = environmentId
    ? searchableThreadGroups(listed)
        .filter(threadGroupSearch(query))
        .map(({ group }) => ({
          kind: "action",
          value: `group:${group.id}`,
          title: group.name,
          searchTerms: [group.name],
          icon: (
            <ThreadGroupIcon
              icon={group.icon}
              colorKey={groupColorKey(environmentId, group.id)}
              className="size-4 shrink-0 [&_svg]:text-inherit!"
            />
          ),
          titleTrailingContent:
            selectedGroup?.id === group.id ? <CheckIcon className={ITEM_ICON_CLASS} /> : null,
          run: () => select(group, true),
        }))
    : [];

  const result: CommandPaletteGroup[] = [];
  if (!query) {
    const most = mostUsedThreadTargets<CommandPaletteActionItem>(readNewThreadUsage(), [
      ...projects.map((item) => ({ item, keys: projectKeys(item.value) })),
      ...groups.map((item) => ({ item, keys: [item.value] })),
    ]);
    if (most.length)
      result.push({
        value: "most-used",
        label: gt`Most used`,
        items: most.map((item) => ({
          kind: "action",
          value: "most:" + item.value,
          title: item.title,
          icon: item.icon,
          searchTerms: [],
          run: item.run,
          titleTrailingContent: (
            <span className="ml-auto shrink-0 text-xs text-muted-foreground">
              {item.value.startsWith("group:") ? gt`Group` : gt`Project`}
            </span>
          ),
        })),
      });
  }
  result.push(...sections);
  if (environmentId)
    result.push({
      value: "thread-groups",
      label: gt`Groups`,
      labelDetail: projectName ? gt`New thread in ${{ project: projectName }}` : undefined,
      items: [
        {
          kind: "action",
          value: "create-group",
          title: query ? gt`Create group “${{ name: query }}”` : gt`Create group…`,
          icon: <PlusIcon className={ITEM_ICON_CLASS} />,
          searchTerms: [],
          run: async () =>
            openThreadGroupDialog({
              kind: "create",
              name: query,
              onSelect: (group) => {
                void select(group, false);
              },
            }),
        },
        ...groups,
      ],
    });
  return result;
}
