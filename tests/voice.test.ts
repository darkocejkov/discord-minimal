import { test } from "node:test";
import assert from "node:assert/strict";
import { deriveMic, VoiceController } from "../src/voice.ts";
import type { MicFacts } from "../src/voice.ts";
import { TestStore, voiceFixture } from "./fixtures.ts";

const ready: MicFacts = {
  connected: "connected",
  effectiveMute: false,
  selfMute: false,
  deaf: false,
  serverMute: false,
  suppressed: false,
  temporaryMute: false,
  hardwareMute: false,
  speaking: false,
};

test("known blockers and disconnection override stale speaking", () => {
  for (const [flag, expected] of [
    ["serverMute", "Server muted"],
    ["suppressed", "Stage audience"],
    ["hardwareMute", "Hardware mute reported"],
    ["selfMute", "Muted"],
    ["temporaryMute", "Temporarily muted"],
    ["deaf", "Deafened"],
  ] as const) {
    const value = deriveMic({ ...ready, speaking: true, [flag]: true });
    assert.equal(value.status, expected);
    assert.equal(value.tone, "blocked");
  }
  assert.equal(
    deriveMic({
      ...ready,
      connected: "disconnected",
      speaking: true,
    }).status,
    "Not in a call",
  );
  assert.equal(
    deriveMic({ ...ready, effectiveMute: null, speaking: true }).status,
    "Mic status unavailable",
  );
  assert.deepEqual(
    deriveMic({ ...ready, serverMute: true, selfMute: true, deaf: true })
      .reasons,
    ["Server muted", "Muted", "Deafened"],
  );
});

test("subscribed snapshots update, suppress unchanged renders, and clean up", async () => {
  const fixture = voiceFixture();
  const controller = new VoiceController(fixture.webpack, fixture.report);
  controller.start();
  assert.equal(controller.getSnapshot().status, "Unmuted");
  let changes = 0;
  const unsubscribe = controller.subscribe(() => changes++);
  fixture.state.speaking = true;
  fixture.stores.SpeakingStore.emit();
  fixture.stores.SpeakingStore.emit();
  await fixture.flush();
  assert.equal(controller.getSnapshot().status, "Speaking");
  assert.equal(changes, 1);
  fixture.state.effectiveMute = true;
  fixture.state.selfMute = true;
  fixture.stores.MediaEngineStore.emit();
  await fixture.flush();
  assert.equal(controller.getSnapshot().status, "Muted");
  assert.equal(controller.getSnapshot().participants?.[0].speaking, false);
  fixture.stores.MediaEngineStore.emit();
  await fixture.flush();
  assert.equal(changes, 2);
  unsubscribe();
  controller.stop();
  for (const store of Object.values(fixture.stores)) {
    assert.equal(store.listeners.size, 0);
  }
});

test("pending updates cannot republish data after stop or restart", async () => {
  const fixture = voiceFixture();
  const controller = new VoiceController(fixture.webpack, fixture.report);
  controller.start();
  fixture.state.speaking = true;
  fixture.stores.SpeakingStore.emit();
  controller.stop();
  await fixture.flush();
  assert.equal(controller.getSnapshot().status, "Status unavailable");
  controller.start();
  assert.equal(controller.getSnapshot().status, "Speaking");
  controller.stop();
});

test("unknown connection enums, malformed records, and missing mute stay explicit", () => {
  const fixture = voiceFixture();
  const controller = new VoiceController(fixture.webpack, fixture.report);
  fixture.state.connection = 42;
  fixture.state.connected = null;
  controller.start();
  assert.equal(controller.getSnapshot().connection, "unknown");
  assert.equal(controller.getSnapshot().microphone.speaking, null);
  assert.equal(
    controller.diagnostics().observations.connectionEnum,
    "unrecognized",
  );
  fixture.state.connection = "RTC_CONNECTED";
  fixture.state.records = [{ nested: { userId: "unexpected" } }];
  fixture.state.effectiveMute = null;
  controller.refresh();
  assert.equal(controller.getSnapshot().status, "Mic status unavailable");
  assert.equal(controller.getSnapshot().participants, null);
  assert.ok(
    controller
      .getSnapshot()
      .issues.includes("Unsupported participant record shape"),
  );
  controller.stop();
});

test("participant maps normalize, de-duplicate, and respect muted speaking", () => {
  const fixture = voiceFixture();
  fixture.state.speaking = true;
  fixture.state.records = new Map([
    ["local", { user_id: "local-user", self_mute: false, mute: false }],
    ["other", { userId: "other-user", mute: true, selfMute: false }],
    ["duplicate", { userId: "other-user", mute: true, selfMute: false }],
    ["deaf", { userId: "deaf-user", mute: false, selfMute: false, deaf: true }],
  ]);
  const controller = new VoiceController(fixture.webpack, fixture.report);
  controller.start();
  const participants = controller.getSnapshot().participants;
  assert.equal(participants?.length, 3);
  assert.equal(participants?.[0].name, "You");
  assert.equal(participants?.[1].muted, true);
  assert.equal(participants?.[1].speaking, false);
  assert.equal(participants?.[2].deafened, true);
  assert.equal(participants?.[2].speaking, false);
  controller.stop();
});

test("camera, stream, and cached game badges stay optional and do not break voice status", () => {
  const fixture = voiceFixture();
  const hash = "0123456789abcdef0123456789abcdef";
  fixture.state.records = [
    {
      userId: "local-user",
      mute: false,
      selfMute: false,
      selfVideo: true,
      selfStream: true,
    },
  ];
  fixture.stores.PresenceStore = new TestStore({
    getActivities: () => [
      { type: 0, application_id: "123", name: "Fixture game" },
    ],
  });
  fixture.stores.ApplicationStore = new TestStore({
    getApplication: () => ({ icon: hash }),
  });
  const controller = new VoiceController(fixture.webpack, fixture.report);
  try {
    controller.start();
    const snapshot = controller.getSnapshot();
    assert.equal(snapshot.participants?.[0].camera, true);
    assert.equal(snapshot.participants?.[0].streaming, true);
    assert.match(
      snapshot.participants?.[0].activity?.iconUrl ?? "",
      /\/app-icons\/123\//,
    );
    assert.equal(snapshot.status, "Unmuted");
    assert.deepEqual(snapshot.microphone, {
      muted: false,
      deafened: false,
      speaking: false,
    });
    assert.doesNotMatch(
      JSON.stringify(controller.diagnostics()),
      /Fixture game|app-icons/,
    );
    fixture.stores.PresenceStore.getActivities = () => {
      throw new Error("private activity data");
    };
    controller.refresh();
    assert.equal(controller.getSnapshot().status, "Unmuted");
    assert.equal(controller.getSnapshot().participants?.[0].activity, null);
    assert.doesNotMatch(
      JSON.stringify(fixture.reports),
      /private activity data/,
    );
    fixture.state.selfMute = true;
    fixture.state.deaf = true;
    fixture.state.speaking = true;
    controller.refresh();
    assert.deepEqual(controller.getSnapshot().microphone, {
      muted: true,
      deafened: true,
      speaking: false,
    });
    fixture.state.records = [
      { userId: "local-user", mute: false, selfMute: false },
    ];
    controller.refresh();
    assert.equal(controller.getSnapshot().participants?.[0].camera, null);
    assert.equal(controller.getSnapshot().participants?.[0].streaming, null);
  } finally {
    controller.stop();
  }
});

test("image changes refresh snapshots without exposing URLs in diagnostics or retaining them after logout", async () => {
  const fixture = voiceFixture();
  let avatar = "https://cdn.discordapp.com/avatars/123/private-image.png";
  fixture.stores.UserStore.getCurrentUser = () =>
    fixture.state.userId
      ? {
          id: fixture.state.userId,
          getAvatarURL: () => avatar,
        }
      : null;
  const controller = new VoiceController(fixture.webpack, fixture.report);
  try {
    controller.start();
    assert.equal(controller.getSnapshot().participants?.[0].avatarUrl, avatar);
    assert.doesNotMatch(
      JSON.stringify(controller.diagnostics()),
      /private-image|cdn\.discordapp/,
    );
    avatar = "https://cdn.discordapp.com/avatars/123/new-image.png";
    fixture.stores.UserStore.emit();
    await fixture.flush();
    assert.equal(controller.getSnapshot().participants?.[0].avatarUrl, avatar);
    fixture.state.userId = null;
    controller.refresh();
    assert.equal(controller.getSnapshot().server, null);
    assert.equal(controller.getSnapshot().participants, null);
    assert.equal(controller.getSnapshot().connectedSince, null);
    assert.doesNotMatch(
      JSON.stringify(controller.getSnapshot()),
      /cdn\.discordapp/,
    );
  } finally {
    controller.stop();
  }
});

test("account changes and logout discard previous call participants", () => {
  const fixture = voiceFixture();
  const controller = new VoiceController(fixture.webpack, fixture.report);
  controller.start();
  fixture.state.records = [
    { userId: "local-user", mute: false, selfMute: false },
  ];
  fixture.state.userId = "new-account";
  controller.refresh();
  assert.equal(controller.getSnapshot().participants, null);
  controller.refresh();
  assert.equal(controller.getSnapshot().participants, null);
  assert.match(controller.getSnapshot().context, /this account/);
  assert.equal(controller.getSnapshot().connection, "connected");
  assert.doesNotMatch(
    JSON.stringify(controller.getSnapshot()),
    /Fixture channel|local-user/,
  );
  fixture.state.userId = null;
  controller.refresh();
  assert.equal(controller.getSnapshot().participants, null);
  controller.stop();
});

test("fallback call identity uses RTC, not the selected text channel", () => {
  const fixture = voiceFixture();
  delete fixture.stores.VoiceStateStore.getCurrentClientVoiceChannelId;
  fixture.stores.SelectedChannelStore = fixture.stores.ChannelStore;
  const controller = new VoiceController(fixture.webpack, fixture.report);
  controller.start();
  assert.equal(controller.getSnapshot().connection, "connected");
  fixture.state.connection = "RTC_CONNECTING";
  fixture.state.connected = false;
  controller.refresh();
  assert.equal(controller.getSnapshot().status, "Connecting");
  fixture.state.channelId = null;
  fixture.state.connection = "RTC_DISCONNECTED";
  fixture.state.disconnected = true;
  controller.refresh();
  assert.equal(controller.getSnapshot().status, "Not in a call");
  controller.stop();
});

test("a null VoiceStateStore channel does not override the active RTC call", async () => {
  const fixture = voiceFixture();
  fixture.stores.VoiceStateStore.getCurrentClientVoiceChannelId = () => null;
  const controller = new VoiceController(fixture.webpack, fixture.report);
  try {
    controller.start();
    assert.equal(controller.getSnapshot().connection, "connected");
    assert.equal(controller.getSnapshot().status, "Unmuted");
    assert.equal(controller.getSnapshot().title, "Fixture channel");
    assert.equal(controller.getSnapshot().participants?.length, 1);
    assert.equal(
      controller.diagnostics().observations.channelIdentitySource,
      "RTCConnectionStore",
    );
    assert.doesNotMatch(
      JSON.stringify(controller.diagnostics()),
      /local-user|voice-channel|Fixture channel/,
    );
    fixture.state.speaking = true;
    fixture.stores.SpeakingStore.emit();
    await fixture.flush();
    assert.equal(controller.getSnapshot().status, "Speaking");
    fixture.state.channelId = null;
    fixture.state.connected = false;
    fixture.state.disconnected = true;
    fixture.state.connection = "RTC_DISCONNECTED";
    fixture.stores.RTCConnectionStore.emit();
    await fixture.flush();
    assert.equal(controller.getSnapshot().status, "Not in a call");
    assert.equal(controller.getSnapshot().participants?.length, 0);
    assert.doesNotMatch(
      JSON.stringify(controller.getSnapshot()),
      /Fixture channel|local-user/,
    );
  } finally {
    controller.stop();
  }
});

test("unusable client-channel values fall back to RTC rather than masking a call", () => {
  for (const value of [undefined, "", { unexpected: true }]) {
    const fixture = voiceFixture();
    fixture.stores.VoiceStateStore.getCurrentClientVoiceChannelId = () => value;
    const controller = new VoiceController(fixture.webpack, fixture.report);
    try {
      controller.start();
      assert.equal(controller.getSnapshot().connection, "connected");
      assert.equal(controller.getSnapshot().title, "Fixture channel");
    } finally {
      controller.stop();
    }
  }
});

test("the current-client voice channel remains usable when RTC has no channel identity", () => {
  const fixture = voiceFixture();
  fixture.stores.RTCConnectionStore.getChannelId = () => null;
  const controller = new VoiceController(fixture.webpack, fixture.report);
  try {
    controller.start();
    assert.equal(controller.getSnapshot().connection, "connected");
    assert.equal(controller.getSnapshot().status, "Unmuted");
    assert.equal(controller.getSnapshot().title, "Fixture channel");
    assert.equal(
      controller.diagnostics().observations.channelIdentitySource,
      "VoiceStateStore",
    );
    delete fixture.stores.RTCConnectionStore.getChannelId;
    controller.refresh();
    assert.equal(controller.getSnapshot().title, "Fixture channel");
    assert.deepEqual(fixture.reports, []);
  } finally {
    controller.stop();
  }
});

test("RTC connection states remain authoritative when call identity is unavailable", () => {
  const fixture = voiceFixture();
  fixture.state.channelId = null;
  const controller = new VoiceController(fixture.webpack, fixture.report);
  try {
    controller.start();
    assert.equal(controller.getSnapshot().connection, "connected");
    assert.equal(controller.getSnapshot().title, "Connected call");
    assert.equal(controller.getSnapshot().participants, null);
    assert.ok(
      controller
        .getSnapshot()
        .issues.includes("Active voice channel unavailable"),
    );
    assert.doesNotMatch(
      controller.getSnapshot().context,
      /Join a voice channel/,
    );
    fixture.state.connected = false;
    fixture.state.connection = "RTC_CONNECTING";
    controller.refresh();
    assert.equal(controller.getSnapshot().status, "Connecting");
    fixture.state.connection = "RTC_RECONNECTING";
    controller.refresh();
    assert.equal(controller.getSnapshot().status, "Reconnecting");
    fixture.state.connection = "RTC_DISCONNECTED";
    fixture.state.disconnected = true;
    controller.refresh();
    assert.equal(controller.getSnapshot().status, "Not in a call");
    assert.deepEqual(controller.getSnapshot().participants, []);
  } finally {
    controller.stop();
  }
});

test("read failures invalidate snapshots without recording exception details", () => {
  const fixture = voiceFixture();
  const controller = new VoiceController(fixture.webpack, fixture.report);
  controller.start();
  fixture.state.throwRead = true;
  controller.refresh();
  assert.equal(controller.getSnapshot().status, "Status unavailable");
  assert.equal(controller.getSnapshot().participants, null);
  assert.doesNotMatch(JSON.stringify(fixture.reports), /sensitive exception/);
  fixture.state.throwRead = false;
  controller.refresh();
  assert.equal(controller.getSnapshot().status, "Unmuted");
  controller.stop();
});

test("missing live subscriptions cannot leave a healthy-looking microphone", () => {
  const fixture = voiceFixture();
  Object.defineProperty(fixture.stores.MediaEngineStore, "addChangeListener", {
    value: undefined,
  });
  fixture.state.speaking = true;
  const controller = new VoiceController(fixture.webpack, fixture.report);
  controller.start();
  assert.equal(controller.getSnapshot().status, "Mic status unavailable");
  assert.ok(
    controller
      .getSnapshot()
      .issues.some((issue) =>
        issue.includes("Live updates unavailable for MediaEngineStore"),
      ),
  );
  assert.equal(fixture.reports[0][0], "subscription-MediaEngineStore");
  controller.stop();
});

test("unknown stage suppression cannot be presented as an unmuted microphone", () => {
  const fixture = voiceFixture();
  fixture.stores.ChannelStore.getChannel = () => ({
    name: "Fixture stage",
    guild_id: "fixture-guild",
    type: 13,
  });
  fixture.state.records = [
    { userId: "local-user", mute: false, selfMute: false },
  ];
  fixture.state.speaking = true;
  const controller = new VoiceController(fixture.webpack, fixture.report);
  controller.start();
  assert.equal(controller.getSnapshot().status, "Mic status unavailable");
  fixture.state.records = [
    { userId: "local-user", mute: false, selfMute: false, suppress: true },
  ];
  controller.refresh();
  assert.equal(controller.getSnapshot().status, "Stage audience");
  controller.stop();
});
