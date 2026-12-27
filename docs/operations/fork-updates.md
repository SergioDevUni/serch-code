# Serch Code Windows releases

Install the unsigned Windows x64 installer from [Serch Code releases](https://github.com/SergioDevUni/serch-code/releases) once. The official T3 Code installation keeps its own feed. Serch Code checks its GitHub releases using the existing desktop updater. Use the sidebar **Update** control when a newer version is available. An administrator policy can disable updates or override the feed.

## Optional local import

A new installation starts with independent Windows data in `%USERPROFILE%\.serch-code\userdata` and a Chromium profile in `%APPDATA%\serch-code`. The packaged Windows app ignores a shared `T3CODE_HOME`. Development builds, remote hosts and WSL have their own configuration.

Close both apps and servers. Open **Serch Code - Import T3 Code data** from the Windows Start menu and confirm the copy. Setup and updates never invoke this shortcut. The importer reads the default Windows `.t3\userdata`, `.t3\workflows` and `%APPDATA%\t3code-v2` folders. It skips links. External repositories, worktrees, custom homes and WSL data stay where they are. Some providers may require a new sign-in.

Import replaces both Serch Code folders and saves any previous folders beside them with a matching `.backup-<id>` suffix. To undo, close both apps and servers, move the new folders aside and restore both backups to their original names. Treat backups and any interrupted `.import-<id>` copies as sensitive. Review copied tasks and network settings before running both apps. Scheduled work can run twice.

## Release checks

[Serch Code Windows releases](../../.github/workflows/serch-windows.yml) checks the latest stable T3 Code release every six hours on `custom`. Manual runs verify and package by default. Only scheduled runs and manual runs with **Publish after verification** selected may publish or open a conflict PR.

Keep feature commits on `custom`. Let the release workflow integrate stable tags. The separate compatibility workflow checks unreleased upstream changes and fast-forwards the `main` mirror independently. Never merge the mirror into `custom` just to clear a compatibility warning.

### Update message

The desktop Update button reads the bullets above **Full changelog** in the GitHub release. Edit that release description to correct a published message. Keep the disclosure intact so build details stay on GitHub.

The workflow combines highlights from each new stable T3 Code release with Serch Code changes since the last published build. For precise wording, add a trailer after a blank line in the commit message. Each trailer replaces the automatic summary for that commit.

```text
Release-note: Session costs — See estimated spending for each session.
```

Without a trailer, the workflow uses `feat`, `fix`, `perf` and `revert` subjects and filters out common maintenance changes. Write those subjects for users. The discovery job previews up to seven highlights. Changes limited to the Serch release scripts, Windows workflow and this runbook skip packaging on the same upstream version.

A fork revision such as `v0.1.19-serch.2` is a regular GitHub release on the native stable feed. Its number increases for each new verified source on the same upstream version. Keep the suffix on every build. Never overwrite a published installer or reuse a published tag.

The recovery releases based on upstream `v0.1.18` use `v0.1.19-serch.0.N`. This lets existing local `0.1.18` installations update through the native control and keeps the first build based on upstream `v0.1.19` (`v0.1.19-serch.1`) ahead of every recovery revision.

The existing fork integrated upstream through `89559876e0` before stable release automation. For `v0.1.18` alone, the workflow applies the fork delta from that base to the stable commit and tags the resulting snapshot without moving `custom`. Once a newer stable release contains that base, the ordinary merge path advances `custom` again. A stable tag behind any other integrated base stops the release for review.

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

[Upstream compatibility](../../.github/workflows/serch-compatibility.yml) runs on development branch pushes, mergeable pull requests into `custom`, every six hours on the default branch and on manual dispatch. It also checks `custom` when the branch advances during the Windows release workflow, since [GitHub suppresses push events from the workflow token](https://docs.github.com/en/actions/concepts/security/github_token).

The compatibility job pins upstream main, checks a temporary merge, runs the repository's changed-file checks and exercises the desktop updater and sidebar. It cannot publish or change branches. Direct pushes land before the result arrives. For [PR conflicts with the base branch](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request), resolve the conflict before expecting a PR run.

The separate mirror job runs every six hours from `custom`. To run it on demand, select `custom` and enable **Fast-forward the main mirror** in the workflow dispatch form. It fetches both public branches into a bare repository, checks ancestry and pushes only to `main`. A divergent mirror stops the job.

The README badges refresh on this schedule, on manual dispatch and after the Windows release workflow finishes. They live on the generated `release-status` branch. The stable sync badge compares the **Upstream source** commit in the published release notes with the latest T3 Code stable tag. Keep that link intact when editing release notes. If a refresh fails, the badges retain their last published values.

Upstream commits can change workflows, which the built-in token cannot always push. Use a dedicated write-enabled deploy key for this fork. Restrict the `upstream-mirror` environment to the `custom` branch before adding the private key as its `MIRROR_DEPLOY_KEY` secret. A deploy key can write other branches, so keep the job free of checkouts and third-party actions. To rotate it, register a new key, replace the environment secret, verify a manual sync and remove the previous key under **Settings → Deploy keys**.

If a check fails, inspect the failing step and upstream SHA. Reproduce merge conflicts locally with `git merge-tree --write-tree <candidate> <upstream-sha>` after fetching both commits. Adapt the fork on `custom`, keep the last working release available and rerun the check. Integrate stable releases through the release workflow. Merging unreleased upstream changes into `custom` can put it ahead of the next stable tag.

## Release recovery

Review the failed job and its pinned commits before retrying. A failing merge, test, package or promotion leaves the previous public release available.

- For a stable merge conflict, open the linked `sync/vX.Y.Z` PR. If Actions cannot create the PR, the summary links to the comparison. GitHub requires **Allow GitHub Actions to create and approve pull requests** for automatic creation. The conflict job never approves or merges. If the branch is missing, fetch the pinned upstream SHA and push that commit to the named sync branch on `origin`.
- Merge `origin/custom` into that sync branch locally. Resolve the source conflicts and preserve both histories. Independent changes to existing GT catalog keys can merge automatically. For ambiguous keys, reconcile them manually, regenerate catalogs in the affected app and run `vp run i18n:check`. Run `vp run check:changed <pinned-upstream-sha>`, review the diff and use a merge commit. Approve pending CI runs if GitHub requests it. A failed one-time projection needs a corrective change on `custom`, since its stable tag is already an ancestor.
- For a mirror authentication failure, check the environment branch restriction, deploy key and [GitHub SSH host key](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/githubs-ssh-key-fingerprints). For manual recovery, review the workflow changes locally and fast-forward with `git push origin upstream/main:main` using a maintainer account. Never force a sync. If GitHub refuses a stable ref update, verify the exact commit and use a maintainer with workflow permission to push only that reviewed ref.
- A rerun can resume a matching draft or an interrupted tag push. A newer candidate skips that reserved number and leaves the old tag and draft untouched. If the draft and tag disagree, inspect their SHAs and the failed run before retrying. For a bad published build, fix forward with a higher revision after checking data migration compatibility. Never enable automatic downgrades.
