import type * as React from "react";
import type { PopoutHost } from "./popout.ts";
import type { Participant, Tone, VoiceController } from "./voice.ts";
import { createIcon } from "./icons.ts";
import type { IconName } from "./icons.ts";

export interface UiActions {
  open(): void;
  close(): void;
  retry(): void;
  diagnostics(): void;
  togglePin(): void;
  toggleParticipantNames(): void;
  getParticipantNamesVisible(): boolean;
  getThemeEnabled(): boolean;
  setThemeEnabled(enabled: boolean): void;
  getFocusCount(): number;
  setFocusCount(count: number): void;
  getFontScale(): number;
  setFontScale(value: number): void;
  focusDiscord(): void;
  imageFailed(): void;
}

export function elapsedCall(since: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - since) / 60_000);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function participantStatus(person: Participant): string {
  const blocked = [
    person.muted === true ? "Muted" : null,
    person.deafened === true ? "Deafened" : null,
  ].filter(Boolean);
  if (blocked.length) return blocked.join(", ");
  if (person.speaking === true) return "Speaking";
  return person.speaking === null ||
    person.muted === null ||
    person.deafened === null
    ? "Status unknown"
    : "Quiet";
}

export function createUi(
  react: typeof React,
  voice: VoiceController,
  host: PopoutHost,
  actions: UiActions,
  onCrash: () => void,
) {
  const h = react.createElement;
  const Icon = createIcon(react);

  function Portrait({
    url,
    name,
    kind,
    speaking = false,
  }: {
    url: string | null;
    name: string;
    kind: "avatar" | "server" | "activity";
    speaking?: boolean;
  }) {
    const [failed, setFailed] = react.useState(false);
    const initials =
      name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => Array.from(part)[0] ?? "")
        .join("")
        .toUpperCase() || "?";
    return h(
      "span",
      {
        className: `dvw-portrait dvw-${kind}`,
        "data-speaking": speaking,
        "aria-hidden": true,
        title: failed ? "Image could not load; showing initials" : undefined,
      },
      url && !failed
        ? h("img", {
            src: url,
            alt: "",
            width: 96,
            height: 96,
            decoding: "async",
            loading: "lazy",
            referrerPolicy: "no-referrer",
            onError: () => {
              setFailed(true);
              actions.imageFailed();
            },
          })
        : initials,
    );
  }

  function CallClock({ since }: { since: number | null }) {
    const [now, setNow] = react.useState(Date.now);
    react.useEffect(() => {
      if (since === null) return;
      setNow(Date.now());
      const timer = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(timer);
    }, [since]);
    return h(
      "time",
      {
        className: "dvw-clock",
        title:
          "Hours:minutes observed by this plugin. Resets on channel change or plugin restart; not the call's original start time.",
        "aria-label":
          since === null
            ? "No connected call timer"
            : `Observed call duration ${elapsedCall(since, now)}`,
      },
      since === null ? "--:--" : elapsedCall(since, now),
    );
  }

  function ThemeToggle() {
    const [themed, setThemed] = react.useState(actions.getThemeEnabled);
    return h(
      "label",
      {
        className: "dvw-option",
        style: { display: "flex", gap: 8, alignItems: "center", marginTop: 12 },
      },
      h("input", {
        type: "checkbox",
        checked: themed,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
          const enabled = event.currentTarget.checked;
          actions.setThemeEnabled(enabled);
          setThemed(enabled);
        },
      }),
      "Follow Discord theme",
    );
  }

  class Boundary extends react.Component<
    { children?: React.ReactNode },
    { failed: boolean }
  > {
    state = { failed: false };
    static getDerivedStateFromError() {
      return { failed: true };
    }
    componentDidCatch() {
      onCrash();
    }
    render() {
      return this.state.failed
        ? h(
            "div",
            { className: "dvw-failure", role: "alert" },
            "The widget could not render. Open the plugin settings and select Retry connection.",
          )
        : this.props.children;
    }
  }

  function Indicator({
    icon,
    label,
    tone,
    slashed = false,
    description,
  }: {
    icon: IconName;
    label: string;
    tone: Tone;
    slashed?: boolean;
    description: string;
  }) {
    return h(
      "div",
      {
        className: `dvw-indicator dvw-${icon}`,
        "data-tone": tone,
        role: "img",
        "aria-label": label,
        title: `${description}. Read-only; use Discord to change call controls.`,
      },
      h(Icon, { name: icon, slashed }),
      h("span", { className: "dvw-indicator-label" }, label),
    );
  }

  function Widget() {
    const snapshot = react.useSyncExternalStore(
      voice.subscribe,
      voice.getSnapshot,
    );
    const windowState = react.useSyncExternalStore(
      host.subscribe,
      host.getSnapshot,
    );
    const root = react.useRef<HTMLDivElement>(null);
    const gear = react.useRef<HTMLButtonElement>(null);
    const panel = react.useRef<HTMLElement>(null);
    const [names, setNames] = react.useState(
      actions.getParticipantNamesVisible,
    );
    const [settings, setSettings] = react.useState(false);
    const [focusCount, setFocusCount] = react.useState(actions.getFocusCount);
    const [fontScale, setFontScale] = react.useState(actions.getFontScale);
    react.useLayoutEffect(() => {
      if (root.current) host.attachDocument(root.current.ownerDocument);
    }, []);
    react.useEffect(() => {
      if (settings) panel.current?.querySelector("button")?.focus();
    }, [settings]);
    const closeSettings = () => {
      setSettings(false);
      gear.current?.focus();
    };
    const mic = snapshot.microphone;
    const muteLabel =
      mic.muted === true
        ? "Muted"
        : mic.muted === false
          ? "Mic on"
          : "Mic unknown";
    const deafLabel =
      mic.deafened === true
        ? "Deafened"
        : mic.deafened === false
          ? "Listening"
          : "Deafen unknown";
    const speakingLabel =
      mic.speaking === true
        ? "Speaking"
        : mic.speaking === false
          ? "Quiet"
          : "Activity unknown";
    const participants = snapshot.participants;
    return h(
      "div",
      {
        className: "dvw",
        "data-tone": snapshot.tone,
        ref: root,
        style: { "--dvw-font-scale": fontScale / 50 } as React.CSSProperties,
        onDoubleClick: (event: React.MouseEvent<HTMLDivElement>) => {
          const target = event.target;
          if (
            target &&
            "closest" in target &&
            typeof target.closest === "function" &&
            target.closest(
              "button, input, select, textarea, a, [role='dialog']",
            )
          )
            return;
          actions.focusDiscord();
        },
      },
      h(
        "header",
        { className: "dvw-header" },
        h(
          "h1",
          {
            className: "dvw-call",
            title: `${snapshot.title} / ${snapshot.context}`,
          },
          `${snapshot.context} / ${snapshot.title}`,
        ),
        h(
          "p",
          {
            className: "dvw-status",
            title: [...snapshot.reasons, snapshot.context].join(". "),
          },
          snapshot.status,
        ),
      ),
      h(
        "div",
        { className: "dvw-window-controls" },
        h(
          "button",
          {
            className: "dvw-icon-button",
            type: "button",
            onClick: actions.togglePin,
            disabled: windowState.phase !== "open" || !windowState.canPin,
            "aria-label":
              windowState.pinned === true
                ? "Unpin widget"
                : windowState.pinned === false
                  ? "Pin widget"
                  : "Pin state unavailable",
            "aria-pressed": windowState.pinned ?? undefined,
            title: windowState.canPin
              ? "Keep this widget above other windows"
              : "Pin control is unavailable on this Discord build",
          },
          h(Icon, { name: "pin" }),
        ),
        h(
          "button",
          {
            className: "dvw-icon-button",
            type: "button",
            onClick: actions.close,
            "aria-label": "Close voice widget",
            title: "Close widget",
          },
          h(Icon, { name: "close" }),
        ),
      ),
      h(
        "div",
        { className: "dvw-indicators", "aria-label": "Your voice status" },
        h(Indicator, {
          icon: "mic",
          label: muteLabel,
          slashed: mic.muted === true,
          tone:
            mic.muted === true
              ? "blocked"
              : mic.muted === null
                ? "warning"
                : "quiet",
          description: [muteLabel, ...snapshot.reasons].join(". "),
        }),
        h(Indicator, {
          icon: "headphones",
          label: deafLabel,
          slashed: mic.deafened === true,
          tone:
            mic.deafened === true
              ? "blocked"
              : mic.deafened === null
                ? "warning"
                : "quiet",
          description: deafLabel,
        }),
        h(Indicator, {
          icon: "speech",
          label: speakingLabel,
          tone:
            mic.speaking === true
              ? "active"
              : mic.speaking === null
                ? "warning"
                : "quiet",
          description: `${speakingLabel}. Discord voice activity, not proof of received audio`,
        }),
      ),
      h(
        "aside",
        { className: "dvw-timing" },
        h(CallClock, {
          since:
            snapshot.connection === "connected" ||
            snapshot.connection === "reconnecting"
              ? snapshot.connectedSince
              : null,
        }),
      ),
      h(
        "footer",
        { className: "dvw-footer" },
        h(
          "div",
          {
            className: "dvw-server-slot",
            role: "img",
            "aria-label": snapshot.server?.name ?? snapshot.context,
            title: snapshot.server?.name ?? snapshot.context,
          },
          snapshot.server
            ? h(Portrait, {
                key: snapshot.server.iconUrl ?? snapshot.server.name,
                url: snapshot.server.iconUrl,
                name: snapshot.server.name,
                kind: "server",
              })
            : h(Icon, { name: "server" }),
        ),
        participants?.length
          ? h(
              "ul",
              {
                className: "dvw-people",
                "aria-label": "Call participants, observed join order",
                "data-names": names,
                style: { "--focus-count": focusCount } as React.CSSProperties,
              },
              ...participants.map((person, index) => {
                const details = [
                  person.name,
                  participantStatus(person),
                  person.streaming === true ? "Screen sharing" : null,
                  person.camera === true ? "Camera on" : null,
                  person.activity ? `Playing ${person.activity.name}` : null,
                ]
                  .filter(Boolean)
                  .join(", ");
                return h(
                  "li",
                  {
                    key: person.id,
                    className:
                      index < focusCount
                        ? "dvw-focus-person"
                        : "dvw-overflow-person",
                    title: details,
                  },
                  h(
                    "div",
                    { className: "dvw-person-image" },
                    h(Portrait, {
                      key: person.avatarUrl ?? "initials",
                      url: person.avatarUrl,
                      name: person.name,
                      kind: "avatar",
                      speaking: person.speaking === true,
                    }),
                    h(
                      "span",
                      { className: "dvw-media-badges", "aria-hidden": true },
                      person.streaming === true
                        ? h(
                            "span",
                            {
                              className: "dvw-media-badge",
                              title: "Screen sharing",
                            },
                            h(Icon, { name: "stream" }),
                          )
                        : null,
                      person.camera === true
                        ? h(
                            "span",
                            {
                              className: "dvw-media-badge",
                              title: "Camera on",
                            },
                            h(Icon, { name: "camera" }),
                          )
                        : null,
                    ),
                    person.muted === true || person.deafened === true
                      ? h(
                          "span",
                          {
                            className: "dvw-voice-overlay",
                            "data-muted": person.muted === true,
                            "data-deafened": person.deafened === true,
                            "aria-hidden": true,
                          },
                          person.muted === true
                            ? h(
                                "span",
                                {
                                  className: "dvw-voice-overlay-icon",
                                  title: "Muted",
                                },
                                h(Icon, { name: "mic", slashed: true }),
                              )
                            : null,
                          person.deafened === true
                            ? h(
                                "span",
                                {
                                  className: "dvw-voice-overlay-icon",
                                  title: "Deafened",
                                },
                                h(Icon, { name: "headphones", slashed: true }),
                              )
                            : null,
                        )
                      : null,
                    person.activity
                      ? h(
                          "span",
                          {
                            className: "dvw-game",
                            title: person.activity.name,
                          },
                          h(Portrait, {
                            key: person.activity.iconUrl,
                            url: person.activity.iconUrl,
                            name: person.activity.name,
                            kind: "activity",
                          }),
                        )
                      : null,
                  ),
                  names || !person.isSelf
                    ? h(
                        "span",
                        {
                          className: names ? "dvw-person-name" : "dvw-sr-only",
                        },
                        person.name,
                      )
                    : null,
                  h(
                    "span",
                    { className: "dvw-sr-only dvw-person-status" },
                    participantStatus(person),
                  ),
                  person.isSelf
                    ? h(
                        "span",
                        {
                          className: "dvw-volume-self",
                          "aria-hidden": names ? true : undefined,
                        },
                        names ? null : "You",
                      )
                    : h("input", {
                        className: "dvw-volume",
                        type: "range",
                        min: 0,
                        max: 200,
                        step: 1,
                        value: person.volume ?? 0,
                        disabled:
                          person.volume == null ||
                          snapshot.connection !== "connected",
                        "aria-label": `Volume for ${person.name}`,
                        "aria-valuetext":
                          person.volume == null
                            ? "Volume unavailable"
                            : `${person.volume}%`,
                        title:
                          person.volume == null
                            ? "Volume unavailable; retry connection"
                            : `${person.volume}%`,
                        style: {
                          "--volume-fill": `${(person.volume ?? 0) / 2}%`,
                        } as React.CSSProperties,
                        onInput: (event: React.FormEvent<HTMLInputElement>) =>
                          voice.setParticipantVolume(
                            person.id,
                            Number(event.currentTarget.value),
                          ),
                      }),
                );
              }),
            )
          : h(
              "p",
              { className: "dvw-empty" },
              participants
                ? snapshot.connection === "disconnected"
                  ? "Join a call"
                  : "No participants"
                : "People unavailable",
            ),
        h(
          "button",
          {
            ref: gear,
            className: "dvw-icon-button dvw-gear",
            type: "button",
            "aria-label": "Widget settings",
            "aria-expanded": settings,
            "aria-controls": "dvw-widget-settings",
            onClick: () => (settings ? closeSettings() : setSettings(true)),
            title: "Widget settings",
          },
          h(Icon, { name: "settings" }),
        ),
      ),
      snapshot.issues.length || windowState.message
        ? h(
            "div",
            { className: "dvw-alert", role: "alert" },
            [...snapshot.issues, windowState.message]
              .filter(Boolean)
              .join(". "),
            ". Open settings for diagnostics.",
          )
        : null,
      settings
        ? h(
            "section",
            {
              className: "dvw-settings-panel",
              id: "dvw-widget-settings",
              ref: panel,
              role: "dialog",
              "aria-label": "Widget settings",
              onKeyDown: (event: React.KeyboardEvent) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  closeSettings();
                }
              },
            },
            h(
              "div",
              { className: "dvw-settings-title" },
              h("h2", null, "Widget settings"),
              h(
                "button",
                {
                  className: "dvw-icon-button",
                  type: "button",
                  "aria-label": "Close widget settings",
                  onClick: closeSettings,
                },
                h(Icon, { name: "close" }),
              ),
            ),
            h(
              "label",
              { className: "dvw-option" },
              h("input", {
                type: "checkbox",
                checked: names,
                onChange: () => {
                  actions.toggleParticipantNames();
                  setNames(actions.getParticipantNamesVisible());
                },
              }),
              "Show participant names",
            ),
            h(ThemeToggle),
            h(
              "label",
              { className: "dvw-option" },
              "Focus row participants",
              h("input", {
                type: "number",
                min: 1,
                max: 10,
                value: focusCount,
                onInput: (event: React.FormEvent<HTMLInputElement>) => {
                  const count = event.currentTarget.valueAsNumber;
                  if (Number.isInteger(count) && count >= 1 && count <= 10) {
                    actions.setFocusCount(count);
                    setFocusCount(count);
                  }
                },
              }),
            ),
            h(
              "label",
              { className: "dvw-option dvw-font-setting" },
              `Font size: ${fontScale}%`,
              h("input", {
                type: "range",
                min: 80,
                max: 160,
                step: 10,
                value: fontScale,
                "aria-label": "Font size",
                "aria-valuetext": `${fontScale}%`,
                onInput: (event: React.FormEvent<HTMLInputElement>) => {
                  const value = event.currentTarget.valueAsNumber;
                  if (
                    Number.isInteger(value) &&
                    value >= 80 &&
                    value <= 160 &&
                    value % 10 === 0
                  ) {
                    actions.setFontScale(value);
                    setFontScale(value);
                  }
                },
              }),
            ),
            h(
              "p",
              { className: "dvw-opacity-unavailable" },
              "Window opacity is unavailable: Discord does not expose a popout opacity control.",
            ),
            h(
              "p",
              null,
              "People are ordered by when the widget first sees them join. Hover an avatar for names and status.",
            ),
            h(
              "div",
              { className: "dvw-settings-actions" },
              h(
                "button",
                { type: "button", onClick: actions.diagnostics },
                "Diagnostics",
              ),
              h(
                "button",
                { type: "button", onClick: actions.retry },
                "Retry connection",
              ),
            ),
          )
        : null,
    );
  }

  function Settings() {
    const windowState = react.useSyncExternalStore(
      host.subscribe,
      host.getSnapshot,
    );
    const buttons: [string, () => void][] = [
      ["Open widget", actions.open],
      ["Close widget", actions.close],
      ["Retry connection", actions.retry],
      ["Diagnostics", actions.diagnostics],
    ];
    return h(
      "section",
      { style: { padding: 16, color: "var(--text-normal, #e2edf2)" } },
      h("h2", null, "Discord voice widget"),
      h(
        "p",
        null,
        "A separate window for microphone, deafen, speaking, and call participants. Participant volume changes your local Discord playback. No audio is recorded.",
      ),
      h(
        "div",
        {
          style: {
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            margin: "16px 0",
          },
        },
        ...buttons.map(([label, action]) =>
          h(
            "button",
            {
              key: label,
              type: "button",
              onClick: action,
              style: {
                background: "#28495e",
                color: "#e2edf2",
                border: "1px solid #6b8c9f",
                borderRadius: 6,
                padding: "8px 12px",
                cursor: "pointer",
              },
            },
            label,
          ),
        ),
      ),
      h("p", null, `Desktop window: ${windowState.phase}.`),
      h(ThemeToggle),
      h(
        "p",
        { style: { marginTop: 8, fontSize: 13 } },
        "The widget gear contains participant-name, theme, diagnostics, and retry options. Icons report state; they do not mute or deafen you.",
      ),
      h(
        "p",
        { style: { marginTop: 8, fontSize: 13 } },
        "The timer measures connected time observed by this plugin, not the call's original start time. Camera, stream, and game badges depend on Discord's cached data.",
      ),
      h(
        "p",
        { style: { marginTop: 8, fontSize: 13 } },
        "Theme colours and font are shared where available. Custom backgrounds, effects, and Discord-specific layouts may not transfer.",
      ),
      windowState.message
        ? h("p", { role: "alert" }, windowState.message)
        : null,
      h(
        "p",
        { style: { marginTop: 16, fontSize: 13 } },
        "Close hides the widget; Open widget brings it back. Retry connection rediscovers Discord's modules and restarts the observed timer. Discord must stay running.",
      ),
    );
  }

  return {
    settings: () => h(Settings),
    render: (component: unknown) =>
      h(
        Boundary,
        null,
        h(
          component as React.ElementType,
          {
            windowKey: "DISCORD_VOICE_WIDGET",
            withTitleBar: false,
            title: "Discord voice widget",
          },
          h(Widget),
        ),
      ),
  };
}
