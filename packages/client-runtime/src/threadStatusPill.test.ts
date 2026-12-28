import { expect, it } from "vite-plus/test";

import { selectThreadStatusPill } from "./threadStatusPill.ts";

it("shows single statuses and never tucks an urgent action into the overflow", () => {
  expect(selectThreadStatusPill([])).toBeNull();
  expect(selectThreadStatusPill([{ kind: "activity" }])).toEqual({
    primary: { kind: "activity" },
    more: [],
  });
  expect(selectThreadStatusPill([{ kind: "warning" }, { kind: "blocked" }])).toEqual({
    primary: { kind: "blocked" },
    more: [],
  });
});

it("keeps equal ranks stable and never hides a sending decision in more", () => {
  const statuses = [
    { kind: "completion" },
    { kind: "activity", id: "a" },
    { kind: "background" },
    { kind: "activity", id: "b" },
    { kind: "warning" },
    { kind: "error" },
    { kind: "blocked" },
    { kind: "attention" },
  ] as const;
  const [done, a, work, b, warning, error, blocked, attention] = statuses;
  for (const primary of [attention, blocked, error, warning]) {
    expect(selectThreadStatusPill(statuses.slice(0, statuses.indexOf(primary) + 1))).toEqual({
      primary,
      more: [work, a, b, done],
    });
  }
  expect(selectThreadStatusPill(statuses.slice(0, 4))).toEqual({
    primary: work,
    more: [a, b, done],
  });
  expect(selectThreadStatusPill([done, a])).toEqual({ primary: a, more: [done] });
});
