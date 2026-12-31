import { useGT } from "gt-react";
import { SearchIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { InputGroup, InputGroupInput, InputGroupAddon } from "../ui/input-group";
import Editor, { type IconEdit, type IconSearchProps } from "../IconColorEditor";
import type { ProjectIconOverride } from "@t3tools/contracts/project";
import { Dialog } from "../ui/dialog";

function IconSearch({ query, setQuery, emoji }: IconSearchProps) {
  const gt = useGT();
  return (
    <div className="min-w-0 flex-1">
      <InputGroup className="max-md:min-h-11">
        <InputGroupAddon>
          <SearchIcon aria-hidden />
        </InputGroupAddon>
        {/* Native search inputs clear on Escape even during IME composition. */}
        <InputGroupInput
          type="text"
          role="searchbox"
          value={query}
          aria-label={emoji ? gt`Search emoji` : gt`Search Lucide icons`}
          placeholder={emoji ? gt`Search emoji…` : gt`Search icons…`}
          autoComplete="off"
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            // Edit group embeds the picker in a form, which Enter would submit.
            if (event.key === "Enter") {
              event.preventDefault();
              return;
            }
            if (event.key !== "Escape") return;
            if (!query && !event.repeat) return;
            event.stopPropagation();
            setQuery("");
          }}
        />
      </InputGroup>
    </div>
  );
}

export default function IconColorEditor(props: Omit<ComponentProps<typeof Editor>, "Search">) {
  return <Editor {...props} Search={IconSearch} />;
}

export function ProjectIconPickerDialog(props: {
  current: ProjectIconOverride | null;
  projectName: string;
  colorKey: string;
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: (edit: IconEdit) => Promise<void>;
}) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!props.busy) props.onOpenChange(open);
      }}
    >
      <IconColorEditor
        name={props.projectName}
        current={props.current}
        colorKey={props.colorKey}
        busy={props.busy}
        onCancel={() => props.onOpenChange(false)}
        onSave={props.onSelect}
      />
    </Dialog>
  );
}
