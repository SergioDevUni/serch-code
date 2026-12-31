export function sidebarView(priority: boolean, folders: boolean, above: boolean, boring: boolean) {
  const projectFolders = folders && !priority;
  return {
    projectFolders,
    liftActivity: projectFolders && above,
    boring: boring && !priority && !folders,
  };
}

export interface FolderBranch<T> {
  readonly members: readonly T[];
  readonly projectKey: string;
  readonly foldKey: string;
}

export function projectSidebarFolders<
  P extends { projectKey: string },
  T extends { group?: { id: string } | null | undefined },
>(
  buckets: readonly { group: P; threads: readonly T[] }[],
  options: {
    expanded: (project: P) => boolean;
    keepEmpty: (project: P) => boolean;
    open: (thread: T) => boolean;
    lift: ((thread: T) => "needsYou" | "working" | null) | null;
    collapsed: readonly string[];
  },
) {
  const branches = new Map<T, FolderBranch<T>>();
  const parents = new Map<T, string>();
  const last = new Set<T>();
  const folders = [];
  const needsYou: T[] = [];
  const working: T[] = [];
  const activity = { needsYou, working };
  for (const { group, threads } of buckets) {
    const collapsed = !options.expanded(group);
    const hiddenThreads: T[] = [];
    const loose: T[] = [];
    const grouped = new Map<string, T[]>();
    let hasOpenRow = false;
    for (const thread of threads) {
      const section = options.lift?.(thread);
      if (section) {
        activity[section].push(thread);
        continue;
      }
      const open = options.open(thread);
      if (collapsed && !open) {
        hiddenThreads.push(thread);
        continue;
      }
      hasOpenRow ||= open;
      parents.set(thread, group.projectKey);
      const id = thread.group?.id;
      if (!id || collapsed) {
        loose.push(thread);
        continue;
      }
      const members = grouped.get(id);
      if (members) members.push(thread);
      else grouped.set(id, [thread]);
    }
    const rows = loose;
    for (const [id, members] of grouped) {
      const branch = {
        members,
        projectKey: group.projectKey,
        foldKey: `folderGroupFold:${group.projectKey}:${id}`,
      };
      for (const member of members) {
        branches.set(member, branch);
        rows.push(member);
      }
    }
    if (!rows.length && !hiddenThreads.length && !options.keepEmpty(group)) continue;
    if (rows.length) last.add(rows[rows.length - 1]!);
    folders.push({
      group,
      collapsed,
      threads: rows,
      hiddenThreads,
      hasOpenRow,
      canShowLess: false,
    });
  }
  const shelf = (section: keyof typeof activity) => {
    const all = activity[section];
    const threads = options.collapsed.includes(section) ? all.filter(options.open) : all;
    return { threads, count: all.length, hidden: all.length - threads.length };
  };
  return {
    folders,
    branches,
    parents,
    last,
    needsYou: shelf("needsYou"),
    working: shelf("working"),
  };
}
