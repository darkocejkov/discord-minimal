import { bool, call, callable, record, text } from "./api.ts";
import type { Report, Store, Webpack } from "./api.ts";
import { activityIcon, avatarUrl, guildIconUrl } from "./images.ts";
import { CallSession } from "./session.ts";
import { ParticipantVolume } from "./volume.ts";

const STORE_NAMES = [
  "UserStore",
  "ChannelStore",
  "GuildStore",
  "VoiceStateStore",
  "RTCConnectionStore",
  "MediaEngineStore",
  "SpeakingStore",
  "PresenceStore",
  "ApplicationStore",
] as const;
type StoreName = (typeof STORE_NAMES)[number];
type Stores = Partial<Record<StoreName, Store>>;
export type Tone = "quiet" | "active" | "blocked" | "warning";
export type Connection =
  "disconnected" | "connecting" | "connected" | "reconnecting" | "unknown";

export interface Participant {
  id: string;
  name: string;
  avatarUrl: string | null;
  speaking: boolean | null;
  muted: boolean | null;
  deafened: boolean | null;
  camera: boolean | null;
  streaming: boolean | null;
  activity: { name: string; iconUrl: string } | null;
  volume?: number | null;
  isSelf?: boolean;
}

export interface VoiceSnapshot {
  connection: Connection;
  title: string;
  context: string;
  status: string;
  tone: Tone;
  reasons: string[];
  participants: Participant[] | null;
  server: { name: string; iconUrl: string | null } | null;
  microphone: {
    muted: boolean | null;
    deafened: boolean | null;
    speaking: boolean | null;
  };
  connectedSince: number | null;
  issues: string[];
}

export interface MicFacts {
  connected: Connection;
  effectiveMute: boolean | null;
  selfMute: boolean | null;
  deaf: boolean | null;
  serverMute: boolean | null;
  suppressed: boolean | null;
  temporaryMute: boolean | null;
  hardwareMute: boolean | null;
  speaking: boolean | null;
}

export function deriveMic(facts: MicFacts): {
  status: string;
  tone: Tone;
  reasons: string[];
} {
  const reasons = [
    facts.serverMute === true ? "Server muted" : null,
    facts.suppressed === true ? "Stage audience" : null,
    facts.hardwareMute === true ? "Hardware mute reported" : null,
    facts.selfMute === true ? "Muted" : null,
    facts.temporaryMute === true ? "Temporarily muted" : null,
    facts.deaf === true ? "Deafened" : null,
  ].filter((reason): reason is string => reason !== null);
  if (facts.connected !== "connected") {
    const labels: Record<Exclude<Connection, "connected">, string> = {
      disconnected: "Not in a call",
      connecting: "Connecting",
      reconnecting: "Reconnecting",
      unknown: "Connection unavailable",
    };
    return {
      status: labels[facts.connected],
      tone: facts.connected === "disconnected" ? "quiet" : "warning",
      reasons,
    };
  }
  if (reasons.length) {
    return { status: reasons[0], tone: "blocked", reasons };
  }
  if (facts.effectiveMute === true) {
    return { status: "Microphone blocked", tone: "blocked", reasons };
  }
  if (facts.effectiveMute !== false) {
    return { status: "Mic status unavailable", tone: "warning", reasons };
  }
  if (facts.speaking === true) {
    return { status: "Speaking", tone: "active", reasons };
  }
  return {
    status:
      facts.speaking === false ? "Unmuted" : "Unmuted; activity unavailable",
    tone: facts.speaking === false ? "quiet" : "warning",
    reasons,
  };
}

export function emptySnapshot(): VoiceSnapshot {
  return {
    connection: "unknown",
    title: "Voice widget",
    context: "Waiting for Discord",
    status: "Status unavailable",
    tone: "warning",
    reasons: [],
    participants: null,
    server: null,
    microphone: { muted: null, deafened: null, speaking: null },
    connectedSince: null,
    issues: [],
  };
}

function collection(value: unknown): unknown[] | null {
  if (value instanceof Map) return [...value.values()];
  if (Array.isArray(value)) return value;
  const object = record(value);
  return object ? Object.values(object) : null;
}

interface ChannelIdentity {
  source: "RTCConnectionStore" | "VoiceStateStore";
  id: string | null;
  known: boolean;
  valueType: string;
}

function readChannelIdentity(
  store: Store | undefined,
  source: ChannelIdentity["source"],
  method: string,
): ChannelIdentity | null {
  if (!callable(store?.[method])) return null;
  const value = call(store, method);
  return {
    source,
    id: text(value),
    known: value === null || typeof value === "string",
    valueType: value === null ? "null" : typeof value,
  };
}

export class VoiceController {
  private stores: Stores = {};
  private disposers: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private active = false;
  private generation = 0;
  private queued = false;
  private snapshot = emptySnapshot();
  private signature = "";
  private lastUserId: string | null = null;
  private observations: Record<string, unknown> = {};
  private missingSubscriptions: string[] = [];
  private session = new CallSession();
  private volume: ParticipantVolume;

  constructor(
    private webpack: Webpack,
    private report: Report,
  ) {
    this.volume = new ParticipantVolume(webpack, report);
  }

  getSnapshot = (): VoiceSnapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  start(): void {
    this.stop();
    this.active = true;
    this.missingSubscriptions = [];
    for (const name of STORE_NAMES) {
      const store = this.webpack.getStore(name);
      this.stores[name] = store;
      if (!store) continue;
      if (
        callable(store.addChangeListener) &&
        callable(store.removeChangeListener)
      ) {
        const listener = this.schedule;
        call(store, "addChangeListener", listener);
        this.disposers.push(() => {
          call(store, "removeChangeListener", listener);
        });
      } else {
        this.missingSubscriptions.push(name);
        this.report(
          `subscription-${name}`,
          `${name} has no supported change subscription. Use Retry connection after Discord finishes loading.`,
        );
      }
    }
    this.volume.start(this.stores.MediaEngineStore);
    this.refresh();
  }

  stop(): void {
    this.active = false;
    this.generation++;
    this.queued = false;
    for (const dispose of this.disposers.splice(0)) {
      try {
        dispose();
      } catch {
        this.report(
          "subscription-cleanup",
          "A Discord store listener could not be removed. Reload Discord before enabling the plugin again.",
        );
      }
    }
    this.stores = {};
    this.volume.stop();
    this.lastUserId = null;
    this.session.clear();
    this.observations = {};
    this.publish(emptySnapshot());
  }

  private schedule = (): void => {
    if (!this.active || this.queued) return;
    this.queued = true;
    const generation = this.generation;
    queueMicrotask(() => {
      if (!this.active || generation !== this.generation) return;
      this.queued = false;
      this.refresh();
    });
  };

  refresh(): void {
    if (!this.active) return;
    try {
      this.publish(this.read());
    } catch {
      this.session.clear();
      this.report(
        "voice-read",
        "Discord's voice data could not be read. Open diagnostics, then use Retry connection.",
      );
      this.publish({
        ...emptySnapshot(),
        context: "Discord voice data changed",
        issues: ["Voice read failed"],
      });
    }
  }

  private publish(snapshot: VoiceSnapshot): void {
    const signature = JSON.stringify(snapshot);
    if (signature === this.signature) return;
    this.signature = signature;
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }

  capabilities(): Record<string, { found: boolean; methods: string[] }> {
    return Object.fromEntries(
      STORE_NAMES.map((name) => {
        const store = this.stores[name];
        const candidates = [
          "addChangeListener",
          "removeChangeListener",
          "getCurrentUser",
          "getCurrentClientVoiceChannelId",
          "getVoiceStatesForChannel",
          "getChannelId",
          "getState",
          "isConnected",
          "isDisconnected",
          "isMute",
          "isSelfMute",
          "isDeaf",
          "isSelfDeaf",
          "isSelfMutedTemporarily",
          "isHardwareMute",
          "isCurrentUserSpeaking",
          "isSpeaking",
          "getActivities",
          "getApplication",
        ];
        return [
          name,
          {
            found: !!store,
            methods: candidates.filter((key) => callable(store?.[key])),
          },
        ];
      }),
    );
  }

  diagnostics() {
    return {
      stores: this.capabilities(),
      observations: this.observations,
      missingSubscriptions: [...this.missingSubscriptions],
      participantVolumeAvailable: this.volume.available,
    };
  }

  setParticipantVolume(userId: string, value: number): void {
    if (
      !this.active ||
      this.snapshot.connection !== "connected" ||
      !this.snapshot.participants?.some(
        (person) => person.id === userId && !person.isSelf,
      )
    ) {
      this.report(
        "volume-unavailable",
        "Participant volume could not be changed. Retry connection.",
      );
      return;
    }
    this.volume.set(userId, value);
    this.schedule();
  }

  private readActivity(
    userId: string,
    guildId: string | null,
  ): Participant["activity"] {
    if (this.missingSubscriptions.includes("PresenceStore")) return null;
    try {
      const activities = collection(
        call(
          this.stores.PresenceStore,
          "getActivities",
          userId,
          guildId ?? undefined,
        ),
      );
      for (const value of activities ?? []) {
        const activity = record(value);
        if (activity?.type !== 0) continue;
        if (!text(activity.application_id)) continue;
        const cached = activityIcon(activity, undefined);
        if (cached) return cached;
        const application = record(
          call(
            this.stores.ApplicationStore,
            "getApplication",
            activity.application_id,
          ),
        );
        const icon = activityIcon(activity, application);
        if (icon) return icon;
      }
    } catch {
      this.report(
        "activity-read",
        "Discord's cached activity icons could not be read. Voice status remains available.",
      );
    }
    return null;
  }

  private read(): VoiceSnapshot {
    const {
      UserStore: userStore,
      VoiceStateStore: voiceStore,
      RTCConnectionStore: rtc,
      MediaEngineStore: media,
      SpeakingStore: speaking,
      ChannelStore: channels,
      GuildStore: guilds,
    } = this.stores;
    const issues = this.missingSubscriptions.map(
      (name) => `Live updates unavailable for ${name}`,
    );
    const user = record(call(userStore, "getCurrentUser"));
    const userId = text(user?.id);
    if (!userId) {
      this.lastUserId = null;
      this.session.clear();
      return {
        ...emptySnapshot(),
        context: "Sign in to Discord, or retry after it finishes loading",
        issues: ["Current account unavailable"],
      };
    }
    if (this.lastUserId && this.lastUserId !== userId) {
      this.lastUserId = userId;
      this.session.clear();
      return {
        ...emptySnapshot(),
        context: "Account changed; waiting for fresh voice data",
        issues: ["Previous account data cleared"],
      };
    }
    this.lastUserId = userId;

    const rtcChannel = readChannelIdentity(
      rtc,
      "RTCConnectionStore",
      "getChannelId",
    );
    const clientChannel = rtcChannel?.id
      ? null
      : readChannelIdentity(
          voiceStore,
          "VoiceStateStore",
          "getCurrentClientVoiceChannelId",
        );
    const identities = [rtcChannel, clientChannel].filter(
      (identity) => identity !== null,
    );
    const identity =
      identities.find((candidate) => candidate.id !== null) ??
      identities.find((candidate) => candidate.known) ??
      identities[0];
    const channelId = identity?.id ?? null;
    const channelKnown = identity?.known ?? false;
    const rtcConnected = bool(call(rtc, "isConnected"));
    const rtcDisconnected = bool(call(rtc, "isDisconnected"));
    const rawState = call(rtc, "getState");
    const rtcState =
      typeof rawState === "string"
        ? rawState.toUpperCase().replace(/[-\s]/g, "_")
        : "";
    this.observations = {
      connectionValueType: typeof rawState,
      connectionEnum: /^[A-Z_]{1,60}$/.test(rtcState)
        ? rtcState
        : "unrecognized",
      channelIdentityAvailable: channelKnown,
      channelIdentitySource: identity?.source ?? "unavailable",
      channelValueType: identity?.valueType ?? "unavailable",
      hasActiveChannel: channelId !== null,
      channelSources: {
        rtc: {
          valueType: rtcChannel?.valueType ?? "unavailable",
          hasChannel: rtcChannel ? rtcChannel.id !== null : null,
        },
        voiceState: {
          valueType:
            clientChannel?.valueType ??
            (rtcChannel?.id ? "not-read" : "unavailable"),
          hasChannel: clientChannel ? clientChannel.id !== null : null,
        },
      },
      rtcConnected,
      rtcDisconnected,
      effectiveMuteAvailable: callable(media?.isMute),
    };
    let connection: Connection = "unknown";
    if (rtcConnected === true || /^(RTC_)?CONNECTED$/.test(rtcState))
      connection = "connected";
    else if (/^(RTC_)?RECONNECTING$/.test(rtcState))
      connection = "reconnecting";
    else if (/^(RTC_)?(CONNECTING|AWAITING_ENDPOINT)$/.test(rtcState))
      connection = "connecting";
    else if (rtcDisconnected === true || /^(RTC_)?DISCONNECTED$/.test(rtcState))
      connection = channelId ? "reconnecting" : "disconnected";
    else if (
      channelKnown &&
      !channelId &&
      (rawState === null || rawState === undefined)
    )
      connection = "disconnected";
    if (connection === "unknown") issues.push("Connection state unavailable");
    if (
      !channelId &&
      (connection === "connected" ||
        connection === "connecting" ||
        connection === "reconnecting")
    )
      issues.push("Active voice channel unavailable");

    const channel = channelId
      ? record(call(channels, "getChannel", channelId))
      : undefined;
    const guildId = text(channel?.guild_id);
    const guild = guildId
      ? record(call(guilds, "getGuild", guildId))
      : undefined;
    const rawStates = channelId
      ? collection(call(voiceStore, "getVoiceStatesForChannel", channelId))
      : connection === "disconnected"
        ? []
        : null;
    let states: Record<string, unknown>[] | null = null;
    if (rawStates) {
      const records = rawStates.map(record);
      const valid = records.every(
        (state) =>
          state &&
          text(state.userId ?? state.user_id) &&
          (!text(state.channelId ?? state.channel_id) ||
            text(state.channelId ?? state.channel_id) === channelId),
      );
      if (valid) states = records.filter((state) => state !== undefined);
      else issues.push("Unsupported participant record shape");
    } else issues.push("Participant data unavailable");
    const self = states?.find(
      (state) => (state.userId ?? state.user_id) === userId,
    );
    if (channelId && states && !self) {
      this.session.clear();
      return {
        ...emptySnapshot(),
        connection,
        title: connection === "connected" ? "Connected call" : "Voice widget",
        context: "Waiting for this account's voice membership",
        issues: [
          ...issues,
          "Current account is absent from the active voice channel",
        ],
      };
    }
    const selfMute = bool(call(media, "isSelfMute"));
    const effectiveMute = bool(call(media, "isMute"));
    const deaf = bool(call(media, "isDeaf"));
    const selfDeaf = bool(call(media, "isSelfDeaf"));
    const serverMute = bool(self?.mute);
    const suppressed = bool(self?.suppress);
    const hardwareMute = bool(call(media, "isHardwareMute"));
    const temporaryMute = bool(call(media, "isSelfMutedTemporarily"));
    const deafened = [deaf, selfDeaf, bool(self?.deaf)].includes(true)
      ? true
      : (deaf ?? selfDeaf);
    const activeSpeaking = bool(
      callable(speaking?.isCurrentUserSpeaking)
        ? call(speaking, "isCurrentUserSpeaking")
        : call(speaking, "isSpeaking", userId),
    );
    const liveMicrophone =
      !this.missingSubscriptions.some((name) =>
        [
          "UserStore",
          "VoiceStateStore",
          "MediaEngineStore",
          "RTCConnectionStore",
        ].includes(name),
      ) &&
      !!self &&
      serverMute !== null &&
      typeof channel?.type === "number" &&
      [1, 2, 3, 13].includes(channel.type) &&
      (channel.type !== 13 || suppressed !== null);
    const mic = deriveMic({
      connected: connection,
      effectiveMute: liveMicrophone ? effectiveMute : null,
      selfMute,
      deaf: deafened,
      serverMute,
      suppressed,
      temporaryMute,
      hardwareMute,
      speaking: this.missingSubscriptions.includes("SpeakingStore")
        ? null
        : activeSpeaking,
    });
    if (connection === "connected" && effectiveMute === null)
      issues.push("Effective microphone mute state unavailable");
    if (connection === "connected" && !self)
      issues.push("Current voice membership unavailable");
    if (
      connection === "connected" &&
      (serverMute === null ||
        typeof channel?.type !== "number" ||
        ![1, 2, 3, 13].includes(channel.type) ||
        (channel.type === 13 && suppressed === null))
    )
      issues.push("Channel or transmission-permission data unavailable");
    if (connection === "connected" && activeSpeaking === null)
      issues.push("Speaking activity unavailable");

    const seen = new Set<string>();
    const participants = states
      ? states.flatMap((state): Participant[] => {
          const id = text(state.userId ?? state.user_id);
          if (!id || seen.has(id)) return [];
          seen.add(id);
          const participant =
            id === userId ? user : record(call(userStore, "getUser", id));
          const muted = bool(state.mute);
          const ownMute = bool(state.selfMute ?? state.self_mute);
          const isMuted =
            muted === true || ownMute === true
              ? true
              : muted === false && ownMute === false
                ? false
                : null;
          const serverDeaf = bool(state.deaf);
          const ownDeaf = bool(state.selfDeaf ?? state.self_deaf);
          const isDeafened =
            serverDeaf === true || ownDeaf === true
              ? true
              : serverDeaf === false && ownDeaf === false
                ? false
                : null;
          return [
            {
              id,
              name:
                id === userId
                  ? "You"
                  : (text(participant?.globalName) ??
                    text(participant?.username) ??
                    "Unknown participant"),
              avatarUrl: avatarUrl(participant, guildId, this.report),
              speaking:
                id === userId
                  ? mic.tone === "active"
                  : connection === "connected" &&
                      isMuted !== true &&
                      isDeafened !== true &&
                      state.suppress !== true
                    ? bool(call(speaking, "isSpeaking", id))
                    : false,
              muted: isMuted,
              deafened: isDeafened,
              camera:
                connection === "connected"
                  ? bool(state.selfVideo ?? state.self_video)
                  : null,
              streaming:
                connection === "connected"
                  ? bool(state.selfStream ?? state.self_stream)
                  : null,
              activity: this.readActivity(id, guildId),
              isSelf: id === userId,
              volume: id === userId ? null : this.volume.read(id),
            },
          ];
        })
      : null;
    const session = this.session.update(connection, channelId, participants);
    return {
      connection,
      title: channelId
        ? (text(channel?.name) ??
          (channel?.type === 1 ? "Direct call" : "Voice call"))
        : connection === "connected"
          ? "Connected call"
          : "Voice widget",
      context: channelId
        ? (text(guild?.name) ??
          (guildId ? "Server unavailable" : "Discord call"))
        : connection === "disconnected"
          ? "Join a voice channel or start a call"
          : connection === "connected"
            ? "Connected to voice; call details unavailable"
            : connection === "unknown"
              ? "Call details unavailable"
              : "Waiting for voice connection details",
      ...mic,
      ...session,
      microphone: {
        muted: [
          effectiveMute,
          selfMute,
          serverMute,
          suppressed,
          hardwareMute,
          temporaryMute,
        ].includes(true)
          ? true
          : liveMicrophone && effectiveMute === false
            ? false
            : connection === "disconnected"
              ? selfMute
              : null,
        deafened,
        speaking:
          connection === "unknown"
            ? null
            : connection !== "connected"
              ? false
              : mic.tone === "active"
                ? true
                : mic.tone === "warning"
                  ? null
                  : false,
      },
      server:
        guildId && guild
          ? {
              name: text(guild.name) ?? "Server unavailable",
              iconUrl: guildIconUrl(guild, guildId),
            }
          : null,
      issues,
    };
  }
}
