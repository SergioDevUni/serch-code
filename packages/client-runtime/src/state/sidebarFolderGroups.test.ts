import { expect, it } from "vite-plus/test";
import { sidebarView, projectSidebarFolders } from "./sidebarFolderGroups.ts";

it("resolves each combination without changing the stored choices", () => {
  for (let mask = 0; mask < 16; mask++) {
    const priority = !!(mask & 1),
      folders = !!(mask & 2),
      above = !!(mask & 4),
      boring = !!(mask & 8);
    const mode = sidebarView(priority, folders, above, boring);
    expect(mode.projectFolders).toBe([2, 6, 10, 14].includes(mask));
    expect(mode.liftActivity).toBe(mask === 6 || mask === 14);
    expect(mode.boring).toBe(mask === 8 || mask === 12);
  }
});
it("preserves canonical order, independent branches, open rows and hidden counts", () => {
  const group = { id: "release" };
  const chat = (id: number) => ({ id, group: id === 2 ? null : group });
  const threads = [1, 2, 3, 4, 5, 6, 7].map(chat);
  const buckets = [
    { group: { projectKey: "one" }, threads: threads.slice(0, 4) },
    { group: { projectKey: "two" }, threads: threads.slice(4) },
  ];
  const project = (fold: boolean, open: number, lift: boolean) =>
    projectSidebarFolders(buckets, {
      expanded: (p) => !fold || p.projectKey === "one",
      keepEmpty: () => false,
      open: (t) => t.id === open,
      lift: lift ? (t) => (t.id <= 2 ? "needsYou" : t.id === 4 ? "working" : null) : null,
      collapsed: ["needsYou"],
    });
  const all = project(false, 0, false);
  expect(all.folders[0]?.threads.map((t) => t.id)).toEqual([2, 1, 3, 4]);
  expect(all.branches.get(threads[0]!)?.foldKey).toBe("folderGroupFold:one:release");
  expect(all.branches.get(threads[4]!)?.foldKey).toBe("folderGroupFold:two:release");
  const current = project(true, 5, true);
  expect(current.folders[1]?.hiddenThreads.map((t) => t.id)).toEqual([6, 7]);
  expect(current.folders[1]?.threads.map((t) => t.id)).toEqual([5]);
  expect(current.branches.has(threads[4]!)).toBe(false);
  expect(current.working.threads.map((t) => t.id)).toEqual([4]);
  expect(project(true, 2, true).needsYou).toEqual({ threads: [threads[1]], hidden: 1, count: 2 });
  expect(buckets[0]?.threads.map((t) => t.id)).toEqual([1, 2, 3, 4]);
});
