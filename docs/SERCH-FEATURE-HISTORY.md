# Serch Code feature history

**Start here when a feature seems missing.** Check the build, your device settings and the trigger in the index. Compare the latest app capture with the approved design. Older screenshots show real intermediate decisions, including some we later reversed.

**Reviewed through 2027-01-02** · `custom` at [937fdc1e88] · [Published builds](#windows-releases) · [Feature archives](#feature-archives) · [Verification gaps](#verification-and-gaps)

The latest published Windows installer in this review was **v0.1.19-serch.0.4**. Its fork source ends at [3435611c75]. The new workspace, sidebar and chat work below is on `custom` and **unreleased**. Updating that installer alone will not reveal the January UI.

## Find a feature

| Area                                                            | Where to look and what enables it                                                       | Evidence at this revision                                                                              |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [Windows and updates](#windows-and-updates)                     | Separate install, optional Start menu import, native Update button                      | Released · [builds](#windows-releases)                                                                 |
| [Providers and model roles](#providers-and-model-roles)         | Local DeepSeek or Antigravity with configurable Orchestrator roles                      | Provider work released, latest selector verified in Web with fixtures · [roles](#january-chat-reviews) |
| [Session costs and transcripts](#session-costs-and-transcripts) | Thread details → Session usage, conversation menu → Copy transcript path when available | Released foundation, later refinements on custom                                                       |
| [Workspace and themes](#workspace-and-themes)                   | Horizon Planet Dark on a fresh Web profile. Appearance → Interface controls the frame   | Verified in Web · [workspace](#december-workspace)                                                     |
| [Usage and context](#usage-and-context)                         | Hover, focus or hold Usage. Open model picker or Thread details → Context               | Verified in Web · [meters and limits](#december-workspace)                                             |
| [Priority sidebar](#priority-sidebar)                           | Settings → Labs → Serch chat and sidebar and General → Priority sidebar both default on | Verified in Web · [on and off](#january-chat-reviews)                                                  |
| [Folders and customization](#folders-and-customization)         | General → Project folders is optional. Edit a project or group, or choose Custom snooze | Verified in Web · [editors](#december-workspace)                                                       |
| [Choosing and moving chats](#choosing-and-moving-chats)         | New thread in…, conversation menu, title menu or drag an idle chat                      | Verified in Web · [moves](#january-navigation)                                                         |
| [Conversation and references](#conversation-and-references)     | Open Worked for, drag context into a draft, or open Details                             | Verified in Web · [chat](#january-chat-reviews)                                                        |
| [Activity and requests](#activity-and-requests)                 | Run work, receive a question or approval, or inspect a branch change                    | Verified in Web with simulated states · [pill states](#january-chat-reviews)                           |
| [Side chats and nested agents](#side-chats-and-nested-agents)   | Expand a waiting agent and open its name beside the parent                              | Verified in Web with simulated states · [two panes](#january-chat-reviews)                             |
| [Image comments and voice](#image-comments-and-voice)           | Select a saved image region or test an installed model in Voice settings                | Verified in Web with fixtures · [component states](#december-workspace)                                |
| [Memory and diagnostics](#memory-and-diagnostics)               | Automatic SQLite and browser preview changes, desktop renderer metrics                  | Released foundation · [follow-up checks](#verification-and-gaps)                                       |
| [Fork maintenance](#fork-maintenance)                           | Stable releases, compatibility, capture tooling and benchmarks                          | Implemented · [runbook](operations/fork-updates.md)                                                    |

### How to maintain this record

Use one entry per feature. Keep today's behavior first, followed by the dated decision that explains it, a way to reproduce it, the owning code and evidence. Update the row and entry together. Link commits or give the pending commit's unique subject until its SHA exists. Preserve the reason for a reversal, removal or replacement. A new capture can document a regression, so verify approval separately.

When a prototype changes, record what was approved and what was dropped. Keep captures and clips outside Git, and link only fictional examples. Use the strongest supported stage for each revision and surface. **Discussed** records an idea. **Prototyped** has an example. **Approved** records a decision. **Implemented** has code. **Verified** names the exercised flow, environment and gaps. **Released** identifies a published tag and the included fork source. A feature can have a released foundation and a newer unreleased revision. Skip stages without evidence.

## Product decisions

### Windows and updates

Serch Code can run beside official T3 Code without sharing profiles or switching update feeds. Packaged Windows uses its own user data and Chromium profile. Import is an explicit, backed-up copy from the Start menu. Follow the [import and rollback instructions](operations/fork-updates.md#optional-local-import) before using it. Check About and the sidebar Update control against the fork release feed.

- **Dec 24–25** · [4d7037e75f] allowed a local Windows build file-limit override. [e3e83861e7] introduced fork branding, installer, profile isolation, import, and verified Windows packaging. [ec06a9427e] initialized Actions on the default branch.
- **Dec 26–29** · [79e5f9c8d0] retained native upgrades on stable releases. [ae9222902b] preserved workflow permissions and reconciled ACP changes. [d3a1d08438] combined fork and upstream highlights in Update. [ba5d9355b5] hardened desktop isolation alongside the UI review tools.

Owners include [desktop environment](../apps/desktop/src/app/DesktopEnvironment.ts), [profile selection](../apps/desktop/src/app/DesktopUserData.ts), [importer](../apps/desktop/resources/Import-T3Code.ps1) and [release workflow](../.github/workflows/serch-windows.yml).

### Providers and model roles

A local `dsh` ACP instance uses the DeepSeek whale. In a compatible Antigravity session, select **Orchestrator** and choose Planner and Executor model and effort separately. The server checks the advertised choices and confirms the selection before sending work. Equal choices take a single path. Different choices preserve the original request across planning and execution. Gemini options and usage depend on the connected provider's catalog and data.

- **Dec 24–25** · [20efc04fc0] added the local mark and [8e3b57fcaf] replaced the artwork with the official mark. [e5fd7b0f66] added configurable roles, model traits and session tracking. [662b3f0d33] reconciled model selection and prompt tracking during the first sync.
- **Dec 26–Jan 2** · [79e5f9c8d0] and [ae9222902b] preserved prompt handoff across ACP command changes. [910acb886d] isolated Antigravity support. [9bb5642439] reconciled handoff and pricing. [937fdc1e88] exposed role controls in the refreshed composer. The [January review](#january-chat-reviews) uses fictional model data.

See the [local icon resolver](../apps/web/src/components/chat/CustomProviderIcons.tsx), [role selector](../apps/web/src/components/chat/AntigravityOrchestrator.tsx), [provider configuration](../apps/server/src/provider/acp/AntigravityOrchestrator.ts) and [handoff](../packages/provider-acp/src/server/modelHandoff.ts).

### Session costs and transcripts

Open Session usage to see input, cached input, output, cost, generation speed and turn detail where available. Compare two sessions independently. Use the thread menu to copy a known transcript path without copying the transcript. Preserve the distinction between provider-reported cost and an estimate based on model rates. Missing data cannot establish zero spend.

- **Dec 25** · [e5fd7b0f66] started per-session accounting including local DeepSeek. [d362ac9616] added pricing, linked provider sessions, transcript reading, caching, and copy actions across clients. [437d2314ad] consolidated calculation helpers.
- **Dec 28–Jan 1** · [b1840573eb] summarized usage in Details. [449d72a9a5] remembered disclosure choices. [896df92780] preserved preference compatibility and [9bb5642439] reconciled rates. The original mobile work predates the [current surface policy](#fork-maintenance).

See [session matching](../apps/server/src/usage/sessionUsageSources.ts), [pricing](../apps/server/src/usage/sessionUsagePricing.ts), [shared totals](../packages/shared/src/sessionUsage.ts) and [copy action](../apps/web/src/hooks/useCopyTranscriptPath.ts).

### Workspace and themes

Horizon and Horizon Planet offer light and dark palettes, planet artwork, Geist Mono and matching controls. New Web and Windows profiles start with Horizon Planet Dark. Preserve explicit theme choices. In Appearance → Interface, switch between flat and inset framing, then reset to the theme default. The two Horizon themes use edge-to-edge framing. Keep Thread details, Terminal and Right panel in that order so controls stay predictable across themes.

- **Dec 27–29** · [2aa3970cd0] introduced themes, typography, navigation, compact chat and Nitro adaptations. [4e4d06e5d6] brightened the dark planet rim and introduced live work marks. [78d385bbe0] added the local frame override and compact controls.
- **Jan 1** · [f62e9347c6] set the fresh-profile default after the [view comparison](#january-navigation). Use a clean fictional profile to test it, then reload a saved light choice.

See [theme selection](../apps/web/src/hooks/useTheme.ts), [frame override](../apps/web/src/hooks/useWorkspaceFlatFrame.ts), [Horizon styles](../apps/web/src/horizon.css) and [Nitro background](../apps/mobile-nitro/src/features/thread/HorizonPlanetBackground.tsx).

### Usage and context

Usage gives a quick quota check without leaving chat. Hover or focus on desktop, hold on touch, and click or tap for the full report. Check urgent windows first, reset dates, unavailable accounts, hidden email addresses and Escape. Keep the account count visible while scrolling. The approved gallery uses unobtrusive scrolling and fades only at edges with more content. The picker follows the provider being browsed and uses the selected provider on Favorites.

Thread details keeps the saved layout. The Context row groups count, limit and percentage above the meter, for example **250k / 1m 25%**. Reveal Compact on an eligible row and activate it once. Switching models should clear stale limits. Check reading order in RTL and reopen a thread to verify saved Session usage disclosures.

- **Dec 27–31** · [2aa3970cd0] introduced usage window dates. [78d385bbe0] added the preview and touch handling. [449d72a9a5] added inline compaction. [b5c195a0f8] and [ea9b1a79aa] added picker limits and corrected which provider drives them. [6452490358] isolated the count direction. [e8ddc67aa8] preserved counts during compatibility work.
- **Jan 2** · The combined review explicitly kept the existing Usage UI. The proposed Limits window alignment and reset action redesign was excluded. The shared thread settings in December's demo were only a fixture. Composer recovery notices remain separate from the full Usage report.

See [subscription preview](../apps/web/src/components/usage/SubscriptionLimitsPopover.tsx), [usage calculations](../packages/shared/src/usageLimits.ts) and [Details meter](../apps/web/src/components/chat/ThreadDetailsUsage.tsx).

### Priority sidebar

On Web and desktop, **Settings → Labs → Serch chat and sidebar** starts on and stays on this device. It controls the refreshed chat, requests, activity, group picker and priority layout. General → Priority sidebar can opt out of the layout independently. Turning Labs off preserves the saved priority choice and existing capabilities such as answering questions. Nitro has its own default-on Priority sidebar switch in Labs.

Use **Needs you → Working → Groups → Pinned → Idle** for populated sections. A request promotes its own thread, including a pending question. Other members stay in their group. When work ends the promoted chat returns to its ordinary place. Preserve a running member's group tint, falling back to project color when enabled. Check a selected row, an ungrouped row, a collapsed section and the attention count with the sidebar closed.

Keep titles first. Stack the status at the right above the existing provider mark. Both use centered 16 × 16 slots with a 14 × 14 provider glyph. Use the amber question, approval shield, working bars, dotted waiting circle and hollow idle mark. The hourglass was rejected. Preserve the title during an edit even if work starts.

- **Dec 27–28** · [2aa3970cd0] introduced priority and closed-sidebar attention. [72fd3c03ba] separated groups from standalone pins. [29e2fc69fd] distinguished idle and grouped approvals.
- **Dec 31–Jan 1** · [daf6f10c73] limited the waveform to startup after a performance regression. [d125c6945f] enabled colored groups and activity above folders. [bde61c284b] fixed interrupted title edits. [f62e9347c6] selected the grouped list by default. [976fc89fb7] restored sequential motion while active and visible, with offscreen pause and reduced-motion support. [82896da7cb] covered title edits and Working in both layouts.
- **Jan 2** · [937fdc1e88] added the default-on Labs switch, priority order, request metadata, tint preservation and centered marks. Compare [the same profile with Labs off and on](#january-chat-reviews).

See [Labs preference](../apps/web/src/hooks/useSerchChat.ts), [layout settings](../apps/web/src/components/sidebar/prioritySidebar.ts), [shared grouping](../packages/client-runtime/src/state/serchPriorityThreadList.ts), [status marks](../apps/web/src/components/sidebar/PriorityStatusIcon.tsx), [row layout](../apps/web/src/components/sidebar/SidebarThreadRow.tsx) and [Nitro rows](../apps/mobile-nitro/src/features/home/ThreadListRow.tsx).

### Folders and customization

For project-first navigation, turn off Priority sidebar and enable Project folders. Folders default off. The separate Needs you & Working above preference defaults on. A group can span projects. Fold it under one project without folding the other. Keep the open chat visible and count only the other hidden rows. Check the scope before pinning, snoozing or ungrouping via the menu or Shift+F10. Pending approvals must remain reachable.

Edit a project icon or edit a group to choose an icon, emoji or monogram. The search library scrolls independently of its footer and becomes a sheet on narrow screens. The wheel saves a swatch locally. Save applies the exact shade to that item on this device and the nearest named color elsewhere. Cancel leaves the item alone. Emoji keep their native colors. Custom snooze previews the return time from the same date or duration used on submission.

- **Dec 30–31** · The [dialog prototypes](#december-workspace) led to [5aa156c18f] for the shared editor and clock, [55d8df32eb] for emoji category search and [9b004566a6] for compiler-friendly saving. [8c3172a52b] added folders, scoped group actions, folding and lifting rows into drafts. [36bc306bfd] removed old heading parsers and the filled shield.
- **Jan 1** · [d125c6945f] and [f62e9347c6] superseded the initial two opt-in defaults. The project-first prototype remains useful for testing optional folders.

See [folder grouping](../packages/client-runtime/src/state/sidebarFolderGroups.ts), [editor](../apps/web/src/components/IconColorEditor.tsx) and [snooze dialog](../apps/web/src/components/CustomSnoozeDialog.tsx).

### Choosing and moving chats

- **Start a chat.** Choose a destination in New thread in… or the draft group picker. Most used ranks projects and groups together from successful starts. Older threads seed the estimate. A new group is created on first send, so abandoning a draft leaves no empty group.
- **Add to group.** Right-click the chat or use the title menu on touch. Search by name, select a row with its icon, count and recent thread, or type a new name. Arrow keys and Enter select. Escape cancels. Keep only **Cancel** and **Create group** in the footer. An existing membership offers Move to group. Keep these actions out of the top bar.
- **Move an existing chat.** Drag an idle chat to a project or group. More… opens search. A single valid destination can accept the drop directly. Keep targets still while hovering. Escape cancels and Undo restores the previous destination unless superseded. Verify the thread ID, messages and destination after reload. Project moves leave files in place.
- **Touch and keyboard.** The menu works without dragging. In folder interactions, hold still for 400 ms to lift, hover a folded target to open it or swipe for shortcuts. A drop into a draft references the chats without moving or sending them.

**Jan 1–2** · [f62e9347c6] introduced project moves. [79639e5735] added draft destinations and ranking. [f946d8bfa1] exposed existing-chat moves on narrow screens. [5c332355b0] added drag targets, search and Undo. [862f528ca6] and [18476ca939] stopped group and row movement during a drag. [937fdc1e88] refreshed the searchable dialog and footer. Compare [moves](#january-navigation) and [group creation](#january-chat-reviews).

See [draft selection](../apps/web/src/components/chat/DraftGroupPicker.tsx), [ranking](../apps/web/src/lib/newThreadUsage.ts), [group dialog](../apps/web/src/components/ThreadGroupDialog.tsx), [targets](../apps/web/src/components/sidebar/SidebarMoveTargets.tsx) and [project moves](../apps/web/src/hooks/useMoveThreadToProject.ts).

### Conversation and references

Keep the earlier main chat color and padding. Compact quotes and a folded **Worked for** summary let the answer lead. Expand the summary and a command to inspect the work in order. Details puts editor and checkout actions first, keeps useful machine and comparison controls, and summarizes relationships and usage.

Files read **blue**, conversations **purple**, and tools **orange**. Retain file-type and provider icon accents. Drag files, threads, tabs, pull requests or links into the active draft. A group drop adds distinct references. Check removal before sending. On desktop, Alt-drag an answer file to export it. Dropping context must leave the source in place.

**Dec 27–Jan 2** · [2aa3970cd0] introduced compact quotes and reference accents. [c94821d24d] restored provider colors. [b1840573eb] and [29e2fc69fd] streamlined Details and related activity. [27ecb72b0e] added draft drops and export. [8c3172a52b] extended sidebar drops. [9bb5642439] reconciled citations. [937fdc1e88] applied the [combined chat review](#january-chat-reviews).

See [Details](../apps/web/src/components/chat/ThreadDetailsPanel.tsx), [context dragging](../apps/web/src/components/chat/threadContextDrag.ts) and [chat rendering](../apps/web/src/components/ChatView.tsx).

### Activity and requests

Keep a centered, content-width capsule above the composer. Expanded details occupy their own rounded panel **8 px above** it. The single-line desktop target is at least **41 px** high, with **12 px** horizontal and **6 px** vertical padding. Center icons, labels, elapsed time and actions together. Narrow actions may wrap. The earlier joined rectangle and terminal tree obscured the primary action.

| Trigger                                          | Expected interaction                                                                                                                                                                           |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Running command, background work or goal         | Expand flat output, inspect elapsed time, Stop work or Clear the goal. Keep command text free of connector lines and repeated headings.                                                        |
| Multiple statuses                                | Show the highest priority item. Expand + more for eligible additional notices, work and goals. Keep send-blocking actions with their original controls.                                        |
| Changed branch or usage recovery                 | A branch mismatch can stand alone. Preserve notice and recovery actions and the existing Usage interface.                                                                                      |
| Question                                         | Open the question **outside the pill** above the answer field by default. Click, use the displayed shortcut or type an answer. Other activity can remain visible. The sidebar shows Needs you. |
| Approval                                         | Keep the shield and the action to open the approval. Inspecting a request never grants it. Check a narrow layout with secondary statuses.                                                      |
| Error, warning, unavailable environment or retry | Keep the full diagnostic and recovery controls accessible. Allow long warnings and Force stop to wrap.                                                                                         |
| Live or waiting work                             | Check that dots actually change while visible. Respect reduced motion and pause hidden animation.                                                                                              |

**Dec 27–Jan 2** · [2aa3970cd0] introduced the status display. [4e4d06e5d6] added motion. [76c6338109] brought goals, activity and collapsible requests above the composer. [937fdc1e88] applied the later [pill and question decisions](#january-chat-reviews). Earlier question-in-pill examples are superseded. The old presentation remains useful for checking the Labs opt-out.

See [priority rules](../packages/client-runtime/src/threadStatusPill.ts), [pill and recovery cards](../apps/web/src/components/chat/ThreadStatusPill.tsx), [question controls](../apps/web/src/components/chat/ComposerPendingUserInputPanel.tsx) and [animated dots](../apps/web/src/components/workDots.css).

### Side chats and nested agents

Open a child request, timeline link or related conversation beside the main chat to keep the parent in view. In **Waiting on subagents**, expand a chevron to inspect another level without opening a pane. Escape returns focus to that control. Choose a name to open the side conversation. Parent and child retain independent pills, centered in their own panes. Use equal row insets and a compact list up to 384 px wide. Preserve read-only restrictions on agent conversations.

**Dec 28–Jan 2** · [1dd78ad290] unified child approvals and questions with side-thread navigation including keyboard and middle-click routes. [27ecb72b0e] extended context dragging. [937fdc1e88] added nested disclosure and side-by-side activity. Check [both panes and the nested result](#january-chat-reviews).

See [open triggers](../apps/web/src/hooks/useSideThreadTrigger.ts), [pane routing](../apps/web/src/lib/sideChatPane.ts) and [agent details](../apps/web/src/components/chat/BackgroundWorkDetails.tsx).

### Image comments and voice

**Image feedback.** Select a region on a saved chat image or use Comment on image in the expanded view. Arrows move, Shift+arrow resizes and Enter focuses the comment. The image, original dimensions and coordinates join the reserved draft for review. A coordinate link reopens the matching attachment in the same thread even with duplicate filenames. If the source disappears, coordinates remain readable.

**Voice.** Confirm before discarding a recording of ten seconds or longer. On a capable server, test another installed model without changing the selected one. Older servers use the selected model. Retry or dismiss a failed download on its own row. Recoverable transfers may resume. Failed verification restarts the download.

**Dec 27–30** · [2aa3970cd0] introduced discard protection. [b5c195a0f8] added region comments and [ea9b1a79aa] fixed draft ownership. [4b162decb4] added isolated model tests and inline download recovery. [December evidence](#december-workspace) covers keyboard selection, missing sources, mocked adapter payloads and simulated failures.

See [region selection](../apps/web/src/components/chat/ImageRegionCommentOverlay.tsx), [coordinates](../packages/shared/src/imageRegionComment.ts), [discard guard](../packages/client-runtime/src/voice-input/recordingDiscard.ts), [model controls](../apps/web/src/components/settings/VoiceModelCard.tsx) and [model storage](../apps/server/src/speech/SpeechModelStore.ts).

## Memory and diagnostics

The goal was to release memory after bursts of work while keeping the next read fast and preserving diagnostic information.

- **Dec 26** · [953381328b] retired surplus SQLite readers after a minute of inactivity while retaining one ready reader. [111786e064] counted embedded frames running in separate processes so renderer totals reflect the actual workload.
- **Dec 27** · [10a996c30d] backported writer recovery with fresh savepoints and separate readiness replies. [a01d105e18] captured console text before creating Playwright handles. [ea58cddeff] observed network events without retaining dispatchers. Check recent requests and navigation errors on a busy preview, then check idle memory.
- **Dec 29–31** · [910acb886d] and [e8ddc67aa8] reconciled preview observation and diagnostics. [0a3f231ac3] fenced stale SQLite operations after worker replacement. Check interrupted reads, failed writes and recovery separately from idle retirement.

The local `local/ram-comparison-4cb8ca54cb` branch has three additional Dec 26 commits. `498af57905` synchronized a comparison baseline, `653ccd5b2d` adapted the macOS updater fixture to the configured app ID and `4cb8ca54cb` integrated reader retirement and renderer metrics for measurement. These are study revisions. Use the `custom` commits above for release attribution.

See [SQLite workers](../packages/shared/src/nodeSqliteClient.ts), [renderer history](../apps/desktop/src/telemetry/DesktopRendererHistory.ts) and [browser contexts](../apps/server/src/preview/ServerBrowserContexts.ts).

## Fork maintenance

Follow the [fork runbook](operations/fork-updates.md). Develop on `custom`. The `main` mirror follows upstream. Release integration tracks stable tags. A compatibility failure against unreleased work does not authorize a merge. Keep new fork UI on Web, desktop and thin Nitro adapters, with shared logic in the runtime or shared packages. Historical changes to the original mobile client predate this boundary.

| Date      | Decision and reason                                                                                                                                                                                                                                                                      | Fork commits                                                     |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Dec 25    | Early upstream integrations covered ACP, the sync through `5fd4c177f07`, OpenCode and startup fixes, thread cleanup and outbox behavior. The resulting base explains the later stable release recovery.                                                                                  | [662b3f0d33] [59f17b38bd] [f6bc778fa8] [7e8ea84d11]              |
| Dec 25    | Add [compatibility CI](../.github/workflows/serch-compatibility.yml) and a [pre-push check](../.vite-hooks/pre-push) to detect conflicts before release.                                                                                                                                 | [c96208bdd5] [52a250b9ab]                                        |
| Dec 26–27 | Keep Windows packaging and native updates compatible with stable tags. Match the macOS ShipIt fixture, use native preview paths and isolate Windows feed tests from Linux package checks.                                                                                                | [79e5f9c8d0] [ae9222902b] [b4f2a75e4a] [3435611c75] [378688c4bf] |
| Dec 27    | Permit mirror fast-forwards across workflow edits, run six-hour syncs and display published-source badges. Generated badges live separately on `release-status`.                                                                                                                         | [b800185010] [687d03d389]                                        |
| Dec 27–29 | Clarify supported clients, add the [design and capture workflow](../.agents/skills/serch-ui-design/SKILL.md), and preserve provider, preview and sidebar behavior across upstream changes.                                                                                               | [81a904e12c] [ba5d9355b5] [910acb886d]                           |
| Dec 31    | Add a [bounded Linux client benchmark runner](../scripts/metrics/web/docker/run-client-bench.ps1) on Windows so comparisons use the same image, resources and staging conditions.                                                                                                        | [ae05396c97]                                                     |
| Dec 31    | Separate branding, Nitro palettes and composer controls from upstream edits. Reject ambiguous Windows paths, trim legacy mobile implementation changes, align Nitro and sidebar types, reconcile usage imports, isolate boot recovery and preserve preview diagnostics and meter counts. | [0a3f231ac3] [5192deb431] [896df92780] [3ac3b7fd78] [e8ddc67aa8] |
| Jan 1     | Explain Windows installation and sidebar changes in the README. Keep citations, voice, rates and handoff compatible with upstream.                                                                                                                                                       | [426e2ed9b2] [9bb5642439]                                        |

## Windows releases

Dates are UTC. Follow the tag for the published assets and the build link for the packaged tree. The first release used the fork commit directly. The four recovery releases projected the fork delta from `89559876e0` onto [upstream v0.1.18](https://github.com/pingdotgg/t3code/releases/tag/v0.1.18). Their version prefix lets an existing 0.1.18 install update through the native control. See [release numbering](operations/fork-updates.md#update-message).

| Published  | Windows x64 tag                                                                                | Fork through | Build        | What the record establishes                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------- | ------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-25 | [v0.1.17](https://github.com/SergioDevUni/serch-code/releases/tag/v0.1.17)                     | [ec06a9427e] | [ec06a9427e] | First unsigned fork installer, upstream `7d83e0cad9`, isolated Windows app and provider work.                                        |
| 2026-12-26 | [v0.1.19-serch.0.1](https://github.com/SergioDevUni/serch-code/releases/tag/v0.1.19-serch.0.1) | [79e5f9c8d0] | [4c23f5006f] | First stable projection. The build commit identifies the fork source. The release text gives no feature breakdown.                   |
| 2026-12-26 | [v0.1.19-serch.0.2](https://github.com/SergioDevUni/serch-code/releases/tag/v0.1.19-serch.0.2) | [ae9222902b] | [870eae784d] | Notes confirm session costs, transcript shortcuts, native updates and model handoff. Copilot and tray highlights came from upstream. |
| 2026-12-27 | [v0.1.19-serch.0.3](https://github.com/SergioDevUni/serch-code/releases/tag/v0.1.19-serch.0.3) | [111786e064] | [ed598afbcd] | Idle reader retirement and embedded-frame memory diagnostics.                                                                        |
| 2026-12-27 | [v0.1.19-serch.0.4](https://github.com/SergioDevUni/serch-code/releases/tag/v0.1.19-serch.0.4) | [3435611c75] | [1a006f36f1] | Writer recovery and reduced memory retention in console and network previews.                                                        |

## Feature archives

The links in this section open local evidence under `C:\dev\serch-features\` on the capture machine. If a viewer blocks `file:` links, open the named folder there and use `index.html` unless another file is shown. Each dated folder is a separate review. Consult its `HANDOFF.md` where present. Captures use fictional data. A recorded interaction cannot confirm a live provider or a published build.

### December workspace

**2026-12-29** · [serch-ui-overhaul tracker](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/TRACKER.md) ties the six phases to their implementations. The [original gallery](file:///C:/temp/serch-better-t3-review/index.html) and [handoff](file:///C:/temp/serch-better-t3-review/UI-UX-HANDOFF.md) preserve the initial feedback. The [earlier backup](file:///C:/temp/serch-review-archive-20261229-1346/Serch-Code-UI-UX-handoff-2026-12-29.zip) preserves the December design work.

| Phase                             | Design decision                                                                                                                                                                                                                                                       | App evidence                                                                                                                                                                                                                     |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 · Frame and Usage               | [Flat controls and quota preview](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-1-preview/index.html)                                                                                                                                              | [18 workspace pairs](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-1/index.html) and [Usage](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-1/usage.html)                                   |
| 2, 4, 5 · Details, chat and voice | [Rejected comparison](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/PHASE-2-4-5-REVIEW.md) mixed layouts and states. [Approved revision](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/prototype/index.html) kept the workspace consistent. | [54 workspace pairs](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/implementation-245/index.html) and [component states](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/implementation-245/states.html) |
| 3 · Icons and snooze              | [Editor and clock](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-3-preview/index.html)                                                                                                                                                             | [Workspace](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-3/index.html) and [dialogs](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-3/states.html)                                         |
| 6 · Folders and groups            | [Folder actions and drag](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-6-preview/index.html)                                                                                                                                                      | [Replay comparison](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-6/index.html) and [performance notes](file:///C:/dev/serch-features/2026-12-29-serch-ui-overhaul/phase-6/HANDOFF.md)                        |

- **Dec 29** · [sidebar-priority-groups-morph](file:///C:/dev/serch-features/2026-12-29-sidebar-priority-groups-morph/HANDOFF.md) documents the motion study made from captured UI. Treat the animation as presentation material.
- **Dec 30** · [mobile-gallery](file:///C:/dev/serch-features/2026-12-30-mobile-gallery/index.html) covers the six proposed views at narrow widths. [project-icon-editor](file:///C:/dev/serch-features/2026-12-30-project-icon-editor/index.html) and [dialog-layout](file:///C:/dev/serch-features/2026-12-30-dialog-layout/index.html) refine palettes, footer placement and the snooze clock. These are gallery studies.
- **Dec 31** · [context-count](file:///C:/dev/serch-features/2026-12-31-context-count/index.html) shows the implemented token count and percentage with a simulated session.

### January navigation

All six folders below are dated **2027-01-01**.

| Archive                                                                                                  | What to check                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [view-choices](file:///C:/dev/serch-features/2027-01-01-view-choices/before/A-planet.png)                | Baseline stills in `before/` compare A through D and the theme choices. No root viewer.                                                                                         |
| [projects-and-groups](file:///C:/dev/serch-features/2027-01-01-projects-and-groups/prototype/index.html) | Option C prototype. Preserve as an alternative considered during review.                                                                                                        |
| [option-a-planet](file:///C:/dev/serch-features/2027-01-01-option-a-planet/index.html)                   | Chosen default, visible activity, retained theme settings and project moves.                                                                                                    |
| [new-thread-group-picker](file:///C:/dev/serch-features/2027-01-01-new-thread-group-picker/index.html)   | New draft, most used destinations, selected and filtered groups. [Earlier move study](file:///C:/dev/serch-features/2027-01-01-new-thread-group-picker/move-review/index.html). |
| [chat-moves-touch](file:///C:/dev/serch-features/2027-01-01-chat-moves-touch/index.html)                 | Existing-chat title menu, 320–640 px responsive checks and persistence.                                                                                                         |
| [sidebar-drag-preview](file:///C:/dev/serch-features/2027-01-01-sidebar-drag-preview/index.html)         | Project and group targets, search, cancellation, stale Undo guard and reload.                                                                                                   |

### January chat reviews

All ten folders below are dated **2027-01-02**. Start with **fork-chat** for the current switch and **combined-review** for design intent. Use the earlier captures to understand the progression.

| Archive                                                                                    | Evidence and decision                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [fork-chat](file:///C:/dev/serch-features/2027-01-02-fork-chat/index.html)                 | Latest Web comparison in the same profile. Check [Labs](file:///C:/dev/serch-features/2027-01-02-fork-chat/after/labs.png), [Working](file:///C:/dev/serch-features/2027-01-02-fork-chat/after/working.png), [question](file:///C:/dev/serch-features/2027-01-02-fork-chat/after/question.png), [both panes](file:///C:/dev/serch-features/2027-01-02-fork-chat/after/nested.png) and [roles](file:///C:/dev/serch-features/2027-01-02-fork-chat/after/gemini.png). |
| [sidebar-priority](file:///C:/dev/serch-features/2027-01-02-sidebar-priority/index.html)   | Proposed request metadata, tint precedence, row promotion and alignment. The final order is in fork-chat.                                                                                                                                                                                                                                                                                                                                                           |
| [chat-implemented](file:///C:/dev/serch-features/2027-01-02-chat-implemented/index.html)   | App component captures and clips after implementation. Two detail crops came from the approved archive.                                                                                                                                                                                                                                                                                                                                                             |
| [combined-review](file:///C:/dev/serch-features/2027-01-02-combined-review/index.html)     | Approved synthesis of the earlier reviews, excluding a Usage redesign. Some reference styling was illustrative.                                                                                                                                                                                                                                                                                                                                                     |
| [pill-states](file:///C:/dev/serch-features/2027-01-02-pill-states/index.html)             | 61 comparisons including narrow layouts, questions outside the capsule, multiple statuses and action wrapping.                                                                                                                                                                                                                                                                                                                                                      |
| [nested-pill](file:///C:/dev/serch-features/2027-01-02-nested-pill/index.html)             | Independent panes, nested disclosure and Escape, centered rows and the two footer actions.                                                                                                                                                                                                                                                                                                                                                                          |
| [pill-and-groups](file:///C:/dev/serch-features/2027-01-02-pill-and-groups/index.html)     | Flat simulated terminal output, opening an approval without granting it, agent navigation and group dispatch.                                                                                                                                                                                                                                                                                                                                                       |
| [chat-polish](file:///C:/dev/serch-features/2027-01-02-chat-polish/index.html)             | Earlier chat colors and padding, original icons, [activity spacing and motion](file:///C:/dev/serch-features/2027-01-02-chat-polish/activity.html). The joined rectangle was superseded.                                                                                                                                                                                                                                                                            |
| [chat-interactions](file:///C:/dev/serch-features/2027-01-02-chat-interactions/index.html) | Web baseline at [82896da7cb] plus [interactive demo](file:///C:/dev/serch-features/2027-01-02-chat-interactions/preview/try.html) for side chats, dragging, work history and Gemini.                                                                                                                                                                                                                                                                                |
| [visibility-review](file:///C:/dev/serch-features/2027-01-02-visibility-review/index.html) | Initial current-versus-expected audit across eight surfaces. Target images document the request.                                                                                                                                                                                                                                                                                                                                                                    |

## Verification and gaps

- **Coverage through [937fdc1e88]** · 70 fork commits in `upstream/main..custom` at upstream `884faa9ac214`, including the four historical merges and Actions initialization. The local study has three additional commits. The archive index covers 22 dated folders. Generated release badges and upstream-only work are outside that range.
- **App evidence** · The December tracker records five instrumented timing regressions and a heap warning. A focused trace did not reproduce the slower paints. Keep that limitation visible when evaluating later waveform changes. The January implemented-chat handoff records 132 focused tests. The later fork pass recorded 1,923 passing tests and 28 skipped in its changed-file run. These results apply to those revisions.
- **Surface limits** · Browser captures include responsive Chromium, Replay and controlled fixtures. The January capture pass did not exercise a native Electron binary, a physical device or live provider roles. Voice fixtures do not verify a real microphone. No fresh app run is implied by this historical review.
- **Integration** · The [Jan 2 compatibility run](https://github.com/SergioDevUni/serch-code/actions/runs/53343607946) failed with 30 unresolved paths after catalog handling. A direct merge simulation at upstream `884faa9ac214` reported 40 conflicts before that handling. The documentation update reproduced the same conflict set as the unchanged fork. The historical push exception applied only to that push. Follow the [current checks](operations/fork-updates.md#local-check) for the next candidate.

[937fdc1e88]: https://github.com/SergioDevUni/serch-code/commit/937fdc1e88e0f141914dcffba1c886379c10e073
[3435611c75]: https://github.com/SergioDevUni/serch-code/commit/3435611c757ffcb0f045d8a0ab2d06cd48b4cd33
[4d7037e75f]: https://github.com/SergioDevUni/serch-code/commit/4d7037e75fd345563e4239ca50c6397add20424d
[e3e83861e7]: https://github.com/SergioDevUni/serch-code/commit/e3e83861e79b27f02dd0b0ab67c95bb5dcb75072
[ec06a9427e]: https://github.com/SergioDevUni/serch-code/commit/ec06a9427e55f2d4dd536e039e7831a165527eb1
[79e5f9c8d0]: https://github.com/SergioDevUni/serch-code/commit/79e5f9c8d046df084989d7ef7aa378c2684eb6b2
[ae9222902b]: https://github.com/SergioDevUni/serch-code/commit/ae9222902b44db943c87d3494801d3ea5eb2cbed
[d3a1d08438]: https://github.com/SergioDevUni/serch-code/commit/d3a1d084389a1168344642099a91e1eb8c05289a
[ba5d9355b5]: https://github.com/SergioDevUni/serch-code/commit/ba5d9355b527038db60f6cbfe88d055385e6f0aa
[20efc04fc0]: https://github.com/SergioDevUni/serch-code/commit/20efc04fc0658060b1d5281800a423875d96820f
[8e3b57fcaf]: https://github.com/SergioDevUni/serch-code/commit/8e3b57fcaf50f7c8ba2636c219dc98e074272a5f
[e5fd7b0f66]: https://github.com/SergioDevUni/serch-code/commit/e5fd7b0f66c5f36ac86d26241b3e9b4ac45c2962
[662b3f0d33]: https://github.com/SergioDevUni/serch-code/commit/662b3f0d3385a53e06dad2521f87a9dc60ef3065
[910acb886d]: https://github.com/SergioDevUni/serch-code/commit/910acb886d2653506fc2ba998b91acb53ec525c4
[9bb5642439]: https://github.com/SergioDevUni/serch-code/commit/9bb564243911cc15199d11dad739fb1822f8096f
[d362ac9616]: https://github.com/SergioDevUni/serch-code/commit/d362ac9616d392809efa01805ae0282a08d1754d
[437d2314ad]: https://github.com/SergioDevUni/serch-code/commit/437d2314ad538a0b519a4cafe77e7cc2d0bf9a19
[b1840573eb]: https://github.com/SergioDevUni/serch-code/commit/b1840573eb9be6ade8f9bf4d0c9410ff9a92e1e9
[449d72a9a5]: https://github.com/SergioDevUni/serch-code/commit/449d72a9a5e935fc86f558c0bd70ac016ba1d789
[896df92780]: https://github.com/SergioDevUni/serch-code/commit/896df927805a32abcad896fc866942d833a60899
[2aa3970cd0]: https://github.com/SergioDevUni/serch-code/commit/2aa3970cd0184cc5793cddc5704fb72001efb5ed
[4e4d06e5d6]: https://github.com/SergioDevUni/serch-code/commit/4e4d06e5d66019c0c81c31a4e8d1bb2a6b345b62
[78d385bbe0]: https://github.com/SergioDevUni/serch-code/commit/78d385bbe0725711202f70d6b6576c4d3f4cab1a
[f62e9347c6]: https://github.com/SergioDevUni/serch-code/commit/f62e9347c6cf114cf694422a9128e6fc4271b9ab
[b5c195a0f8]: https://github.com/SergioDevUni/serch-code/commit/b5c195a0f8f379465f629354c785592e98225bfb
[ea9b1a79aa]: https://github.com/SergioDevUni/serch-code/commit/ea9b1a79aa4d677bcb16da362c5f9126f008eab8
[6452490358]: https://github.com/SergioDevUni/serch-code/commit/64524903585e2ecd9bddc088cf1979589d96d42b
[e8ddc67aa8]: https://github.com/SergioDevUni/serch-code/commit/e8ddc67aa8ec4b8c52af2a68f4f9a6f32488df83
[72fd3c03ba]: https://github.com/SergioDevUni/serch-code/commit/72fd3c03bad33f9011b0d27b2e34af2014e9a74b
[29e2fc69fd]: https://github.com/SergioDevUni/serch-code/commit/29e2fc69fd5fe45e0cd1f4ffc03982facd848ef4
[daf6f10c73]: https://github.com/SergioDevUni/serch-code/commit/daf6f10c73a4a1b4876216a06a814e8ebc17835c
[d125c6945f]: https://github.com/SergioDevUni/serch-code/commit/d125c6945fb5a0d8096d58395cae20e408cf2703
[bde61c284b]: https://github.com/SergioDevUni/serch-code/commit/bde61c284bb619ead2f59e033f723771967b8e66
[976fc89fb7]: https://github.com/SergioDevUni/serch-code/commit/976fc89fb701a2a639b78c58f23e559e7df4a9a9
[82896da7cb]: https://github.com/SergioDevUni/serch-code/commit/82896da7cbf14fbee04d82571570f94234b4eda9
[5aa156c18f]: https://github.com/SergioDevUni/serch-code/commit/5aa156c18f78dfa7d35ca0efd0a1bf9f0ea2dac9
[55d8df32eb]: https://github.com/SergioDevUni/serch-code/commit/55d8df32eb1b2d96dec2d3cf480de6e64bd9a60a
[9b004566a6]: https://github.com/SergioDevUni/serch-code/commit/9b004566a6676e7144f3aba70962f6eab7c40505
[8c3172a52b]: https://github.com/SergioDevUni/serch-code/commit/8c3172a52bb32761522d56a3b8bbfb1e67541e0e
[36bc306bfd]: https://github.com/SergioDevUni/serch-code/commit/36bc306bfd03ee0d7af20ec19a3bfa9c84bddbc9
[79639e5735]: https://github.com/SergioDevUni/serch-code/commit/79639e573573ee7c6d1a83e3410394f3a5141c6d
[f946d8bfa1]: https://github.com/SergioDevUni/serch-code/commit/f946d8bfa1cd9511c9520f87d6912288941aeab9
[5c332355b0]: https://github.com/SergioDevUni/serch-code/commit/5c332355b01c6f3a1ecbc6de83ccff39aff796a0
[862f528ca6]: https://github.com/SergioDevUni/serch-code/commit/862f528ca67de61a26fe1661de4f5b228b12b750
[18476ca939]: https://github.com/SergioDevUni/serch-code/commit/18476ca939d398f97b9f56332897ccf1377a073b
[c94821d24d]: https://github.com/SergioDevUni/serch-code/commit/c94821d24da8af1e82e5c4ff883e10629316b996
[27ecb72b0e]: https://github.com/SergioDevUni/serch-code/commit/27ecb72b0ebfc187b96f9fe04fa4dfdd2fabf390
[76c6338109]: https://github.com/SergioDevUni/serch-code/commit/76c63381094344aa8af81fc6b2210c3781ab56e9
[1dd78ad290]: https://github.com/SergioDevUni/serch-code/commit/1dd78ad290bab6f9ee3bc50241e6739aa44e88b4
[4b162decb4]: https://github.com/SergioDevUni/serch-code/commit/4b162decb40075b05985a209a8c22bcc078ddd92
[953381328b]: https://github.com/SergioDevUni/serch-code/commit/953381328b3806b2f9905c53f6a76990d0f73263
[111786e064]: https://github.com/SergioDevUni/serch-code/commit/111786e064be2a90d22c9350445247816147537d
[10a996c30d]: https://github.com/SergioDevUni/serch-code/commit/10a996c30d9963b577b1914f11901783f25f91cd
[a01d105e18]: https://github.com/SergioDevUni/serch-code/commit/a01d105e1892a6083f2ffde92e4d29f6fdbe1040
[ea58cddeff]: https://github.com/SergioDevUni/serch-code/commit/ea58cddeff5c4a48436cd9296c774828d873477f
[0a3f231ac3]: https://github.com/SergioDevUni/serch-code/commit/0a3f231ac3db530c388632dfae6bc1c793af831d
[59f17b38bd]: https://github.com/SergioDevUni/serch-code/commit/59f17b38bd50f7230b604b48cc82620c00bbe1f2
[f6bc778fa8]: https://github.com/SergioDevUni/serch-code/commit/f6bc778fa84ad6ae145ade5d8752df1cbabf6743
[7e8ea84d11]: https://github.com/SergioDevUni/serch-code/commit/7e8ea84d110f847dfb45adb31f7f6d2b1cc8ecc3
[c96208bdd5]: https://github.com/SergioDevUni/serch-code/commit/c96208bdd52a715e1691d2ac90616928f054c16a
[52a250b9ab]: https://github.com/SergioDevUni/serch-code/commit/52a250b9ab9676ae60a0d9eba282dd6a815a064e
[b4f2a75e4a]: https://github.com/SergioDevUni/serch-code/commit/b4f2a75e4aab03f50b480ba0e90868b1a8e4b177
[378688c4bf]: https://github.com/SergioDevUni/serch-code/commit/378688c4bf1103d33cc6c51ad2bca62ce598ce7c
[b800185010]: https://github.com/SergioDevUni/serch-code/commit/b800185010e10b97c33b5b6c4eda2e539e32f40f
[687d03d389]: https://github.com/SergioDevUni/serch-code/commit/687d03d3895466a3e4669d0c3807707fdde5692d
[81a904e12c]: https://github.com/SergioDevUni/serch-code/commit/81a904e12c27fd194151da571098d6a671a16c9c
[ae05396c97]: https://github.com/SergioDevUni/serch-code/commit/ae05396c97d9732763a3298003347c430cd2d1e0
[5192deb431]: https://github.com/SergioDevUni/serch-code/commit/5192deb431296ac735d2a8614df358dbc86028c6
[3ac3b7fd78]: https://github.com/SergioDevUni/serch-code/commit/3ac3b7fd784ee1e22096b4f3ad3914e61699d0c1
[426e2ed9b2]: https://github.com/SergioDevUni/serch-code/commit/426e2ed9b2eaf7f5e912fddd8c769c18b1e65894
[4c23f5006f]: https://github.com/SergioDevUni/serch-code/commit/4c23f5006fe01ded4965dc672ba6ec9c19ef6fe6
[870eae784d]: https://github.com/SergioDevUni/serch-code/commit/870eae784d93be4334948696f2e19628ab59b41b
[ed598afbcd]: https://github.com/SergioDevUni/serch-code/commit/ed598afbcd96653fe255e2d90809d3a94c6f99b9
[1a006f36f1]: https://github.com/SergioDevUni/serch-code/commit/1a006f36f1b234565128e364dac1c6a4fabbbe20
