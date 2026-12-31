import { deriveProjectIdentity } from "../projectIdentity";
import { textDirection } from "~/textDirection";
import type { ProjectIconColor, ProjectIconOverride } from "@t3tools/contracts/project";
import { T, useGT, useMessages } from "gt-react";
import { createElement, useState, useRef, type ComponentType } from "react";
import {
  filterProjectIconNames,
  firstEmoji,
  isValidProjectMonogram,
  PROJECT_EMOJI_CATEGORIES,
  PROJECT_EMOJIS,
  PROJECT_ICON_CATEGORIES,
} from "../projectIconOptions";
import { cn } from "~/lib/utils";
import { lucideIconByName } from "../lib/lucideIconByName";
import { ProjectIconGlyph } from "./ProjectFavicon";
import { Button } from "./ui/button";
import { DialogPopup, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { Toggle, ToggleGroup } from "./ui/toggle-group";
import { useSheetDragDismiss } from "../hooks/useSheetDragDismiss";
import { readIconShade, namedHex, nearestServerProjectIconColor } from "../localCustomColors";
import { IconColorPicker } from "./IconColorPicker";
import {
  LayoutGridIcon,
  BriefcaseIcon,
  CodeXmlIcon,
  FilesIcon,
  CircleCheckIcon,
  ShapesIcon,
  GlobeIcon,
  LayersIcon,
  FolderIcon,
} from "lucide-react";

const DEFAULT_ICON = "folder-code";
const OPTION_CLASS_NAME =
  "flex size-9 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring forced-colors:aria-pressed:outline-2 forced-colors:aria-pressed:outline-solid forced-colors:aria-pressed:-outline-offset-2 forced-colors:focus-visible:outline-2 forced-colors:focus-visible:outline-dashed forced-colors:focus-visible:-outline-offset-2 forced-colors:aria-pressed:focus-visible:outline-4 forced-colors:aria-pressed:focus-visible:outline-double forced-colors:aria-pressed:focus-visible:-outline-offset-4";
interface ProjectIconDraft {
  readonly mode: ProjectIconOverride["kind"];
  readonly iconName: string;
  readonly color: ProjectIconColor;
  readonly letters: string;
  readonly emoji: string;
}

function initialProjectIconDraft(
  current: ProjectIconOverride | null | undefined,
  name: string,
): ProjectIconDraft {
  const automatic = deriveProjectIdentity(name);
  return {
    mode: current?.kind ?? "lucide",
    iconName: current?.kind === "lucide" ? current.name : DEFAULT_ICON,
    color: current && current.kind !== "emoji" ? current.color : automatic.color,
    letters: current?.kind === "monogram" ? current.text : automatic.monogram,
    emoji: current?.kind === "emoji" ? current.emoji : "💻",
  };
}

/** Null when the monogram letters or the emoji are not valid yet. */
function projectIconFromDraft(draft: ProjectIconDraft): ProjectIconOverride | null {
  if (draft.mode === "lucide") return { kind: "lucide", name: draft.iconName, color: draft.color };
  if (draft.mode === "emoji") {
    const emoji = firstEmoji(draft.emoji);
    return emoji ? { kind: "emoji", emoji } : null;
  }
  const text = draft.letters.normalize("NFKC").trim().toUpperCase();
  return isValidProjectMonogram(text) ? { kind: "monogram", text, color: draft.color } : null;
}

function PickerIcon({ name }: { name: string }) {
  const icon = lucideIconByName(name);
  return icon ? createElement(icon, { className: "size-4.5" }) : null;
}

function iconLabel(name: string): string {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export interface IconEdit {
  name: string;
  icon: ProjectIconOverride | null;
  shade: string | undefined;
}
const categoryIcons = [
  LayoutGridIcon,
  BriefcaseIcon,
  CodeXmlIcon,
  FilesIcon,
  CircleCheckIcon,
  ShapesIcon,
  GlobeIcon,
];

function IconLibrary({
  draft,
  query,
  saved,
  removed,
  shade,
  onChange,
}: {
  draft: ProjectIconDraft;
  query: string;
  saved: string | null;
  removed: boolean;
  shade: string;
  onChange: (change: Partial<ProjectIconDraft>) => void;
}) {
  const gt = useGT(),
    m = useMessages();
  const [category, setCategory] = useState(0);
  const [limit, setLimit] = useState(90);
  const searching = !!query.trim();
  const emoji = draft.mode === "emoji";
  const section = PROJECT_ICON_CATEGORIES[category - 1];
  const names = emoji
    ? []
    : searching
      ? filterProjectIconNames(query)
      : section
        ? section.icons
        : [...new Set([saved ?? DEFAULT_ICON, ...filterProjectIconNames("")])];
  const term = query.trim().toLowerCase();
  const entries = emoji
    ? PROJECT_EMOJI_CATEGORIES.flatMap((section) =>
        m(section.label).toLowerCase().includes(term)
          ? section.emojis
          : section.emojis.filter(
              (entry) => m(entry.label).toLowerCase().includes(term) || entry.emoji === term,
            ),
      )
    : [];
  const total = emoji ? entries.length : names.length;
  const selected = emoji ? draft.emoji : draft.iconName;
  const option = (value: string, label: string) => {
    const active = !removed && value === selected;
    return (
      <button
        key={value}
        type="button"
        aria-label={label}
        aria-pressed={active}
        className={cn(
          OPTION_CLASS_NAME,
          "max-md:size-11 md:size-[34px]",
          active && "ring-1 ring-inset ring-border",
          emoji && "text-xl",
        )}
        style={
          active
            ? {
                color: emoji ? undefined : shade,
                backgroundColor: emoji
                  ? "var(--accent)"
                  : `color-mix(in srgb, ${shade} 8%, transparent)`,
              }
            : undefined
        }
        onClick={() => onChange(emoji ? { emoji: value } : { iconName: value })}
      >
        {emoji ? value : <PickerIcon name={value} />}
      </button>
    );
  };
  return (
    <>
      {!emoji ? (
        <div className="flex w-[94px] shrink-0 flex-col overflow-y-auto overscroll-contain border-e border-border/70 p-1 [scrollbar-width:none] md:w-[120px] md:p-1.5">
          {categoryIcons.map((Icon, n) => {
            const item = PROJECT_ICON_CATEGORIES[n - 1];
            const label = item ? m(item.label) : gt`All`;
            return (
              <button
                key={label}
                aria-pressed={!searching && category === n}
                type="button"
                className="flex min-h-11 items-center gap-1 rounded-md px-1 text-start text-xs font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-pressed:bg-muted md:min-h-[30px] md:gap-1.5 md:px-2 md:text-sm"
                onClick={() => {
                  setCategory(n);
                  setLimit(90);
                  onChange({});
                }}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      <div
        key={query + category}
        className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-1 py-2 [scrollbar-width:none] md:px-2.5"
      >
        <div className="grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] justify-items-center gap-y-0.75 md:grid-cols-[repeat(auto-fill,minmax(34px,1fr))] md:gap-y-px">
          {emoji
            ? entries.map((entry) => option(entry.emoji, m(entry.label)))
            : names.slice(0, limit).map((name) => option(name, iconLabel(name)))}
        </div>
        {!total ? <p className="p-2 text-sm text-muted-foreground">{gt`No matches`}</p> : null}
        {!emoji && total > limit ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setLimit(limit + 90)}
          >{gt`Show more`}</Button>
        ) : null}
      </div>
    </>
  );
}

export interface IconSearchProps {
  query: string;
  emoji: boolean;
  setQuery: (query: string) => void;
}

export default function IconColorEditor(props: {
  Search: ComponentType<IconSearchProps>;
  name: string;
  count?: number;
  current: ProjectIconOverride | null | undefined;
  colorKey: string | undefined;
  busy: boolean;
  onSave: (edit: IconEdit) => Promise<void>;
  onCancel: () => void;
}) {
  const gt = useGT();
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useSheetDragDismiss(sheet, () => {
    if (!props.busy) props.onCancel();
  });
  const [name, setName] = useState(props.name);
  const [draft, setDraft] = useState(() => initialProjectIconDraft(props.current, props.name));
  const [shade, setShade] = useState(() =>
    props.colorKey ? readIconShade(props.colorKey, props.current) : undefined,
  );
  const [query, setQuery] = useState("");
  const [removed, setRemoved] = useState(props.count !== undefined && !props.current);
  const [invalidHex, setInvalidHex] = useState(false);
  const group = props.count !== undefined;
  const icon = removed ? null : projectIconFromDraft(draft);
  const color = shade ?? namedHex[draft.color];
  const valid = name.trim() !== "" && (removed || icon !== null) && !invalidHex;
  const title = group ? gt`Edit group` : gt`Edit project`;
  const change = (patch: Partial<ProjectIconDraft>) => {
    if (Object.keys(patch).length) {
      setRemoved(false);
      setDraft({ ...draft, ...patch });
    }
    setQuery("");
  };
  const customEmoji =
    draft.mode === "emoji" && !PROJECT_EMOJIS.some((entry) => entry.emoji === draft.emoji);
  const mode = draft.mode;
  return (
    <DialogPopup
      tabletSheet
      className="max-md:h-[min(613px,calc(100dvh-2.5rem))] md:max-w-[478px]"
      showCloseButton={false}
      ref={sheet}
    >
      <DialogTitle className="sr-only">{title}</DialogTitle>
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid && !props.busy)
            void props.onSave({
              name: name.trim(),
              icon,
              shade: icon && icon.kind !== "emoji" ? shade : undefined,
            });
        }}
      >
        <div
          {...drag}
          className="flex h-5 shrink-0 touch-none items-center justify-center md:hidden"
          aria-hidden
        >
          <span className="h-1 w-[34px] rounded-full bg-muted-foreground/60" />
        </div>
        <fieldset disabled={props.busy} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2 px-2.5 pt-1.5 pb-3 md:px-4 md:pt-4 md:pb-3.5">
            <div
              aria-hidden
              className="grid size-[38px] shrink-0 place-items-center rounded-lg"
              style={{
                backgroundColor:
                  icon && mode !== "emoji"
                    ? `color-mix(in srgb, ${color} 6%, transparent)`
                    : "var(--muted)",
              }}
            >
              {icon ? (
                <ProjectIconGlyph icon={icon} shade={color} className="size-[21px]" />
              ) : group ? (
                <LayersIcon className="size-5" />
              ) : (
                <FolderIcon className="size-5" />
              )}
            </div>
            <label className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-2xs text-muted-foreground md:text-xs">
                {title}
                {props.count !== undefined ? ` · ${gt`${{ count: props.count }} threads`}` : null}
              </span>
              <input
                className="w-full min-w-0 truncate rounded-sm bg-transparent text-sm font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:text-base"
                dir={textDirection(name || props.name)}
                aria-label={group ? gt`Group name` : gt`Project name`}
                value={name}
                onChange={(e) => setName(e.currentTarget.value)}
                autoComplete="off"
                maxLength={group ? 80 : undefined}
                aria-invalid={!name.trim()}
                required
              />
            </label>
            {!removed && mode !== "emoji" ? (
              <IconColorPicker
                value={color}
                project={!group}
                name={name}
                icon={icon}
                onInvalid={setInvalidHex}
                onChange={(hex) => {
                  setShade(hex);
                  setDraft({ ...draft, color: nearestServerProjectIconColor(hex) });
                }}
              />
            ) : null}
          </div>
          <div className="flex flex-col gap-2 px-2.5 pb-3 md:flex-row md:items-center md:gap-3 md:px-4">
            <ToggleGroup
              variant="segmented"
              aria-label={gt`Icon type`}
              className="max-md:w-full max-md:*:min-h-11 max-md:*:flex-1"
              value={[mode]}
              onValueChange={(next) => {
                const value = next[0];
                if (value === "emoji" || value === "monogram" || value === "lucide")
                  change({ mode: value });
              }}
            >
              <Toggle value="lucide">
                <T>Icons</T>
              </Toggle>
              <Toggle value="emoji">
                <T>Emoji</T>
              </Toggle>
              <Toggle value="monogram">
                <T>Monogram</T>
              </Toggle>
            </ToggleGroup>
            {mode !== "monogram" ? (
              <props.Search
                query={query}
                emoji={mode === "emoji"}
                setQuery={(text) => {
                  const emoji = mode === "emoji" && firstEmoji(text);
                  if (emoji) change({ emoji });
                  else setQuery(text);
                }}
              />
            ) : null}
          </div>
          <div className="flex min-h-0 flex-1 overflow-hidden border-y border-border/70 md:h-[228px] md:flex-none">
            {mode === "monogram" ? (
              <div className="m-auto grid justify-items-center gap-2 text-xs">
                <label htmlFor="project-monogram">
                  <T>Letters</T>
                </label>
                <Input
                  id="project-monogram"
                  value={draft.letters}
                  className="w-28"
                  onChange={(e) => change({ letters: e.currentTarget.value })}
                  aria-describedby="project-monogram-hint"
                  aria-invalid={!icon}
                  autoComplete="off"
                />
                <p
                  id="project-monogram-hint"
                  className={icon ? "text-muted-foreground" : "text-destructive-foreground"}
                >
                  <T>One or two letters or numbers.</T>
                </p>
              </div>
            ) : (
              <div className="flex min-h-0 w-full flex-col">
                <div className="flex min-h-0 flex-1">
                  <IconLibrary
                    key={mode}
                    draft={draft}
                    query={query}
                    shade={color}
                    removed={removed}
                    saved={props.current?.kind === "lucide" ? props.current.name : null}
                    onChange={change}
                  />
                </div>
                {mode === "emoji" ? (
                  <div className="px-3 pb-2">
                    <Input
                      aria-label={gt`Custom emoji`}
                      placeholder={gt`Custom emoji`}
                      value={customEmoji ? draft.emoji : ""}
                      onChange={(e) => {
                        const value = e.currentTarget.value;
                        change({ emoji: firstEmoji(value) ?? value });
                      }}
                    />
                  </div>
                ) : null}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center justify-end gap-1.5 px-3 py-2.5 max-md:**:data-[slot=button]:min-h-11 md:px-4">
            {!removed ? (
              <div className="me-auto min-w-0 truncate">
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="sm"
                  onClick={() => setRemoved(true)}
                >
                  <T>Remove icon</T>
                </Button>
              </div>
            ) : null}
            <Button type="button" variant="ghost" onClick={props.onCancel}>
              <T>Cancel</T>
            </Button>
            <Button type="submit" variant="secondary" disabled={!valid} className="max-md:min-w-20">
              <T>Save</T>
            </Button>
          </div>
        </fieldset>
      </form>
    </DialogPopup>
  );
}
