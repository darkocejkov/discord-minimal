import { test } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { DiscordVoiceWidget } from "../src/index.ts";
import type { BdApiConstructor } from "../src/api.ts";
import { popoutFixture, voiceFixture } from "./fixtures.ts";
import { PANEL_BUTTON_ID } from "../src/panel.ts";

test("plugin starts, exposes private-data-free diagnostics, and stops idempotently", () => {
  const popout = popoutFixture();
  const voice = voiceFixture();
  popout.main.window.document.body.insertAdjacentHTML(
    "beforeend",
    '<section class="panels_fixture"><div><button aria-label="Mute"></button><button aria-label="Deafen"></button><button aria-label="User Settings"></button></div></section>',
  );
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: popout.main.window.document,
  });

  const saved: unknown[] = [];
  const errors: unknown[] = [];
  const lifecycle: unknown[] = [];
  const bd: BdApiConstructor = class {
    static React = React;
    static version = "fixture-version";
    static Webpack = {
      ...popout.webpack,
      getStore: (name: string) =>
        voice.webpack.getStore(name) ?? popout.webpack.getStore(name),
    };
    Data = {
      load: () => ({
        alwaysOnTop: false,
        participants: true,
        followDiscordTheme: false,
      }),
      save: (_key: string, value: unknown) => saved.push(value),
    };
    Logger = {
      error: (...args: unknown[]) => errors.push(args),
      info: (...args: unknown[]) => lifecycle.push(args),
    };
    UI = { showToast: () => {}, alert: () => {} };
  };
  const plugin = new DiscordVoiceWidget(undefined, bd);
  try {
    plugin.start();
    plugin.start();
    assert.equal(popout.openCalls, 1);
    const diagnostics = plugin.getDiagnostics();
    assert.equal(diagnostics.betterDiscord, "fixture-version");
    assert.equal(diagnostics.window.phase, "open");
    assert.equal(diagnostics.window.followDiscordTheme, false);
    assert.equal(diagnostics.userPanel.phase, "attached");
    assert.ok(plugin.getSettingsPanel());
    assert.ok(
      lifecycle.some((args) => JSON.stringify(args).includes("window-found")),
    );
    assert.doesNotMatch(
      JSON.stringify(diagnostics),
      /local-user|Fixture channel|Fixture server|fixture-guild|Fixture participant/,
    );
    const toggle = popout.main.window.document.querySelector<HTMLButtonElement>(
      `#${PANEL_BUTTON_ID}`,
    );
    assert.ok(toggle);
    toggle.click();
    assert.equal(plugin.getDiagnostics().window.phase, "closed");
    assert.equal(toggle.getAttribute("aria-pressed"), "false");
    toggle.click();
    assert.equal(plugin.getDiagnostics().window.phase, "open");
    assert.equal(popout.openCalls, 2);
    plugin.stop();
    plugin.stop();
    assert.equal(popout.closeCalls, 2);
    assert.equal(
      popout.main.window.document.getElementById(PANEL_BUTTON_ID),
      null,
    );
    assert.equal(plugin.getDiagnostics().active, false);
    for (const store of Object.values(voice.stores))
      assert.equal(store.listeners.size, 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(saved, []);
  } finally {
    plugin.stop();
    popout.dispose();
    if (descriptor) Object.defineProperty(globalThis, "document", descriptor);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
