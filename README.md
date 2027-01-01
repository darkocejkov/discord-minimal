# Discord Voice Widget

A local BetterDiscord plugin that opens a separate, styled desktop window for microphone and call status. The installable file is **`dist\DiscordVoiceWidget.plugin.js`**. You do not need Node.js or a build step to install that file.

![Demo voice widget showing call participants, voice status, and volume controls](assets/screenshot.png)

*Demo rendered with fictional users and call data.*

The window integration follows the approach demonstrated by [MiniChat v0.8.9](https://github.com/Snusene/BetterDiscordPlugins/blob/481cb38f510b39a768d78ec1c43bcfdda258735b/MiniChat/MiniChat.plugin.js): Discord's popout actions, popout wrapper, and window store, discovered through `BdApi.Webpack`. No chat patches, raw Electron window construction, or external server are used.

## Install locally on Windows

1. Make sure BetterDiscord is already installed in the Discord desktop app you use. This is not a browser Discord extension. The initial API baseline is BetterDiscord v1.14.5.
2. In Discord, open **User Settings > BetterDiscord > Plugins > Open Plugins Folder**. The normal Windows location is `%APPDATA%\BetterDiscord\plugins`. Prefer the button if your installation uses a different location.
3. Copy **only** `dist\DiscordVoiceWidget.plugin.js` from this project into that folder. Do not copy the TypeScript source or the whole project. If a file with that name already exists, disable that plugin and review/back up the old file before replacing it.
4. Return to the Plugins page and enable **DiscordVoiceWidget**. A window should open automatically, even when you are not in a call.
5. Use the plugin's **Settings** button for **Open widget**, **Close widget**, **Retry connection**, and **Diagnostics**.

In **v0.2.1 and later**, a small **window icon immediately after deafen** in Discord's bottom-left user panel toggles the popup. It highlights while the popup is open; its tooltip changes between **Open voice widget** and **Close voice widget**. Clicking it during startup cancels the pending open. This button works outside a call too, and reopening does not restart the observed call timer. Mute, deafen, and native settings buttons are not replaced or rebound.

The widget requests Discord's `skipTaskbar` popout option to hide it from the taskbar and Alt+Tab. Actual behavior depends on Discord and Windows and requires live testing. Use the user-panel button or plugin settings to reopen it. This does not hide the widget from screenshots or recordings.

The panel toggle uses a guarded DOM insertion: it must recognize a single user-panel group containing mute, deafen, and user settings, including translated labels where Discord exposes them. It restores its position after panel rerenders and removes its own element, styles, observer, and subscriptions when disabled. Discord builds with different markup or unavailable translated labels may need an updated adapter. No keyboard or global hotkey was added.

The widget shows server, channel and **hh:mm** at the top, with large participant avatars in a focus row and smaller avatars wrapping underneath. Compact icons at the bottom report your microphone, deafen and speaking status. Pin and close controls remain at the top; the gear opens settings. The initial requested size is 640 by 320; native minimum sizes still depend on Discord.

Participants appear left to right in **observed join order**. People already in the call when the widget first sees them retain Discord's initial order; the plugin cannot reconstruct their earlier join times. New arrivals go at the end, and someone who leaves and rejoins goes to the end. Speaking does not change the order. The focus row defaults to five participants; change it from 1 to 10 in the gear settings. Remaining participants wrap below and the list scrolls vertically when needed. Hover an avatar for its name and status. A speaking outline marks current activity; a translucent yellow microphone overlay indicates mute and a red headphones overlay indicates deafen. Both appear together when applicable. Camera and screen-share badges appear only for confirmed active voice-state flags. Game/activity thumbnails appear only when Discord has a playing activity and its image or application icon cached. Missing optional stores or image data do not prevent voice status from working.

The green sliders below other participants show and change **your local Discord playback volume** on Discord's 0–200% scale; they are not audio-level meters and do not change anyone else's volume. Your own avatar has no slider. If Discord's volume modules are unavailable or the current value cannot be read, the slider is disabled; use **Retry connection** or Discord's own volume menu instead. Changes made in Discord are reflected in the widget. Double-click the widget background, header or avatars to focus Discord's main window; controls and settings do not trigger this action. Native focus behavior depends on the Discord build and operating system.

The **gear** opens widget settings: **Show participant names**, **Follow Discord theme**, **Focus row participants**, **Font size**, **Diagnostics**, and **Retry connection**. Font size scales widget text from 80% to 160% and is saved between sessions. The default 100% is twice the original font size; existing saved percentages apply to this larger baseline. Escape closes this panel and returns focus to the gear. The previous participant-list visibility preference migrates to the names preference; it no longer hides the avatar strip.

Window opacity is not available in the installed Discord build: its popout API exposes no native opacity control. Fading the widget's HTML would not make the desktop visible behind the window.

The **timer measures elapsed wall-clock time since this plugin observed the current call connect**, including reconnection gaps. It cannot recover an earlier start time when enabled mid-call. Changing channels, switching accounts, signing out, disabling the plugin, or Retry connection resets it. Closing and reopening only the widget preserves the observed session while the plugin stays active. Unavailable call state never invents an elapsed time.

Avatars use Discord's cached user model and its guild-aware avatar resolver where available. Server icons use cached guild icon hashes. Images load directly from Discord's image hosts; there is no profile lookup service or extra authenticated API request. Missing images show initials. Failed images show initials and report a static error without including image URLs in Diagnostics.

**Follow Discord theme** is enabled by default in plugin settings and the widget gear. It follows the main Discord window's background, surface, text, status colours, and font variables, including changes to BetterDiscord themes and Custom CSS. Turn it off to use the mockup-inspired silver/charcoal appearance. This is **theme-token inheritance, not full theme cloning**: custom backgrounds, imported fonts, animations, and selectors that target Discord's own layout may not carry over. The plugin does not copy remote stylesheets or bypass Discord's stylesheet-origin checks. If a theme applies colours only to a particular Discord panel rather than the app's shared variables, the widget may use Discord's default colours for those parts.

The built file's full location in this workspace is:

```text
C:\Users\flesh\Documents\CODING\discord-minimal\dist\DiscordVoiceWidget.plugin.js
```

Nothing in this project automatically installs into Discord, changes BetterDiscord, or publishes your plugin.

## First local test

1. Enable the plugin outside a call. Expect **Not in a call**, or an explicit unavailable message if a store could not be resolved.
2. Join a normal server voice channel. Check the channel label, server icon/tooltip, and avatar strip against Discord. Servers without an icon show initials. Open the gear to show participant names.
3. Speak and stop speaking. Expect **Speaking** and **Unmuted**. These reflect Discord's voice-activity indicator, not proof someone else received your audio.
4. Mute/unmute and deafen/undeafen using Discord itself. The widget's status icons are read-only; confirmed blocking states should override speaking.
5. Toggle the **pin icon**, switch applications, and minimize Discord. Confirm whether the window stays visible and whether speaking/mute updates continue. Test push-to-talk while another app has focus if you use it.
6. Close the widget, reopen it from plugin settings, and disable the plugin. Disabling should close its window. Re-enabling should create one fresh window.
7. Change the Discord theme or BetterDiscord theme/Custom CSS colours. Check that the open widget follows shared colour/font changes. Toggle **Follow Discord theme** off and on to compare with the built-in appearance.
8. Have different people speak and verify the participant order stays unchanged. Check that a new arrival appears at the end and that overflow wraps. Adjust the focus count and resize the window.
9. Adjust another participant's slider and compare it with Discord's user-volume menu; change it in Discord and check the widget updates. Double-click a non-control area to focus Discord.
10. With the widget open, check the taskbar and Alt+Tab, then close and reopen it using the user-panel button and check again.
9. Check the timer advancing across a minute boundary, surviving a brief reconnect, and resetting when switching to another channel. Its initial value is zero if the plugin was just enabled mid-call.

After the basic test, try DM/group calls, network reconnect, stage audience/speaker changes, and server mute/deafen if available. Those paths depend more heavily on the installed client's internal data shapes.

## If the window does not open

Open the plugin settings and read the reported error. If it says the popout modules are unavailable, **join a call and open Discord's own built-in call/video popout once**, close it, then choose **Retry connection**. Some client builds may lazy-load the required modules.

The plugin intentionally does not scan continuously or silently substitute an in-client panel. It performs discovery on open and rediscovery on Retry. Window setup has a bounded timeout of about five seconds. A timeout is a reported compatibility failure, not a successful desktop widget.

If the window flashes and closes, use **v0.1.1 or later**. The original handler treated every native document unload as a request to close the popout, including an unload while the window was still open. The updated handler only observes unload events and cleans up after Discord or the native window confirms closure; it never dispatches a close just because a document unloaded.

To update, disable DiscordVoiceWidget, replace its installed file with the rebuilt `dist\DiscordVoiceWidget.plugin.js`, and enable it again. Check the version in Diagnostics. A Discord warning about skipping a stylesheet from an unrecognized CDN origin does not by itself identify why a window closed. Do not disable origin checks or enable remote stylesheet injection to work around that warning; the widget injects its own local styles.

Choose **Diagnostics** in the plugin settings to view a high-contrast, selectable report, then choose **Copy diagnostics** to copy exactly the displayed JSON. Copy confirmation appears only after the clipboard accepts the report. If clipboard access is missing or denied, the dialog reports the failure and leaves the read-only text available for manual selection and **Ctrl+A**, **Ctrl+C**. The widget's Diagnostics button opens this dialog in the **main Discord window**, so restore Discord if it is minimized. The report includes:

- BetterDiscord/plugin versions and store/method availability.
- Recognized connection enum information, without channel or account IDs.
- The normalized connection state, selected channel-identity source, and available active-channel/RTC connection flags.
- Popout resolution, pin availability, and initialization state.
- `userPanel` placement state, candidate-group count, and whether translated native control labels were resolved; no raw labels or UI content are copied into Diagnostics.
- Issues and deduplicated errors since the last Retry connection.
- The last 40 window lifecycle events, with relative elapsed times, under `window.events`. These distinguish ignored document unloads, confirmed native/store closures, and plugin-requested close reasons such as `close:render-error` or `close:timeout`.

The report excludes names, call/channel/account identifiers, image URLs, theme CSS, credentials, and audio. If sharing it for troubleshooting, review it first. Also provide your Discord build/release channel from Discord's version information and describe which first-test step failed; the plugin does not extract that build information.

If the user-panel icon is missing, **Open widget** in plugin Settings still works. After Discord finishes loading, choose **Retry connection** and inspect `userPanel` in Diagnostics. A missing or ambiguous control group is reported after about five seconds rather than inserting a button into an unrecognized panel. Later panel remounts can still recover automatically; Retry also rediscovers translated labels.

If the widget is not recognizing a call, open and copy Diagnostics **while that call is active**. The connection observations help identify which store disagrees without exposing the call's identity.

In **v0.1.3 and later**, the active RTC transport supplies call identity first, with the current-client voice channel as a fallback. A null result from one getter no longer overrides a known RTC connection. If Discord reports a connection but neither getter supplies a channel, the widget shows **Connected call** with unavailable details rather than **Not in a call** or an invented empty participant list. Diagnostics includes the chosen source and per-source value-type/presence information, never the channel IDs.

The same lifecycle event names are written to the **main Discord DevTools Console** through BetterDiscord's logger. Enable DevTools in BetterDiscord's Developer Settings, open it with **Ctrl+Shift+I**, enable **Preserve log** and the **Info** log level, and filter for `DiscordVoiceWidget` before reproducing the issue.

## Current scope and live limitations

**Implemented:** a Discord-managed desktop popout, user-panel open/close toggle beside deafen, responsive focus and overflow participant rows, local participant-volume controls, main-window focus on double-click, document-local styling, drag header, close/reopen, supported always-on-top control, microphone/deafen/speaking indicators, observed call duration, observed join order, camera/stream and cached game badges, server icons, shared Discord theme colours/font, saved preferences, scoped diagnostics, explicit failure states, and lifecycle cleanup.

**Not yet established:** compatibility with your running Discord build; actual native minimum size, pin behavior, tray/minimized update delivery, monitor/DPI behavior, and every DM/stage/RTC enum variant. Automated checks exercise the adapter, window lifecycle, and real React rendering against simulated Discord stores and DOM windows. They do not emulate Discord's native Electron popout implementation or establish those live results.

Specific constraints:

- Discord and BetterDiscord must remain running. This is not an independent companion application.
- A pin icon labelled **Pin state unavailable** means Discord did not expose readable pin state. A disabled pin button means a supported setter was not found. The requested pin preference and native result are not assumed to be the same.
- Unknown methods, unexpected data shapes, and unfamiliar connection enums remain unavailable rather than becoming an apparently healthy microphone state.
- Server mute, hardware-mute reporting, suppression, and deafen are distinct inputs. If several apply, the primary label shows the highest-priority reason and the others appear below it.
- The displayed microphone state is Discord's state, not OS-wide recording activity or a guarantee about a microphone's physical switch.
- Names use cached global display names/usernames, not a guarantee of matching server nicknames.
- There is no exclusive-fullscreen overlay, click-through, transparency control, geometry persistence, theme picker, audio meter, latency display, or call-control button in this prototype. Resize using native borders where the Discord host allows it.
- Discord updates may break internal module discovery. Retry can recover lazy loading or stale discovery, but cannot repair an incompatible module signature.

No bot, extra Gateway connection, token access, recording, telemetry, downloaded executable code, or network bridge is introduced. Avatar/icon image requests go only to Discord's image hosts. The plugin saves pin, names, theme, focus-row and font-size preferences; Discord manages local participant volumes. Call data, observed timestamps, and image URLs stay in memory and are excluded from Diagnostics. BetterDiscord/client modifications remain unsupported by Discord and carry policy/compatibility risk.

## Development

Node.js 24+ is required for the development tests, which use Node's TypeScript transformation.

```powershell
npm ci
npm run check
```

`check` runs strict type checks, ESLint, formatting checks, focused tests, and a readable single-file build. The build also loads the output in a CommonJS harness to verify the export BetterDiscord expects. React and testing packages are development dependencies; the plugin uses `BdApi.React` at runtime and does not bundle React.

After a source change, run `npm run check`, disable the installed plugin, and deliberately replace its installed file with the rebuilt `dist\DiscordVoiceWidget.plugin.js`. Enable it again.

The original research, source references, and broader roadmap are in [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). This is a private local prototype; BetterDiscord's current publishing guidelines prohibit submitting AI-generated plugins to its official directory.
