export const workDotPatterns = {
  run: [0, 1, 2, 3, 5, 6, 7, 8],
  read: [0, 1, 2, 3, 6, 7, 8],
  edit: [2, 4, 6, 7, 8],
  done: [2, 3, 4, 6],
} satisfies Record<string, number[]>;
export type WorkDotPattern = keyof typeof workDotPatterns;

const priority = {
  attention: 1,
  blocked: 2,
  error: 3,
  warning: 4,
  notice: 5,
  background: 6,
  activity: 7,
  completion: 8,
} as const;

export type ThreadStatusKind = keyof typeof priority;

/** Rank only existing notices. Secondary actions that affect a send stay with their original owner. */
export function selectThreadStatusPill<T extends { readonly kind: ThreadStatusKind }>(
  items: readonly T[],
) {
  const ordered = [...items].sort((a, b) => priority[a.kind] - priority[b.kind]);
  const primary = ordered[0];
  if (!primary) return null;
  const more = ordered.slice(1).filter((item) => priority[item.kind] >= priority.notice);
  return { primary, more };
}
