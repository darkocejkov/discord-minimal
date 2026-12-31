import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { DiscordVoiceWidget } from "../src/index.ts";
import { record } from "../src/api.ts";
import type { BdApiConstructor } from "../src/api.ts";
import { popoutFixture, voiceFixture } from "./fixtures.ts";

test("font-size preference is saved and restored when the plugin restarts", async () => {
  const popout = popoutFixture();
  const voice = voiceFixture();
  popout.main.window.document.body.insertAdjacentHTML(
    "beforeend",
    '<section class="panels_fixture"><div><button aria-label="Mute"></button><button aria-label="Deafen"></button><button aria-label="User Settings"></button></div></section>',
  );
  const globals = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"];
  const savedGlobals = globals.map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: popout.child.window },
    document: { configurable: true, value: popout.main.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  let preferences: unknown = {};
  const bd: BdApiConstructor = class {
    static React = React;
    static Webpack = {
      ...popout.webpack,
      getStore: (name: string) =>
        voice.webpack.getStore(name) ?? popout.webpack.getStore(name),
    };
    Data = {
      load: () => preferences,
      save: (_key: string, value: unknown) => {
        preferences = { ...record(value) };
      },
    };
    Logger = { error: () => {}, info: () => {} };
    UI = { showToast: () => {}, alert: () => {} };
  };
  const plugin = new DiscordVoiceWidget(undefined, bd);
  const doc = popout.child.window.document;
  const container = doc.getElementById("root");
  assert.ok(container);
  const root = createRoot(container);
  try {
    await React.act(async () => {
      plugin.start();
      root.render(popout.render());
    });
    assert.equal(
      doc
        .querySelector<HTMLElement>(".dvw")
        ?.style.getPropertyValue("--dvw-font-scale"),
      "2",
    );
    const gear = doc.querySelector<HTMLButtonElement>(
      '[aria-label="Widget settings"]',
    );
    assert.ok(gear);
    await React.act(async () => gear.click());
    const slider = doc.querySelector<HTMLInputElement>(
      'input[aria-label="Font size"]',
    );
    assert.ok(slider);
    await React.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        popout.child.window.HTMLInputElement.prototype,
        "value",
      )?.set;
      assert.ok(setter);
      setter.call(slider, "140");
      slider.dispatchEvent(
        new popout.child.window.Event("input", { bubbles: true }),
      );
    });
    assert.equal(record(preferences)?.fontScale, 140);
    await React.act(async () => {
      root.render(null);
      plugin.stop();
    });
    await React.act(async () => {
      plugin.start();
      root.render(popout.render());
    });
    assert.equal(
      doc
        .querySelector<HTMLElement>(".dvw")
        ?.style.getPropertyValue("--dvw-font-scale"),
      "2.8",
    );
  } finally {
    await React.act(async () => {
      root.unmount();
      plugin.stop();
    });
    popout.dispose();
    globals.forEach((key, index) => {
      const descriptor = savedGlobals[index];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
});
