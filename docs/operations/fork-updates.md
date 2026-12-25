# Serch Code Windows releases

Install the unsigned Windows x64 installer from [Serch Code releases](https://github.com/SergioDevUni/serch-code/releases) once. The official T3 Code installation keeps its own feed. Serch Code checks its GitHub releases using the existing desktop updater. Use the sidebar **Update** control when a newer version is available. An administrator policy can disable updates or override the feed.

## Optional local import

A new installation starts with independent Windows data in `%USERPROFILE%\.serch-code\userdata` and a Chromium profile in `%APPDATA%\serch-code`. The packaged Windows app ignores a shared `T3CODE_HOME`. Development builds, remote hosts and WSL have their own configuration.

Close both apps and servers. Open **Serch Code - Import T3 Code data** from the Windows Start menu and confirm the copy. Setup and updates never invoke this shortcut. The importer reads the default Windows `.t3\userdata`, `.t3\workflows` and `%APPDATA%\t3code-v2` folders. It skips links. External repositories, worktrees, custom homes and WSL data stay where they are. Some providers may require a new sign-in.

Import replaces both Serch Code folders and saves any previous folders beside them with a matching `.backup-<id>` suffix. To undo, close both apps and servers, move the new folders aside and restore both backups to their original names. Treat backups and any interrupted `.import-<id>` copies as sensitive. Review copied tasks and network settings before running both apps. Scheduled work can run twice.

## Release checks

[Serch Code Windows releases](../../.github/workflows/serch-windows.yml) runs every six hours on the default branch `custom`. Enable Actions for the fork. A manual run verifies and packages by default. Select **Publish after verification** to publish. The schedule publishes automatically.

The workflow pins the latest stable upstream tag and skips versions already published. The first build uses v0.1.17 as its version because the fork already includes that tag and later main changes. Later tags must include the upstream changes already integrated. The workflow verifies the candidate, builds its matching WSL archive, packages Windows and checks the embedded GitHub feed and update files. Only the final job can push or publish. A failed build leaves the previous release available.

## Sync and recovery

On a fresh clone, add `upstream` once with `git remote add upstream https://github.com/pingdotgg/t3code.git`. Keep fork release tags separate from upstream tags. Never push upstream tags to the fork.

```sh
git config remote.origin.tagOpt --no-tags
git fetch --no-tags origin custom main
git fetch --no-tags upstream main
git switch custom
git merge --ff-only origin/custom
git merge-tree --write-tree HEAD upstream/main
```

For a failed release merge, fetch the logged release SHA from upstream with `git fetch --no-tags upstream <sha>` and merge it into `custom` with `git merge --no-ff FETCH_HEAD`. Resolve conflicts at their source and run focused regressions plus `vp run check:changed`. Push only the reviewed result to `origin custom` and rerun the workflow. If GitHub blocks workflow-file changes, review those changes locally and fast-forward the mirror with `git push origin upstream/main:main` using a maintainer account. Never force a sync. If publication stopped at a draft, verify its target SHA before retrying.
