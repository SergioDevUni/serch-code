import {
  commandHighlightLanguage,
  withVisibleControlCharacters,
} from "@t3tools/client-runtime/work-log/command-label";
import { msg, useGT, useMessages } from "gt-react";
import { Suspense, use, useId, useState, type ReactNode } from "react";

import { useRenderedAppearance } from "../../hooks/useTheme";
import { observeResize } from "../../lib/observeResize";
import { cn } from "../../lib/utils";
import { RenderErrorBoundary } from "../RenderErrorBoundary";
import { InlineButton } from "../ui/button";
import { HighlightedTokens } from "./HighlightedTokens";

const WORD_CLASS_NAME = "[overflow-wrap:anywhere]";

let embeddedScriptsModule:
  | Promise<typeof import("@t3tools/client-runtime/work-log/embedded-scripts")>
  | undefined;
function loadEmbeddedScripts() {
  embeddedScriptsModule ??= import("@t3tools/client-runtime/work-log/embedded-scripts");
  return embeddedScriptsModule;
}

// Match highlighted layout to prevent reflow when the grammar arrives.
function PlainWords({ code }: { code: string }) {
  return code.split(/(\s+)/u).map((part, index) =>
    index % 2 === 1 || part === "" ? (
      part
    ) : (
      // oxlint-disable-next-line react/no-array-index-key -- positions are stable for one string
      <span key={index} className={WORD_CLASS_NAME}>
        {part}
      </span>
    ),
  );
}

function HighlightedCommand({ code, theme }: { code: string; theme: "light" | "dark" }) {
  const { embeddedScripts } = use(loadEmbeddedScripts());
  const language = commandHighlightLanguage(code);
  const embedded = language === "shellscript" ? embeddedScripts(code) : [];
  return (
    <HighlightedTokens
      code={code}
      language={language}
      embedded={embedded}
      theme={theme}
      wordClassName={WORD_CLASS_NAME}
    />
  );
}

function CollapsibleCommand({ code, flat }: { code: string; flat: boolean }) {
  const resolvedTheme = useRenderedAppearance();
  const plain = <PlainWords code={code} />;
  const gt = useGT();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const measure = (box: HTMLDivElement | null) => {
    if (!box) return;
    const update = () => setClipped(box.scrollHeight > box.clientHeight + 1);
    update();
    return observeResize(box, update);
  };
  return (
    <div className="min-w-0 flex-1">
      <div
        id={id}
        ref={measure}
        className={cn(
          "font-mono whitespace-pre-wrap wrap-anywhere",
          flat ? "text-muted-foreground" : "text-foreground/85",
          !expanded && "line-clamp-4",
        )}
      >
        {flat ? (
          plain
        ) : (
          <RenderErrorBoundary fallback={plain} resetKeys={[code]}>
            <Suspense fallback={plain}>
              <HighlightedCommand code={code} theme={resolvedTheme} />
            </Suspense>
          </RenderErrorBoundary>
        )}
      </div>
      {clipped || expanded ? (
        <InlineButton
          className="mt-1"
          tone="muted"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? gt`Show less` : gt`Show more`}
        </InlineButton>
      ) : null}
    </div>
  );
}

export function ShellCommandBlock({
  command,
  status,
  children,
  flat = false,
}: {
  command: string | undefined;
  status?: ReactNode;
  children: ReactNode;
  flat?: boolean;
}) {
  const m = useMessages();
  const code = withVisibleControlCharacters(command?.trim() ?? "");
  return (
    <div
      className={cn(
        "text-(length:--font-size-code,var(--text-xs)) select-text",
        !flat && "overflow-hidden rounded-lg border border-border bg-code",
      )}
    >
      {code || status ? (
        <div className={cn("flex items-baseline gap-2", !flat && "bg-foreground/5 px-3 py-1.5")}>
          {code ? (
            <>
              {!flat ? (
                <span aria-hidden className="font-mono text-muted-foreground select-none">
                  $
                </span>
              ) : null}
              <CollapsibleCommand code={code} flat={flat} />
            </>
          ) : null}
          {status}
        </div>
      ) : null}
      <div
        role="region"
        aria-label={m(msg("Output"))}
        className={cn(
          "font-mono whitespace-pre-wrap wrap-anywhere empty:hidden",
          flat ? "not-first:mt-2" : "border-t border-border px-3 py-1.5 first:border-t-0",
        )}
      >
        {children}
      </div>
    </div>
  );
}
