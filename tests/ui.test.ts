import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { createUi } from "../src/ui.ts";
import { VoiceController } from "../src/voice.ts";
import { PopoutHost } from "../src/popout.ts";
import { CSS } from "../src/styles.ts";
import { popoutFixture, TestStore, voiceFixture } from "./fixtures.ts";

test("the actual widget renders and responds in its own document", async (context) => {
  context.mock.timers.enable({ apis: ["Date", "setInterval"], now: 1_000_000 });
  const fixture = popoutFixture();
  const source = voiceFixture();
  const volumes = new Map<string, number>();
  const volumeActions = {
    setLocalVolume: (id: string, value: number) => {
      volumes.set(id, value);
      source.stores.MediaEngineStore.emit();
    },
  };
  const converters = {
    toPercent: (value: number) =>
      value === 0 ? 0 : 100 + 20 * Math.log10(value / 100),
    toAmplitude: (value: number) =>
      value === 0 ? 0 : 100 * Math.pow(10, (value - 100) / 20),
  };
  source.stores.MediaEngineStore.getLocalVolume = (id: string) =>
    volumes.get(id) ?? 100;
  source.webpack.getModule = (filter) =>
    [volumeActions, converters].find(filter);
  source.state.records = [
    {
      userId: source.state.userId,
      mute: false,
      selfMute: false,
      selfVideo: true,
      selfStream: true,
    },
  ];
  source.stores.PresenceStore = new TestStore({
    getActivities: () => [
      {
        type: 0,
        application_id: "123",
        name: "Fixture game",
        assets: { large_image: "456" },
      },
    ],
  });
  let avatar = "https://cdn.discordapp.com/avatars/123/first.png";
  source.stores.UserStore.getCurrentUser = () => ({
    id: source.state.userId,
    getAvatarURL: () => avatar,
  });
  source.stores.ChannelStore.getChannel = () => ({
    name: "Fixture channel",
    guild_id: "456",
    type: 2,
  });
  source.stores.GuildStore.getGuild = () => ({
    name: "Fixture server",
    icon: "0123456789abcdef0123456789abcdef",
  });
  const globals = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"];
  const saved = globals.map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: fixture.child.window },
    document: { configurable: true, value: fixture.child.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    CSS,
    source.report,
  );
  const voice = new VoiceController(source.webpack, source.report);
  let visible = false;
  let diagnostics = 0;
  let themed = true;
  let imageFailures = 0;
  let focusCount = 5;
  let focusCalls = 0;
  let fontScale = 100;
  const ui = createUi(
    React,
    voice,
    host,
    {
      open: () => host.open(ui.render, true),
      close: () => host.close(),
      retry: () => {},
      diagnostics: () => diagnostics++,
      togglePin: () => {
        host.setPinned(!host.getSnapshot().pinned);
      },
      toggleParticipantNames: () => {
        visible = !visible;
      },
      getParticipantNamesVisible: () => visible,
      getThemeEnabled: () => themed,
      setThemeEnabled: (enabled) => {
        themed = enabled;
        host.setThemeEnabled(enabled);
      },
      getFocusCount: () => focusCount,
      setFocusCount: (count) => {
        focusCount = count;
      },
      getFontScale: () => fontScale,
      setFontScale: (value) => {
        fontScale = value;
      },
      focusDiscord: () => {
        focusCalls++;
      },
      imageFailed: () => imageFailures++,
    },
    () => assert.fail("Widget hit its error boundary"),
  );
  const container = fixture.child.window.document.getElementById("root");
  assert.ok(container);
  const root = createRoot(container);
  try {
    await React.act(async () => {
      voice.start();
      host.open(ui.render, true);
      root.render(fixture.render());
    });
    const doc = fixture.child.window.document;
    assert.equal(doc.querySelector(".dvw-status")?.textContent, "Unmuted");
    assert.equal(
      doc.querySelector(".dvw-people")?.getAttribute("aria-label"),
      "Call participants, observed join order",
    );
    assert.equal(doc.querySelectorAll(".dvw-indicator").length, 3);
    const selfLabels = () =>
      [...doc.querySelectorAll(".dvw-people li:first-child span")].filter(
        (element) => element.textContent === "You",
      );
    assert.equal(selfLabels().length, 1);
    assert.equal(doc.querySelector(".dvw-clock")?.textContent, "00:00");
    await React.act(async () => context.mock.timers.tick(61_000));
    assert.equal(doc.querySelector(".dvw-clock")?.textContent, "00:01");
    assert.equal(doc.querySelectorAll(".dvw-media-badge").length, 2);
    assert.match(
      doc.querySelector(".dvw-game img")?.getAttribute("src") ?? "",
      /\/app-assets\/123\/456/,
    );
    assert.equal(
      doc.querySelector(".dvw-call")?.textContent,
      "Fixture server / Fixture channel",
    );
    assert.equal(doc.querySelectorAll("style[data-voice-widget]").length, 1);
    assert.equal(fixture.main.window.document.querySelector("style"), null);
    assert.match(
      doc.querySelector(".dvw-server img")?.getAttribute("src") ?? "",
      /\/icons\/456\//,
    );
    await React.act(async () => {
      source.state.speaking = true;
      source.stores.SpeakingStore.emit();
      await source.flush();
    });
    assert.equal(doc.querySelector(".dvw-status")?.textContent, "Speaking");
    await React.act(async () => {
      source.state.records = [
        {
          userId: source.state.userId,
          mute: false,
          selfMute: false,
          selfVideo: false,
          selfStream: false,
        },
      ];
      source.stores.VoiceStateStore.emit();
      await source.flush();
    });
    assert.equal(doc.querySelectorAll(".dvw-media-badge").length, 0);
    assert.equal(
      doc.querySelector(".dvw-speech")?.getAttribute("data-tone"),
      "active",
    );
    const gear = doc.querySelector<HTMLButtonElement>(
      '[aria-label="Widget settings"]',
    );
    assert.ok(gear);
    await React.act(async () => gear.click());
    const font = doc.querySelector<HTMLInputElement>(
      'input[aria-label="Font size"]',
    );
    assert.ok(font);
    assert.equal(font.value, "100");
    assert.match(
      doc.querySelector(".dvw-opacity-unavailable")?.textContent ?? "",
      /unavailable/,
    );
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        fixture.child.window.HTMLInputElement.prototype,
        "value",
      )?.set;
      assert.ok(setter);
      setter.call(font, "150");
      font.dispatchEvent(
        new fixture.child.window.Event("input", { bubbles: true }),
      );
    });
    assert.equal(fontScale, 150);
    assert.equal(
      doc
        .querySelector<HTMLElement>(".dvw")
        ?.style.getPropertyValue("--dvw-font-scale"),
      "3",
    );
    assert.equal(font.getAttribute("aria-valuetext"), "150%");
    const people = doc.querySelector<HTMLInputElement>(
      '.dvw-settings-panel input[type="checkbox"]',
    );
    assert.ok(people);
    await React.act(async () => people.click());
    assert.equal(doc.querySelector(".dvw-person-name")?.textContent, "You");
    assert.equal(selfLabels().length, 1);
    assert.equal(
      doc.querySelector(".dvw-person-status")?.textContent,
      "Speaking",
    );
    const image = doc.querySelector<HTMLImageElement>(".dvw-avatar img");
    assert.ok(image);
    assert.equal(image.src, avatar);
    assert.equal(image.getAttribute("referrerpolicy"), "no-referrer");
    assert.equal(
      doc.querySelector(".dvw-avatar")?.getAttribute("data-speaking"),
      "true",
    );
    await React.act(async () =>
      image.dispatchEvent(new fixture.child.window.Event("error")),
    );
    assert.equal(imageFailures, 1);
    assert.equal(doc.querySelector(".dvw-avatar img"), null);
    assert.equal(doc.querySelector(".dvw-avatar")?.textContent, "Y");
    assert.equal(doc.querySelector(".dvw-status")?.textContent, "Speaking");
    await React.act(async () => {
      avatar = "https://cdn.discordapp.com/avatars/123/updated.png";
      source.stores.UserStore.emit();
      await source.flush();
    });
    assert.equal(
      doc.querySelector<HTMLImageElement>(".dvw-avatar img")?.src,
      avatar,
    );
    const pin = doc.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    assert.ok(pin);
    await React.act(async () => pin.click());
    assert.equal(
      doc.querySelector('[aria-pressed="false"]')?.getAttribute("aria-label"),
      "Pin widget",
    );
    const diagnosticButton = [...doc.querySelectorAll("button")].find(
      (button) => button.textContent === "Diagnostics",
    );
    assert.ok(diagnosticButton);
    await React.act(async () => diagnosticButton.click());
    assert.equal(diagnostics, 1);
    await React.act(async () => {
      doc.querySelector('[role="dialog"]')?.dispatchEvent(
        new fixture.child.window.KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
        }),
      );
    });
    assert.equal(doc.querySelector('[role="dialog"]'), null);
    assert.equal(doc.activeElement, gear);
    await React.act(async () => {
      source.state.speaking = false;
      source.stores.UserStore.getUser = (id: string) => ({ globalName: id });
      source.stores.PresenceStore.getActivities = () => [];
      source.state.records = [
        {
          userId: source.state.userId,
          mute: false,
          selfMute: false,
          deaf: false,
          selfDeaf: false,
        },
        { userId: "Muted person", mute: true, selfDeaf: false, deaf: false },
        { userId: "Deaf person", mute: false, selfMute: false, selfDeaf: true },
        { userId: "Both", selfMute: true, deaf: true, selfVideo: true },
        { userId: "Unknown", mute: false, selfMute: false },
      ];
      source.stores.VoiceStateStore.emit();
      await source.flush();
    });
    const person = (name: string) =>
      doc.querySelector(`.dvw-people li[title^="${name},"]`);
    assert.equal(
      person("Muted person")?.getAttribute("title"),
      "Muted person, Muted",
    );
    assert.ok(person("Muted person")?.querySelector('[title="Muted"] svg'));
    assert.ok(
      person("Muted person")?.querySelector(
        '.dvw-voice-overlay[data-muted="true"][data-deafened="false"]',
      ),
    );
    assert.equal(
      person("Muted person")?.querySelector('[title="Deafened"]'),
      null,
    );
    assert.ok(person("Deaf person")?.querySelector('[title="Deafened"] svg'));
    assert.ok(
      person("Deaf person")?.querySelector(
        '.dvw-voice-overlay[data-muted="false"][data-deafened="true"]',
      ),
    );
    assert.equal(person("Deaf person")?.querySelector('[title="Muted"]'), null);
    assert.equal(
      person("Both")?.getAttribute("title"),
      "Both, Muted, Deafened, Camera on",
    );
    assert.equal(
      person("Both")?.querySelectorAll(".dvw-voice-overlay-icon").length,
      2,
    );
    assert.ok(
      person("Both")?.querySelector(
        '.dvw-voice-overlay[data-muted="true"][data-deafened="true"]',
      ),
    );
    assert.ok(person("Both")?.querySelector('[title="Camera on"]'));
    assert.equal(
      person("Unknown")?.getAttribute("title"),
      "Unknown, Status unknown",
    );
    assert.equal(person("Unknown")?.querySelector(".dvw-voice-overlay"), null);
    assert.equal(doc.querySelectorAll(".dvw-focus-person").length, 5);
    const slider =
      person("Both")?.querySelector<HTMLInputElement>(".dvw-volume");
    assert.ok(slider);
    assert.equal(slider.value, "100");
    assert.equal(person("You")?.querySelector(".dvw-volume"), null);
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        fixture.child.window.HTMLInputElement.prototype,
        "value",
      )?.set;
      assert.ok(setter);
      setter.call(slider, "80");
      slider.dispatchEvent(
        new fixture.child.window.Event("input", { bubbles: true }),
      );
      await source.flush();
    });
    assert.ok(
      Math.abs((volumes.get("Both") ?? 0) - converters.toAmplitude(80)) < 0.001,
    );
    assert.equal(slider.getAttribute("aria-valuetext"), "80%");
    await React.act(async () => gear.click());
    const count = doc.querySelector<HTMLInputElement>(
      '.dvw-settings-panel input[type="number"]',
    );
    assert.ok(count);
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        fixture.child.window.HTMLInputElement.prototype,
        "value",
      )?.set;
      assert.ok(setter);
      setter.call(count, "2");
      count.dispatchEvent(
        new fixture.child.window.Event("input", { bubbles: true }),
      );
    });
    assert.equal(focusCount, 2);
    assert.equal(doc.querySelectorAll(".dvw-focus-person").length, 2);
    assert.equal(doc.querySelectorAll(".dvw-overflow-person").length, 3);
    await React.act(async () => gear.click());
    await React.act(async () => {
      doc
        .querySelector(".dvw-call")
        ?.dispatchEvent(
          new fixture.child.window.MouseEvent("dblclick", { bubbles: true }),
        );
      slider.dispatchEvent(
        new fixture.child.window.MouseEvent("dblclick", { bubbles: true }),
      );
    });
    assert.equal(focusCalls, 1);
    await React.act(async () => {
      source.state.records = [
        {
          userId: source.state.userId,
          mute: false,
          selfMute: false,
          deaf: false,
          selfDeaf: false,
        },
        {
          userId: "Both",
          mute: false,
          selfMute: false,
          deaf: false,
          selfDeaf: false,
        },
      ];
      source.stores.VoiceStateStore.emit();
      await source.flush();
    });
    assert.equal(person("Both")?.getAttribute("title"), "Both, Quiet");
    assert.equal(person("Both")?.querySelector(".dvw-voice-overlay"), null);
    await React.act(async () => {
      source.state.channelId = null;
      source.state.connected = false;
      source.state.disconnected = true;
      source.state.connection = "RTC_DISCONNECTED";
      source.stores.RTCConnectionStore.emit();
      await source.flush();
    });
    assert.equal(doc.querySelector(".dvw-server"), null);
    assert.equal(doc.querySelector(".dvw-avatar"), null);
    assert.equal(doc.querySelector(".dvw-clock")?.textContent, "--:--");
    const close = doc.querySelector<HTMLButtonElement>(
      '[aria-label="Close voice widget"]',
    );
    assert.ok(close);
    await React.act(async () => close.click());
    assert.equal(host.getSnapshot().phase, "closed");
    await React.act(async () => {
      root.render(null);
    });
    await React.act(async () => root.render(fixture.render()));
    assert.equal(
      doc
        .querySelector<HTMLElement>(".dvw")
        ?.style.getPropertyValue("--dvw-font-scale"),
      "3",
    );
    await React.act(async () => root.render(ui.settings()));
    const themeToggle = doc.querySelector<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    assert.ok(themeToggle);
    assert.equal(themeToggle.checked, true);
    await React.act(async () => themeToggle.click());
    assert.equal(themed, false);
    assert.equal(host.diagnostics().followDiscordTheme, false);
  } finally {
    await React.act(async () => {
      root.unmount();
      host.reset();
      voice.stop();
    });
    fixture.dispose();
    globals.forEach((key, index) => {
      const descriptor = saved[index];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
});
