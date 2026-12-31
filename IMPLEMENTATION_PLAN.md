# Discord Voice Widget: research and implementation plan

Research date: 2026-11-23. This is a plan, not an implemented or live-tested plugin.

Implementation follow-up: a local prototype is now available in `dist\DiscordVoiceWidget.plugin.js`. See [README.md](README.md) for installation, the implemented subset, and the remaining native Discord compatibility checks. The research below is preserved as the original plan; it is not a claim that the live acceptance matrix has passed.

## Recommendation

Build a BetterDiscord plugin that reads Discord's existing voice stores and renders a small, separately styled desktop popout through Discord's own popout infrastructure.

This is technically plausible: a recently updated BetterDiscord plugin, MiniChat, already uses that infrastructure for a separate, always-on-top window. However, that is evidence of an approach, not proof it will work on the user's installed Discord build. Make the popout and live-state compatibility spike the first implementation milestone.

Do not begin with a separate application, localhost server, bot, or custom Discord API connection. None is needed for the proposed plugin-only design. Keep all Discord data access in the plugin; the window receives only the widget's normalized state.

## Target and evidence limits

- The supplied repository is BetterDiscord, a Discord client modification, not a particular Discord client version.
- The latest published BetterDiscord release at research time is **v1.14.5**, published 2026-11-04. Its tag resolves to `13d89eb9a107ce64c86822f747af182c38c3b56a`. Use this as the initial baseline. [S1]
- The repository's default branch is `development`. The inspected head is `033d4cb1f6bb411130fa6f6271cd360d780e9624`. It is not the same target as the published release. [S2]
- The release notes explicitly mention an upcoming Rspack change. Use BetterDiscord's supported module-discovery API rather than assuming a particular bundler runtime. [S1, S3]
- No installed Discord version, release channel, Electron version, BetterDiscord version, or live store behavior was inspected. Compatibility with the installed client remains an implementation gate.
- Initial platform assumption: Windows desktop. Do not promise other platforms without testing.

## What the research establishes

| Question | Finding | Confidence |
| --- | --- | --- |
| Can a plugin access Discord voice data? | `BdApi.Webpack.getStore()` exposes Discord's internal stores. The reference lists mute, speaking, voice membership, RTC, user, and channel stores. | Documented API; store shapes and semantics still need live verification. [S3, S4] |
| Can it open a separate window? | MiniChat uses discovered popout actions, a popout component, and `PopoutWindowStore` to open a desktop popout and set always-on-top behavior. | Recent third-party prior art, not a supported BetterDiscord window API. [S5] |
| Does BetterDiscord have a floating-window helper? | v1.14.5 source contains `BdApi.UI.openFloatingWindow()`, but its manager mounts into the current document. It is an in-client floating panel, not an OS desktop widget. | Verified in release source; the generated UI reference omits this helper. [S6] |
| Can plugins simply construct `BrowserWindow`? | The inspected Electron bridge exposes IPC, shell, and web utilities, not a general `BrowserWindow` constructor. BetterDiscord's private window IPC accepts HTTP(S), enforces isolation/sandbox settings, strips preload, and does not return a controllable window handle. | Verified in release source. This is not a suitable supported widget interface. [S7] |
| Can it show hardware microphone truth? | Discord exposes some hardware/input indicators, but they are not proof of OS-wide microphone state or every device's physical mute switch. | Explicit product limitation. [S4] |

### Window strategy

**Primary: Discord-managed desktop popout.**

Resolve the internal popout action module and popout wrapper through `BdApi.Webpack`. Use a plugin-specific window key, such as `DISCORD_VOICE_WIDGET`. Pass the widget component through the popout wrapper, following the general integration pattern demonstrated by MiniChat, without copying its code or chat-specific patches.

The widget component should retain access to plugin-owned state through its render callback/closures. Do not assume a fresh child renderer automatically has `BdApi`, Discord stores, Node.js, or the parent's JavaScript globals. Confirm the rendering mechanism in the spike.

Keep all unstable discovery and argument shapes inside a `DiscordPopoutHost` adapter. Candidate discovery signals observed in prior art include `POPOUT_WINDOW_OPEN`, `POPOUT_WINDOW_CLOSE`, `POPOUT_WINDOW_SET_ALWAYS_ON_TOP`, and the wrapper's `guestWindow`/`windowKey` references. These are discovery hints, not guaranteed public contracts. Cache validated results rather than repeatedly scanning.

**Degraded mode: an explicitly labeled in-Discord panel.**

If desktop popout discovery fails, show a clear compatibility error and offer an in-client panel using the same view model. Feature-detect `openFloatingWindow` before using it. Never silently present this as a working desktop widget.

**Separate companion: only if the spike proves it necessary.**

Consider a small, independently installed desktop companion only if required native capabilities cannot be achieved through Discord's popouts. Examples include reliable click-through, unusual transparency requirements, or independent process lifetime. This would add packaging and an authenticated, strictly limited local data bridge. It is a different architecture, not part of the initial implementation. Never weaken Discord/Electron security settings to force the plugin-only route.

## Proposed first release

A read-only desktop widget with:

- A prominent microphone icon and explicit status text.
- Speaking, idle/unmuted, self-muted, server-muted, deafened, and disconnected states.
- Connecting/reconnecting, stage suppression, and unavailable/unknown states where the client exposes reliable evidence.
- Current voice channel and server, or a suitable DM/group-call label.
- Participant count and a small participant list with speaking/mute indicators.
- Pin/always-on-top toggle, close button, compact/expanded layouts, and saved appearance preferences.
- An Open Widget button in the plugin settings; no fragile Discord-toolbar patch required for the first release.

Optional follow-on information: verified input-device label, camera/screenshare indicators, connection latency/quality, and elapsed connection time.

Explicitly out of scope initially: mute/deafen/disconnect controls, raw microphone recording, waveform/audio meters, transcription, OBS/browser-source integration, remote access, arbitrary access to Discord data, and exclusive-fullscreen game overlays.

The widget runs while Discord and the plugin run. A separate popout is not an independent application that survives Discord quitting. Always-on-top also does not guarantee visibility over exclusive-fullscreen applications.

## Data access and state design

### Candidate stores

The official reference lists the following methods, but generally does not specify their arguments, units, return shapes, or all edge-case semantics. Verify those in the installed client before implementing adapters. [S4]

| Data | Candidate sources | Verification requirement |
| --- | --- | --- |
| Current account | `UserStore.getCurrentUser()` | Handle startup, logout, and account switching. |
| Current client's voice channel | `VoiceStateStore.getCurrentClientVoiceChannelId()`; `RTCConnectionStore.getChannelId()` | Prefer current-client context, not another device's voice session. Compare with `SelectedChannelStore.getVoiceChannelId()` where needed; never use the selected text channel as call identity. |
| Local mute/deafen | `MediaEngineStore.isSelfMute()`, `isSelfDeaf()`, `isMute()`, `isDeaf()` | Establish the distinction between local preference and effective state; do not assume these methods are interchangeable. |
| Temporary/hardware mute | `isSelfMutedTemporarily()`, `isHardwareMute()` | Optional capabilities; unknown must not become false. |
| Server mute/deafen and stage suppression | Current user's record from `VoiceStateStore` | Confirm property names, record shape, and DM/stage differences. |
| Speaking | `SpeakingStore.isCurrentUserSpeaking()` or `isSpeaking()` for the verified local session; participant speaking via verified IDs | Check user/session arguments and scope. Detect voice activity, not just soundshare or priority-speaker status. |
| Participants | `VoiceStateStore.getVoiceStatesForChannel()` plus user/member stores | Normalize the actual collection shape, include the local user consistently, and count only the active call/channel. |
| Labels | `ChannelStore`, `GuildStore`, `UserStore`; optional `GuildMemberStore` | Handle DM/group calls, uncached records, and unavailable names without inventing values. |
| Connection | `RTCConnectionStore.getState()`, `isConnected()`, `isDisconnected()` | Map actual enum values; distinguish a selected/joining channel from a connected transport. |
| Optional metrics | `getLastPing()`, `getAveragePing()`, `getDuration()` | Verify units, no-data sentinels, reset behavior, and reconnect semantics before display. |
| Optional input diagnostics | Media-engine input methods and `AVErrorStore` | Verify error types. No speaking activity alone does not establish a broken microphone or denied permission. |

### Normalized view model

Separate source facts from presentation:

- `availability`: initializing, ready, unsupported, or error.
- `connection`: disconnected, connecting, connected, reconnecting, or unknown.
- Current account ID and current-client call identity, held only in memory.
- Independent microphone flags: self mute, server mute, temporary mute, reported hardware mute, stage suppression, self/server deafen, and speaking.
- Capability/availability information for each optional fact. Unknown values remain unknown; a missing store must never produce a healthy-looking "Mic live" indicator.
- Channel/server/call labels and participant records containing only fields displayed by the widget.
- Optional metrics with explicit units and availability.

**Label rule:** use "Unmuted" or "Mic enabled in Discord", not "Mic live". Speaking means Discord reports voice activity; it does not prove that other participants received audio.

Keep independent badges for coexisting conditions. For the primary microphone label, apply this proposed precedence:

1. Required data unavailable or errored: "Status unavailable".
2. No active voice connection: "Not in a call", "Connecting", or "Reconnecting", as established by transport state.
3. Confirmed transmission blockers: identify server mute, stage suppression, reported hardware mute, self mute, or temporary mute; preserve all confirmed reasons in details.
4. Effective deafen: show "Deafened" and derive microphone blocking only from verified effective mute behavior.
5. Verified speaking: "Speaking".
6. Verified unmuted and not speaking: "Unmuted".

If connection is known but a required microphone fact is unknown, show the connection information and an unavailable microphone status. Never interpret a missing value as permission to show "Unmuted".

### Updates and lifecycle

- Discover and validate modules at startup; allow bounded, cancellable waits for lazy modules.
- Prefer store change subscriptions through validated `addChangeListener`/`removeChangeListener` contracts. Store changes are preferable to guessed dispatcher payloads or DOM scraping.
- Re-read a coherent snapshot after related changes; defer/coalesce reads where necessary to avoid Flux dispatch reentrancy. Publish only changed normalized state.
- Keep speaking changes responsive. If visual smoothing is needed, apply a short falling-edge delay only; mute, disconnect, account changes, and errors clear speaking immediately.
- Do not rely solely on animation frames: test update delivery while the main Discord window is minimized or occluded.
- Use a low-frequency timer only for displayed elapsed time or a proven metrics requirement, not continuous module discovery or broad polling.
- On logout/account change, discard old call data before rendering the new account.
- On plugin stop, cancel discovery, remove subscriptions/timers/patches, close owned windows, remove injected styles, and release React roots/listeners.
- Make stop and repeated open/close operations safe. A user-closed popout must not leave the host thinking it is still open.

## Widget presentation

Suggested default: an opaque, dark, compact card around 320 x 150 logical pixels, expandable for participants. Final minimum size depends on what the native popout permits.

Layout: narrow draggable header with call name, pin, and close; large microphone/status row; secondary connection/channel information; optional expandable participant section.

Use plugin-owned CSS classes and design tokens, injected into the popout's actual `ownerDocument`. Do not assume styles added to the main Discord document apply to a second document. Prefer self-contained styling over copying all Discord or BetterDiscord theme CSS.

Use icon shape and text as well as color: green speaking, neutral unmuted, red muted, amber connecting or suppressed. Respect reduced motion, maintain contrast, and avoid announcing every speaking transition through a screen reader. Make pin, close, and expansion controls keyboard accessible and exclude them from the draggable region.

Appearance settings: compact/expanded mode, scale, dark/light/system palette, participant visibility, and pin preference. Persist only settings and validated window geometry through `BdApi.Data`; do not persist call history or participant data. Restore bounds only when supported and recover from off-screen positions after monitor changes. Provide Reset Window Position.

## Proposed implementation structure

This workspace was empty when inspected; there is no existing application or tooling to preserve.

```text
src\
  index.ts                     Plugin lifecycle and settings entry point
  discord\
    resolveCapabilities.ts     Cached, validated store/module discovery
    voiceAdapter.ts            Live store reads and subscriptions
    popoutAdapter.ts           Unstable desktop-window integration
  state\
    model.ts                   Explicit source facts and capability types
    deriveVoiceState.ts        Pure normalization and presentation rules
    voiceController.ts         Subscription ownership and snapshot publication
  ui\
    Widget.tsx                 Plugin-owned view and participant section
    Settings.tsx               Settings and diagnostic actions
    widget.css                 Self-contained styles
  window\
    WidgetHost.ts              One-window lifecycle and document styling
tests\
  deriveVoiceState.test.ts      State transitions and precedence
  voiceController.test.ts       Subscriptions, errors, account reset, disposal
  widgetHost.test.ts            Host lifecycle and failure paths
dist\
  DiscordVoiceWidget.plugin.js  Readable, single-file installation artifact
```

Use TypeScript with strict checks and Discord's React exposed by `BdApi`; do not bundle a second React runtime. Define narrow interfaces and runtime guards around discovered internals instead of trusting casts. Choose the smallest build/test setup during implementation, likely esbuild plus a lightweight test runner and lint/type checks. No packages were installed for this research task.

The install artifact must have BetterDiscord metadata and `module.exports` with `start()`/`stop()`. It should be readable and non-minified, with bundled CSS and no remote runtime dependencies. The Windows installation target is `%APPDATA%\BetterDiscord\plugins\DiscordVoiceWidget.plugin.js`; any deployment step should be explicit and must not overwrite an existing plugin without review. [S8, S9]

## Implementation sequence and gates

### 1. Compatibility and window spike

Record the installed BetterDiscord version, Discord build/release channel, Electron version, and OS. Resolve only the required stores, popout actions, and wrapper. Validate their callable shapes without exporting user data.

Open a minimal, styled popout, read the local mute/speaking state, toggle pin, close/reopen it, minimize Discord, and disable the plugin. Determine actual minimum size, focus behavior, and whether state keeps updating in the popout.

**Exit gate:** a real desktop window works on the installed build, updates while the main window is minimized, and cleans up fully. If not, report the exact failure and reassess the window architecture before building the full UI.

### 2. State adapter and derivation

Implement current-client call selection, explicit unknown/error handling, normalized records, and event subscriptions. Verify guild, DM, group-call, reconnect, and stage behavior. Add focused tests for state precedence, stale speaking invalidation, and missing capabilities.

**Dependency:** milestone 1 confirms the relevant data contracts.

### 3. Widget and settings

Implement the compact/expanded presentation, participants, document-local styling, settings launcher, pin, saved preferences, and position recovery where supported. Add a visible unavailable state and a diagnostic summary that contains capabilities/version information, not names, tokens, or call history.

**Dependency:** milestone 2 provides the stable view model.

### 4. Lifecycle, packaging, and live acceptance

Exercise repeated lifecycle operations, lazy-module cancellation, error boundaries, native-window failures, and cleanup. Produce the readable plugin artifact and installation instructions. Complete the live matrix below before claiming compatibility.

**Dependency:** milestones 1-3.

### 5. Optional enhancements

Add verified input-device, latency, camera/screenshare, and elapsed-time details one at a time. If controls are later requested, use verified normal Discord action functions, never mutate stores directly. Controls require their own behavior and failure tests.

## Verification plan

**Automated:** focused tests for normalization/precedence; speaking followed by mute or disconnect; unknown versus false; simultaneous mute/deafen reasons; current-client selection; participant removal; account reset; optional capability failures; bounded discovery cancellation; one-window behavior; and balanced subscription/resource cleanup.

**Live acceptance on the target installation:**

| Scenario | Expected result |
| --- | --- |
| No call, join, leave, switch channels | Correct connection state, labels, and participant count; no stale call information. |
| Speak, stop, self mute/unmute, deafen/undeafen | Matches Discord's visible state; blocking conditions override stale speaking immediately. |
| Push-to-talk held/released; temporary mute | Correct verified behavior without treating quiet input as a microphone failure. |
| Server mute/deafen and stage audience/speaker | Distinct reasons where available; no false "Unmuted" state. |
| DM/group call, guild call, another-device session | Tracks this client's actual connection, not unrelated selected channels or remote sessions. |
| Device unplug/default-device change; permission error | Reflects established diagnostics or explicitly reports unavailable state. |
| Network loss and reconnect | Shows reconnecting/unknown as appropriate; no stale transmitting indicator or fabricated ping. |
| Main Discord minimized, unfocused, or in tray | Popout visibility and state delivery verified; document actual platform limitations. |
| Pin toggle and switching applications | Always-on-top behavior matches the setting; no fullscreen-overlay guarantee. |
| Reopen repeatedly; reload/disable; restart; logout/switch account | One owned window, complete cleanup, no old-account data. |
| DPI/scale change, second monitor removed, light/dark/reduced motion | Usable layout, recoverable bounds, accessible status presentation. |
| Missing store/module or changed argument/enum shape | Clear compatibility failure, not a crash or a healthy-looking default. |

Measure speaking-update responsiveness and idle work on the actual client. Proposed target: visible speaking changes within roughly 100 ms of the source update under normal load, without high-frequency polling. This is an acceptance target, not a measured result.

## Privacy, maintenance, and distribution constraints

- Read only data needed to display the active call. No token, email, password, message-content, or hidden-channel access.
- No bot/self-bot, duplicate Gateway connection, raw audio capture, backend, telemetry, remote libraries, or external data transmission.
- Treat module failures explicitly with a scoped log and one useful user notification; avoid repeated toasts and silent false/default values.
- Keep runtime diagnostics free of account identifiers and call contents. Keep settings local.
- Discord internals are unsupported and can change independently of BetterDiscord. Record tested versions and keep adapters replaceable; do not claim permanent compatibility or zero account/policy risk.
- BetterDiscord's publishing guidelines require cleanup, supported API access, readable code, and no security weakening. They also explicitly prohibit submission of automatically generated/AI-written plugins. A later AI-assisted implementation must not be presented as eligible for the official plugin directory without resolving that restriction. [S9]
- This plan does not authorize installation into Discord, publishing, pushing to GitHub, or modifying BetterDiscord itself.

## Sources

- **S1 - Published baseline and release notes:** https://github.com/BetterDiscord/BetterDiscord/releases/tag/v1.14.5 ; tag commit: https://github.com/BetterDiscord/BetterDiscord/commit/13d89eb9a107ce64c86822f747af182c38c3b56a
- **S2 - Inspected development snapshot:** https://github.com/BetterDiscord/BetterDiscord/tree/033d4cb1f6bb411130fa6f6271cd360d780e9624 ; release comparison: https://github.com/BetterDiscord/BetterDiscord/compare/v1.14.5...033d4cb1f6bb411130fa6f6271cd360d780e9624
- **S3 - Public module-discovery API:** https://docs.betterdiscord.app/api/Webpack ; pinned release implementation: https://github.com/BetterDiscord/BetterDiscord/blob/v1.14.5/src/betterdiscord/api/webpack.ts
- **S4 - Discord internal-store reference:** https://docs.betterdiscord.app/discord/modules/data-stores ; inspected documentation snapshot: https://github.com/BetterDiscord/docs/blob/6e678e3f8a762295008cece500679fa329290c62/docs/discord/modules/data-stores.md
- **S5 - Recent desktop-popout prior art:** MiniChat v0.8.9, file last changed 2026-11-20 at the inspected snapshot: https://github.com/Snusene/BetterDiscordPlugins/blob/481cb38f510b39a768d78ec1c43bcfdda258735b/MiniChat/MiniChat.plugin.js . Third-party implementation evidence only; not a public API contract or live compatibility test.
- **S6 - In-document floating-window implementation:** https://github.com/BetterDiscord/BetterDiscord/blob/v1.14.5/src/betterdiscord/api/ui.ts ; https://github.com/BetterDiscord/BetterDiscord/blob/v1.14.5/src/betterdiscord/ui/floatingwindows.tsx ; https://github.com/BetterDiscord/BetterDiscord/blob/v1.14.5/src/betterdiscord/ui/floating/window.tsx ; generated UI reference: https://docs.betterdiscord.app/api/UI
- **S7 - Native bridge and window restrictions:** https://github.com/BetterDiscord/BetterDiscord/blob/v1.14.5/src/electron/preload/api/electron.ts ; https://github.com/BetterDiscord/BetterDiscord/blob/v1.14.5/src/electron/main/modules/ipc.ts ; https://github.com/BetterDiscord/BetterDiscord/blob/v1.14.5/src/betterdiscord/modules/ipc.ts
- **S8 - Plugin format and Windows plugin directory:** https://docs.betterdiscord.app/plugins/introduction/quick-start ; public API overview: https://docs.betterdiscord.app/api/BdApi
- **S9 - Cleanup, security, and publishing rules:** https://docs.betterdiscord.app/plugins/publishing/guidelines
