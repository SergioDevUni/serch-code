import { workDotPatterns, type WorkDotPattern } from "@t3tools/client-runtime/thread-status-pill";
import { observeVisibleAnimation } from "../lib/visibleAnimation";
import "./workDots.css";

export function WorkDots({
  pattern = "run",
  active = true,
}: {
  pattern?: WorkDotPattern;
  active?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      data-work-dots={active ? "active" : "still"}
      ref={active ? observeVisibleAnimation : undefined}
    >
      {Array.from({ length: 9 }, (_, pos) => (
        <span
          key={pos}
          data-lit={workDotPatterns[pattern].includes(pos) || undefined}
          style={{ animationDelay: `${((pos * 5) % 9) * -160}ms` }}
        />
      ))}
    </span>
  );
}
