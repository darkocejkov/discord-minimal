import { record } from "./api.ts";
import type { Api, BdApiConstructor } from "./api.ts";
import { VoiceController } from "./voice.ts";
import { PopoutHost } from "./popout.ts";
import { createUi } from "./ui.ts";
import { CSS } from "./styles.ts";
import { createDiagnosticsPanel } from "./diagnostics.ts";
import { UserPanelToggle } from "./panel.ts";

const NAME = "DiscordVoiceWidget";
interface Preferences {
  alwaysOnTop: boolean;
  participantNames: boolean;
  followDiscordTheme: boolean;
  focusCount: number;
  fontScale: number;
}

export class DiscordVoiceWidget {
  private api: Api;
  private DiagnosticsPanel: ReturnType<typeof createDiagnosticsPanel>;
  private voice?: VoiceController;
  private host?: PopoutHost;
  private ui?: ReturnType<typeof createUi>;
  private panel?: UserPanelToggle;
  private active = false;
  private errors = new Map<string, string>();
  private preferences: Preferences = {
    alwaysOnTop: true,
    participantNames: false,
    followDiscordTheme: true,
    focusCount: 5,
    fontScale: 100,
  };

  constructor(
    _meta?: unknown,
    private bd: BdApiConstructor = BdApi,
  ) {
    this.api = new bd(NAME);
    this.DiagnosticsPanel = createDiagnosticsPanel(bd.React);
  }

  private report = (code: string, message: string): void => {
    if (this.errors.get(code) === message) return;
    this.errors.set(code, message);
    this.api.Logger.error(code, message);
    this.api.UI.showToast(`${NAME}: ${message}`, {
      type: "error",
      timeout: 8000,
    });
  };

  start(): void {
    if (this.active) return;
    this.active = true;
    try {
      const saved = record(this.api.Data.load("preferences"));
      this.preferences = {
        alwaysOnTop:
          typeof saved?.alwaysOnTop === "boolean" ? saved.alwaysOnTop : true,
        participantNames:
          typeof saved?.participantNames === "boolean"
            ? saved.participantNames
            : typeof saved?.participants === "boolean"
              ? saved.participants
              : false,
        followDiscordTheme:
          typeof saved?.followDiscordTheme === "boolean"
            ? saved.followDiscordTheme
            : true,
        focusCount:
          typeof saved?.focusCount === "number" &&
          Number.isInteger(saved.focusCount) &&
          saved.focusCount >= 1 &&
          saved.focusCount <= 10
            ? saved.focusCount
            : 5,
        fontScale:
          typeof saved?.fontScale === "number" &&
          Number.isInteger(saved.fontScale) &&
          saved.fontScale >= 80 &&
          saved.fontScale <= 160 &&
          saved.fontScale % 10 === 0
            ? saved.fontScale
            : 100,
      };
      this.voice = new VoiceController(this.bd.Webpack, this.report);
      this.host = new PopoutHost(
        this.bd.Webpack,
        document,
        CSS,
        this.report,
        (event) => this.api.Logger.info("window", event),
      );
      this.host.setThemeEnabled(this.preferences.followDiscordTheme);
      const host = this.host;
      this.ui = createUi(
        this.bd.React,
        this.voice,
        this.host,
        {
          open: () => this.open(),
          close: () => this.host?.close(),
          retry: () => this.retry(),
          diagnostics: () => this.showDiagnostics(),
          togglePin: () => this.togglePin(),
          toggleParticipantNames: () => {
            this.preferences.participantNames =
              !this.preferences.participantNames;
            this.savePreferences();
          },
          getParticipantNamesVisible: () => this.preferences.participantNames,
          getThemeEnabled: () => this.preferences.followDiscordTheme,
          getFocusCount: () => this.preferences.focusCount,
          getFontScale: () => this.preferences.fontScale,
          setFontScale: (value) => {
            if (
              !Number.isInteger(value) ||
              value < 80 ||
              value > 160 ||
              value % 10 !== 0
            )
              return;
            this.preferences.fontScale = value;
            this.savePreferences();
          },
          setFocusCount: (count) => {
            if (!Number.isInteger(count) || count < 1 || count > 10) return;
            this.preferences.focusCount = count;
            this.savePreferences();
          },
          focusDiscord: () => host.focusMainWindow(),
          setThemeEnabled: (enabled) => {
            this.preferences.followDiscordTheme = enabled;
            this.host?.setThemeEnabled(enabled);
            this.savePreferences();
          },
          imageFailed: () =>
            this.report(
              "image-load",
              "A Discord image could not load. The widget is showing initials instead.",
            ),
        },
        () => {
          this.report(
            "widget-render",
            "The widget could not render on this Discord build. Open diagnostics, then Retry connection.",
          );
          queueMicrotask(() => host.close("render-error"));
        },
      );
      this.voice.start();
      this.panel = new UserPanelToggle(
        document,
        this.bd.Webpack,
        host,
        () => this.toggleWindow(),
        this.report,
      );
      this.panel.start();
      this.open();
    } catch {
      this.report(
        "plugin-start",
        "The plugin could not initialize. Disable it, enable it, then open diagnostics.",
      );
      this.stop();
    }
  }

  stop(): void {
    this.active = false;
    this.panel?.stop();
    this.host?.reset();
    this.voice?.stop();
    this.ui = undefined;
    this.host = undefined;
    this.voice = undefined;
    this.panel = undefined;
  }

  private open(): void {
    if (this.active && this.host && this.ui) {
      this.host.open(this.ui.render, this.preferences.alwaysOnTop);
    }
  }

  private toggleWindow(): void {
    if (!this.active || !this.host) return;
    const phase = this.host.getSnapshot().phase;
    if (phase === "open" || phase === "opening") this.host.close();
    else this.open();
  }

  private retry(): void {
    if (!this.active) {
      this.errors.clear();
      this.start();
      return;
    }
    try {
      this.errors.clear();
      this.host?.reset();
      this.voice?.start();
      this.panel?.start();
      this.open();
    } catch {
      this.report(
        "plugin-retry",
        "Rediscovery failed. Disable and re-enable the plugin after Discord finishes loading.",
      );
    }
  }

  private togglePin(): void {
    if (!this.host) return;
    const current =
      this.host.getSnapshot().pinned ?? this.preferences.alwaysOnTop;
    const next = !current;
    if (this.host.setPinned(next)) {
      this.preferences.alwaysOnTop = next;
      this.savePreferences();
    }
  }

  private savePreferences(): void {
    try {
      this.api.Data.save("preferences", this.preferences);
    } catch {
      this.report(
        "preferences-save",
        "The preference could not be saved. It will apply only until Discord restarts.",
      );
    }
  }

  getSettingsPanel() {
    return this.ui
      ? this.ui.settings()
      : this.bd.React.createElement(
          "section",
          null,
          this.bd.React.createElement(
            "p",
            null,
            "The widget is not initialized. Enable the plugin, or retry after Discord finishes loading.",
          ),
          this.bd.React.createElement(
            "button",
            { type: "button", onClick: () => this.retry() },
            "Retry connection",
          ),
          this.bd.React.createElement(
            "button",
            { type: "button", onClick: () => this.showDiagnostics() },
            "Diagnostics",
          ),
        );
  }

  getDiagnostics() {
    return {
      plugin: NAME,
      version: typeof __VERSION__ === "string" ? __VERSION__ : "development",
      betterDiscord: this.bd.version ?? "unknown",
      active: this.active,
      voice: this.voice?.diagnostics() ?? {},
      voiceConnection: this.voice?.getSnapshot().connection ?? "unknown",
      window: this.host?.diagnostics() ?? { phase: "uninitialized" },
      userPanel: this.panel?.diagnostics() ?? { phase: "uninitialized" },
      voiceIssues: this.voice?.getSnapshot().issues ?? [],
      errors: Object.fromEntries(this.errors),
      limits: [
        "Discord client build and native window behavior require live testing.",
        "Discord voice activity is not proof of received audio or OS-wide microphone state.",
        "No call identities, participant names, audio, or credentials are included in this report.",
      ],
    };
  }

  private showDiagnostics(): void {
    this.api.UI.alert(
      "Voice widget diagnostics",
      this.bd.React.createElement(this.DiagnosticsPanel, {
        reportText: JSON.stringify(this.getDiagnostics(), null, 2),
        onCopyFailure: (reason) => {
          this.report(
            "diagnostics-copy",
            reason === "unavailable"
              ? "Clipboard access is unavailable. Select the diagnostic report and copy it manually."
              : "The diagnostic report could not be copied. Select it and copy it manually.",
          );
        },
      }),
    );
  }
}
