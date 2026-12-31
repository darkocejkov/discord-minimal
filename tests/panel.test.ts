import { test } from "node:test";
import assert from "node:assert/strict";
import { UserPanelToggle, PANEL_BUTTON_ID } from "../src/panel.ts";
import { PopoutHost } from "../src/popout.ts";
import { popoutFixture } from "./fixtures.ts";

function controls(doc: Document, labels = ["Mute", "Deafen", "User Settings"]) {
  const scope = doc.createElement("section");
  scope.className = "panels_fixture";
  scope.innerHTML = `<div class="buttons_fixture"><button aria-label="${labels[0]}"></button><div class="deafen-wrapper"><button aria-label="${labels[1]}"></button></div><button aria-label="${labels[2]}"></button></div>`;
  doc.body.append(scope);
  return scope;
}

test("the panel button sits after deafen, toggles the owned window, and never clicks native controls", () => {
  const fixture = popoutFixture();
  const doc = fixture.main.window.document;
  const scope = controls(doc);
  const native = scope.querySelector<HTMLButtonElement>(
    '[aria-label="Deafen"]',
  )!;
  let nativeClicks = 0;
  native.addEventListener("click", () => nativeClicks++);
  const reports: string[] = [];
  const host = new PopoutHost(fixture.webpack, doc, "", (code) =>
    reports.push(code),
  );
  const panel = new UserPanelToggle(
    doc,
    fixture.webpack,
    host,
    () => {
      const phase = host.getSnapshot().phase;
      if (phase === "open" || phase === "opening") host.close();
      else host.open(() => null, false);
    },
    (code) => reports.push(code),
  );
  try {
    host.open(() => null, false);
    panel.start();
    const button = doc.querySelector<HTMLButtonElement>(`#${PANEL_BUTTON_ID}`);
    assert.ok(button);
    assert.equal(native.parentElement?.nextElementSibling, button);
    assert.equal(
      button.nextElementSibling?.getAttribute("aria-label"),
      "User Settings",
    );
    assert.equal(button.getAttribute("aria-pressed"), "true");
    assert.equal(button.title, "Close voice widget");
    button.click();
    assert.equal(host.getSnapshot().phase, "closed");
    assert.equal(button.getAttribute("aria-pressed"), "false");
    assert.equal(button.title, "Open voice widget");
    button.click();
    assert.equal(host.getSnapshot().phase, "open");
    assert.equal(fixture.openCalls, 2);
    assert.equal(nativeClicks, 0);
    fixture.dropWindow();
    assert.equal(button.getAttribute("aria-pressed"), "false");
    fixture.exposeWindow = false;
    button.click();
    assert.equal(host.getSnapshot().phase, "opening");
    assert.equal(button.title, "Cancel opening voice widget");
    button.click();
    assert.equal(host.getSnapshot().phase, "closed");
    panel.stop();
    assert.equal(doc.getElementById(PANEL_BUTTON_ID), null);
    assert.equal(doc.querySelector("[data-voice-widget-panel]"), null);
    assert.equal(scope.querySelectorAll("button").length, 3);
    assert.deepEqual(reports, []);
  } finally {
    panel.stop();
    host.reset();
    fixture.dispose();
  }
});

test("panel remounts and control-label changes retain exactly one toggle; stop cancels pending reattachment", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = popoutFixture();
  const doc = fixture.main.window.document;
  let scope = controls(doc);
  const host = new PopoutHost(fixture.webpack, doc, "", () => assert.fail());
  const panel = new UserPanelToggle(
    doc,
    fixture.webpack,
    host,
    () => {},
    () => assert.fail(),
  );
  const flush = async () => {
    await Promise.resolve();
    context.mock.timers.tick(50);
    await Promise.resolve();
  };
  try {
    panel.start();
    panel.start();
    scope
      .querySelector('[aria-label="Deafen"]')!
      .setAttribute("aria-label", "Undeafen (Ctrl+Shift+D)");
    await flush();
    assert.equal(doc.querySelectorAll(`#${PANEL_BUTTON_ID}`).length, 1);
    scope.remove();
    scope = controls(doc);
    await flush();
    assert.equal(scope.querySelectorAll(`#${PANEL_BUTTON_ID}`).length, 1);
    assert.equal(doc.querySelectorAll("[data-voice-widget-panel]").length, 1);
    scope.querySelector(`#${PANEL_BUTTON_ID}`)!.remove();
    await Promise.resolve();
    panel.stop();
    context.mock.timers.tick(100);
    assert.equal(doc.getElementById(PANEL_BUTTON_ID), null);
  } finally {
    panel.stop();
    host.reset();
    fixture.dispose();
  }
});

test("unsupported or ambiguous panels fail explicitly without touching native buttons and can recover later", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = popoutFixture();
  const doc = fixture.main.window.document;
  const outside = controls(doc);
  outside.className = "unrelated-page";
  const partial = controls(doc);
  partial.querySelector('[aria-label="Mute"]')!.remove();
  const reports: string[] = [];
  const host = new PopoutHost(fixture.webpack, doc, "", () => assert.fail());
  const panel = new UserPanelToggle(
    doc,
    fixture.webpack,
    host,
    () => {},
    (code, message) => reports.push(`${code}: ${message}`),
  );
  try {
    panel.start();
    context.mock.timers.tick(5000);
    assert.equal(panel.diagnostics().phase, "unavailable");
    assert.equal(doc.getElementById(PANEL_BUTTON_ID), null);
    assert.match(reports[0], /user-panel-unavailable/);
    partial.remove();
    const first = controls(doc);
    const second = controls(doc);
    await Promise.resolve();
    context.mock.timers.tick(50);
    assert.equal(doc.getElementById(PANEL_BUTTON_ID), null);
    assert.equal(panel.diagnostics().candidateGroups, 2);
    second.remove();
    await Promise.resolve();
    context.mock.timers.tick(50);
    assert.equal(panel.diagnostics().phase, "attached");
    assert.equal(first.querySelectorAll("button").length, 4);
    assert.equal(outside.querySelectorAll("button").length, 3);
    assert.doesNotMatch(
      JSON.stringify(panel.diagnostics()),
      /Mute|User Settings|unrelated-page/,
    );
  } finally {
    panel.stop();
    host.reset();
    fixture.dispose();
  }
});

test("translated Discord labels are resolved once and excluded from diagnostics", () => {
  const fixture = popoutFixture();
  const doc = fixture.main.window.document;
  const Messages = {
    MUTE: "Silenciar",
    UNMUTE: "Activar micrófono",
    DEAFEN: { format: () => "Ensordecer" },
    UNDEAFEN: "Activar audio",
    USER_SETTINGS: "Ajustes de usuario",
  };
  fixture.webpack.getModule = (filter) =>
    filter({ Messages }) ? { Messages } : undefined;
  controls(doc, ["Silenciar", "Ensordecer", "Ajustes de usuario"]);
  const host = new PopoutHost(fixture.webpack, doc, "", () => assert.fail());
  const panel = new UserPanelToggle(
    doc,
    fixture.webpack,
    host,
    () => {},
    () => assert.fail(),
  );
  try {
    panel.start();
    assert.equal(panel.diagnostics().phase, "attached");
    assert.equal(panel.diagnostics().localizedLabelsResolved, true);
    assert.doesNotMatch(
      JSON.stringify(panel.diagnostics()),
      /Silenciar|Ensordecer|Ajustes/,
    );
  } finally {
    panel.stop();
    host.reset();
    fixture.dispose();
  }
});

test("a conflicting existing element is preserved and installation failure remains local", () => {
  const fixture = popoutFixture();
  const doc = fixture.main.window.document;
  controls(doc);
  const foreign = doc.createElement("div");
  foreign.id = PANEL_BUTTON_ID;
  doc.body.append(foreign);
  const reports: string[] = [];
  const host = new PopoutHost(fixture.webpack, doc, "", () => assert.fail());
  const panel = new UserPanelToggle(
    doc,
    fixture.webpack,
    host,
    () => {},
    (code) => reports.push(code),
  );
  try {
    host.open(() => null, false);
    panel.start();
    assert.equal(panel.diagnostics().phase, "error");
    assert.equal(doc.getElementById(PANEL_BUTTON_ID), foreign);
    assert.equal(host.getSnapshot().phase, "open");
    assert.deepEqual(reports, ["user-panel-setup"]);
  } finally {
    panel.stop();
    host.reset();
    fixture.dispose();
  }
});
