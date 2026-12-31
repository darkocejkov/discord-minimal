import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { createDiagnosticsPanel } from "../src/diagnostics.ts";
import type { CopyFailure } from "../src/diagnostics.ts";
import type { BdApiConstructor } from "../src/api.ts";
import { DiscordVoiceWidget } from "../src/index.ts";

const REPORT = JSON.stringify(
  {
    plugin: "DiscordVoiceWidget",
    voiceConnection: "unknown",
    voice: { observations: { hasActiveChannel: true, rtcConnected: null } },
  },
  null,
  2,
);

function fixture(writeText?: (value: string) => Promise<void>) {
  const dom = new JSDOM(
    "<!doctype html><style>body, textarea, button, p {color: black; background: #182735;}</style><div id='root'></div>",
  );
  const globals = ["window", "document", "IS_REACT_ACT_ENVIRONMENT"];
  const saved = globals.map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(dom.window.navigator, "clipboard", {
    configurable: true,
    value: writeText ? { writeText } : undefined,
  });
  const container = dom.window.document.getElementById("root");
  assert.ok(container);
  const root = createRoot(container);
  const failures: CopyFailure[] = [];
  const Panel = createDiagnosticsPanel(React);
  return {
    dom,
    failures,
    mount: async (
      node: React.ReactNode = React.createElement(Panel, {
        reportText: REPORT,
        onCopyFailure: (reason) => failures.push(reason),
      }),
    ) => {
      await React.act(async () => root.render(node));
    },
    button: (label: string) => {
      const button = [...container.querySelectorAll("button")].find(
        (element) => element.textContent === label,
      );
      assert.ok(button, `Missing ${label} button`);
      return button;
    },
    textarea: () => {
      const textarea = container.querySelector("textarea");
      assert.ok(textarea);
      return textarea;
    },
    get text() {
      return container.textContent ?? "";
    },
    dispose: async () => {
      await React.act(async () => root.unmount());
      dom.window.close();
      globals.forEach((key, index) => {
        const descriptor = saved[index];
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      });
    },
  };
}

function luminance(color: string): number {
  const channels = color
    .match(/[\d.]+/g)
    ?.slice(0, 3)
    .map(Number);
  assert.equal(channels?.length, 3);
  assert.ok(channels);
  const linear = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
}

test("diagnostics stay readable and copy exactly the displayed report after clipboard success", async () => {
  let complete!: () => void;
  const pending = new Promise<void>((resolve) => {
    complete = resolve;
  });
  const copies: string[] = [];
  const page = fixture((value) => {
    copies.push(value);
    return pending;
  });
  try {
    await page.mount();
    const textarea = page.textarea();
    assert.equal(textarea.value, REPORT);
    assert.equal(textarea.readOnly, true);
    const style = page.dom.window.getComputedStyle(textarea);
    const foreground = luminance(style.color);
    const background = luminance(style.backgroundColor);
    const contrast =
      (Math.max(foreground, background) + 0.05) /
      (Math.min(foreground, background) + 0.05);
    assert.ok(contrast >= 4.5, "Report text must contrast with its background");
    const button = page.button("Copy diagnostics");
    await React.act(async () => button.click());
    assert.equal(button.disabled, true);
    assert.doesNotMatch(page.text, /Copied to clipboard/);
    assert.deepEqual(copies, [textarea.value]);
    await React.act(async () => {
      complete();
      await pending;
    });
    assert.equal(button.disabled, false);
    assert.match(page.text, /Copied to clipboard/);
    assert.deepEqual(page.failures, []);
  } finally {
    await page.dispose();
  }
});

test("clipboard rejection reports failure and retains the manually copyable report", async () => {
  const page = fixture(async () => {
    throw new Error("private clipboard exception details");
  });
  try {
    await page.mount();
    await React.act(async () => page.button("Copy diagnostics").click());
    assert.match(page.text, /Copy failed.*Ctrl\+A and Ctrl\+C/);
    assert.doesNotMatch(page.text, /Copied to clipboard|private clipboard/);
    assert.deepEqual(page.failures, ["failed"]);
    assert.equal(page.textarea().value, REPORT);
    assert.equal(page.button("Copy diagnostics").disabled, false);
  } finally {
    await page.dispose();
  }
});

test("missing clipboard API is explicit rather than a false copy confirmation", async () => {
  const page = fixture();
  try {
    await page.mount();
    await React.act(async () => page.button("Copy diagnostics").click());
    assert.match(page.text, /Clipboard access is unavailable/);
    assert.doesNotMatch(page.text, /Copied to clipboard/);
    assert.deepEqual(page.failures, ["unavailable"]);
    assert.equal(page.textarea().value, REPORT);
  } finally {
    await page.dispose();
  }
});

test("the plugin's Diagnostics action opens the copyable report panel", async () => {
  const copies: string[] = [];
  const page = fixture(async (value) => {
    copies.push(value);
  });
  let dialog: React.ReactNode;
  const errors: unknown[] = [];
  const bd: BdApiConstructor = class {
    static React = React;
    static Webpack = {
      getStore: () => undefined,
      getModule: () => undefined,
    };
    Data = { load: () => undefined, save: () => {} };
    Logger = {
      error: (...args: unknown[]) => errors.push(args),
      info: () => {},
    };
    UI = {
      showToast: () => {},
      alert: (_title: string, content: React.ReactNode) => {
        dialog = content;
      },
    };
  };
  const plugin = new DiscordVoiceWidget(undefined, bd);
  try {
    await page.mount(plugin.getSettingsPanel());
    await React.act(async () => page.button("Diagnostics").click());
    assert.ok(dialog);
    await page.mount(dialog);
    const displayed = page.textarea().value;
    assert.equal(JSON.parse(displayed).plugin, "DiscordVoiceWidget");
    await React.act(async () => page.button("Copy diagnostics").click());
    assert.deepEqual(copies, [displayed]);
    assert.deepEqual(errors, []);
  } finally {
    plugin.stop();
    await page.dispose();
  }
});
