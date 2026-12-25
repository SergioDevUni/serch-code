# Serch Code Windows releases

Install the unsigned Windows x64 installer from [Serch Code releases](https://github.com/SergioDevUni/serch-code/releases) once. The official T3 Code installation keeps its own feed. Serch Code checks its GitHub releases using the existing desktop updater. Use the sidebar **Update** control when a newer version is available. An administrator policy can disable updates or override the feed.

## Optional local import

A new installation starts with independent Windows data in `%USERPROFILE%\.serch-code\userdata` and a Chromium profile in `%APPDATA%\serch-code`. The packaged Windows app ignores a shared `T3CODE_HOME`. Development builds, remote hosts and WSL have their own configuration.

Close both apps and servers. Open **Serch Code - Import T3 Code data** from the Windows Start menu and confirm the copy. Setup and updates never invoke this shortcut. The importer reads the default Windows `.t3\userdata`, `.t3\workflows` and `%APPDATA%\t3code-v2` folders. It skips links. External repositories, worktrees, custom homes and WSL data stay where they are. Some providers may require a new sign-in.

Import replaces both Serch Code folders and saves any previous folders beside them with a matching `.backup-<id>` suffix. To undo, close both apps and servers, move the new folders aside and restore both backups to their original names. Treat backups and any interrupted `.import-<id>` copies as sensitive. Review copied tasks and network settings before running both apps. Scheduled work can run twice.

## Release checks

[Serch Code Windows releases](../../.github/workflows/serch-windows.yml) runs every six hours on the default branch `custom`. Enable Actions for the fork. A manual run verifies and packages by default. Select **Publish after verification** to publish. The schedule publishes automatically.

The workflow pins the latest stable upstream tag and skips versions already published. The first build uses v0.1.17 as its version because the fork already includes that tag and later main changes. Later tags must include the upstream changes already integrated. The workflow verifies the candidate, builds its matching WSL archive, packages Windows and checks the embedded GitHub feed and update files. Only the final job can push or publish. A failed build leaves the previous release available.

## Local check

On a fresh clone, add `upstream` once with `git remote add upstream https://github.com/pingdotgg/t3code.git`. Keep fork release tags separate with `git config remote.origin.tagOpt --no-tags`. Never push upstream tags to the fork.

Start from a clean `custom` checkout. If work is already in progress, preserve it and skip the fast-forward until the checkout is clean.

```sh
git fetch --no-tags origin custom main
git merge --ff-only origin/custom
git fetch --no-tags upstream main
git rev-parse upstream/main
git diff --name-only HEAD...upstream/main
git merge-tree --write-tree HEAD upstream/main
vp run check:changed upstream/main
```

The merge check tests committed files only. To include tracked edits, run `git stash create` and substitute the returned SHA for `HEAD` in the merge check. This leaves the working tree and stash list intact. Untracked files are excluded. Check their paths against upstream and repeat the merge check after committing. Report any edits the check missed or any failure to refresh upstream.

## Before pushing

Run `vp i` when setting up a clone. On `custom`, verify that `vp hooks status` shows an enabled dispatcher and lists `pre-push`. Run `vp hooks enable` to restore a missing or disabled dispatcher. Confirm that `git remote get-url upstream` points to `pingdotgg/t3code`. Push from a checkout containing the hook. The unmodified `main` mirror lacks it.

The [pre-push hook](../../.vite-hooks/pre-push) fetches upstream main once and simulates a merge for each outgoing development branch tip. It skips the `main` mirror, tags and deletions. It leaves your checkout and index untouched. Keep running the local changed-file checks above.

If a fetch fails, restore connectivity or correct the remote and retry. A conflict stops the entire push. Use the two SHAs printed by the hook with `git merge-tree --write-tree <outgoing-sha> <upstream-sha>` to reproduce it. Adapt the affected fork changes, commit and retry. Avoid pulling unreleased upstream changes into `custom` just to pass the check.

## Continuous checks

[Upstream compatibility](../../.github/workflows/serch-compatibility.yml) runs on development branch pushes, mergeable pull requests into `custom`, daily on the default branch and on manual dispatch. It also checks `custom` when the branch advances during the Windows release workflow, since [GitHub suppresses push events from the workflow token](https://docs.github.com/en/actions/concepts/security/github_token).

The job pins upstream main, checks a temporary merge, runs the repository's changed-file checks and exercises the desktop updater and sidebar. It cannot publish or change branches. Direct pushes land before the result arrives. For [PR conflicts with the base branch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request), resolve the conflict before expecting a PR run.

If a check fails, inspect the failing step and upstream SHA. Reproduce merge conflicts locally with `git merge-tree --write-tree <candidate> <upstream-sha>` after fetching both commits. Adapt the fork on `custom`, keep the last working release available and rerun the check. Integrate stable releases through the release workflow. Merging unreleased upstream changes into `custom` can put it ahead of the next stable tag.

## Release recovery

For a failed release merge, fetch the logged release SHA from upstream with `git fetch --no-tags upstream <sha>` and merge it into `custom` with `git merge --no-ff FETCH_HEAD`. Resolve conflicts at their source and run focused regressions plus `vp run check:changed`. Push only the reviewed result to `origin custom` and rerun the workflow. If GitHub blocks workflow-file changes, review those changes locally and fast-forward the mirror with `git push origin upstream/main:main` using a maintainer account. Never force a sync. If publication stopped at a draft, verify its target SHA before retrying.
