import { test } from "node:test";
import assert from "node:assert/strict";
import { VoiceController } from "../src/voice.ts";
import { voiceFixture } from "./fixtures.ts";

test("participant volume uses Discord's conversion and action, reflects external changes, and guards stale users", async () => {
  const fixture = voiceFixture();
  const values = new Map<string, number>();
  const calls: [string, number][] = [];
  const actions = {
    setLocalVolume: (id: string, value: number) => {
      calls.push([id, value]);
      values.set(id, value);
      fixture.stores.MediaEngineStore.emit();
    },
  };
  const convert = {
    toPercent: (value: number) =>
      value === 0 ? 0 : 100 + 20 * Math.log10(value / 100),
    toAmplitude: (value: number) =>
      value === 0 ? 0 : 100 * Math.pow(10, (value - 100) / 20),
  };
  fixture.webpack.getModule = (filter) => [actions, convert].find(filter);
  fixture.stores.MediaEngineStore.getLocalVolume = (id: string) =>
    values.get(id) ?? 100;
  fixture.state.records = [
    { userId: "local-user", mute: false, selfMute: false },
    { userId: "other", mute: false, selfMute: false },
  ];
  const voice = new VoiceController(fixture.webpack, fixture.report);
  voice.start();
  assert.equal(voice.diagnostics().participantVolumeAvailable, true);
  assert.equal(voice.getSnapshot().participants?.[1].volume, 100);
  assert.equal(voice.getSnapshot().participants?.[0].volume, null);
  voice.setParticipantVolume("other", 50);
  await fixture.flush();
  assert.deepEqual(calls, [["other", convert.toAmplitude(50)]]);
  assert.equal(voice.getSnapshot().participants?.[1].volume, 50);
  values.set("other", convert.toAmplitude(150));
  fixture.stores.MediaEngineStore.emit();
  await fixture.flush();
  assert.equal(voice.getSnapshot().participants?.[1].volume, 150);
  voice.setParticipantVolume("other", 201);
  voice.setParticipantVolume("local-user", 10);
  voice.setParticipantVolume("departed", 10);
  assert.equal(calls.length, 1);
  assert.ok(fixture.reports.some(([code]) => code === "volume-unavailable"));
  voice.stop();
});

test("missing or failed volume adapters never invent a value or dispatch a change", () => {
  const fixture = voiceFixture();
  fixture.state.records = [
    { userId: "local-user", mute: false, selfMute: false },
    { userId: "other", mute: false, selfMute: false },
  ];
  const voice = new VoiceController(fixture.webpack, fixture.report);
  voice.start();
  assert.equal(voice.diagnostics().participantVolumeAvailable, false);
  assert.equal(voice.getSnapshot().participants?.[1].volume, null);
  voice.setParticipantVolume("other", 100);
  assert.ok(fixture.reports.some(([code]) => code === "volume-unavailable"));
  voice.stop();
});
