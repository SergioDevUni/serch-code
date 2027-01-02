import { workDotPatterns, type WorkDotPattern } from "@t3tools/client-runtime/thread-status-pill";
import { observeVisibleAnimation } from "../lib/visibleAnimation";
import "./workDots.css";

const clockwisePhase = [0, 1, 2, 7, 8, 3, 6, 5, 4];

export function WorkDots({ pattern = "run" }: { pattern?: WorkDotPattern }) {
  return (
    <span aria-hidden="true" data-work-dots="" ref={observeVisibleAnimation}>
      {clockwisePhase.map((phase, pos) => (
        <span
          key={phase}
          data-lit={workDotPatterns[pattern].includes(pos) || undefined}
          style={{ animationDelay: `${(phase - 8) * 160}ms` }}
        />
      ))}
    </span>
  );
}
