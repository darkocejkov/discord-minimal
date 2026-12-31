import { test } from "node:test";
import assert from "node:assert/strict";
import { ThemeSync } from "../src/theme.ts";
import { PopoutHost } from "../src/popout.ts";
import { popoutFixture } from "./fixtures.ts";

test("theme tokens update without copying remote styles and restore on cleanup", async (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const fixture = popoutFixture();
  const source = fixture.main.window.document;
  const target = fixture.child.window.document;
  source.body.style.setProperty("--background-primary", "#f5f5f5");
  source.body.style.setProperty("--font-primary", '"Fixture Font", sans-serif');
  source.body.style.colorScheme = "light";
  source.body.insertAdjacentHTML(
    "beforeend",
    "<bd-head><bd-themes><style>body { --text-normal: #151515; }</style></bd-themes></bd-head>",
  );
  target.documentElement.style.setProperty(
    "--dvw-ink",
    "original",
    "important",
  );
  const sync = new ThemeSync(source, target, () =>
    assert.fail("Theme sync failed"),
  );
  const flush = async () => {
    await Promise.resolve();
    context.mock.timers.tick(50);
  };
  try {
    sync.start();
    const style = target.documentElement.style;
    assert.equal(style.getPropertyValue("--dvw-background"), "#f5f5f5");
    assert.equal(style.getPropertyValue("--dvw-ink"), "#151515");
    assert.equal(
      style.getPropertyValue("--dvw-font"),
      '"Fixture Font", sans-serif',
    );
    assert.equal(style.getPropertyValue("--dvw-color-scheme"), "light");
    assert.equal(target.querySelectorAll("style, link").length, 0);
    source.querySelector("bd-themes style")!.textContent =
      "body { --text-normal: #252525; }";
    await flush();
    assert.equal(style.getPropertyValue("--dvw-ink"), "#252525");
    source.querySelector("bd-themes style")!.remove();
    source.body.style.removeProperty("--background-primary");
    await flush();
    assert.equal(style.getPropertyValue("--dvw-background"), "");
    sync.stop();
    assert.equal(style.getPropertyValue("--dvw-ink"), "original");
    assert.equal(style.getPropertyPriority("--dvw-ink"), "important");
    source.body.style.setProperty("--background-primary", "#ffffff");
    await flush();
    assert.equal(style.getPropertyValue("--dvw-background"), "");
  } finally {
    sync.stop();
    fixture.dispose();
  }
});

test("theme preference applies to the owned popout and cleans up on close", () => {
  const fixture = popoutFixture();
  const source = fixture.main.window.document;
  const target = fixture.child.window.document;
  source.body.style.setProperty("--background-primary", "#101010");
  const host = new PopoutHost(fixture.webpack, source, "", () => assert.fail());
  try {
    host.setThemeEnabled(false);
    host.open(() => null, false);
    host.attachDocument(target);
    const style = target.documentElement.style;
    assert.equal(style.getPropertyValue("--dvw-background"), "");
    host.setThemeEnabled(true);
    assert.equal(style.getPropertyValue("--dvw-background"), "#101010");
    assert.equal(
      source.documentElement.style.getPropertyValue("--dvw-background"),
      "",
    );
    host.setThemeEnabled(false);
    assert.equal(style.getPropertyValue("--dvw-background"), "");
    host.setThemeEnabled(true);
    host.close();
    assert.equal(style.getPropertyValue("--dvw-background"), "");
    assert.throws(() => host.attachDocument(source));
  } finally {
    host.reset();
    fixture.dispose();
  }
});

test("theme read failure is explicit and leaves the working popout open", () => {
  const fixture = popoutFixture();
  const reports: string[] = [];
  fixture.main.window.getComputedStyle = () => {
    throw new Error("private theme contents");
  };
  const host = new PopoutHost(
    fixture.webpack,
    fixture.main.window.document,
    "",
    (code, message) => reports.push(`${code}: ${message}`),
  );
  try {
    host.open(() => null, false);
    host.attachDocument(fixture.child.window.document);
    assert.equal(host.getSnapshot().phase, "open");
    assert.equal(reports.length, 1);
    assert.match(reports[0], /theme-sync/);
    assert.doesNotMatch(reports[0], /private theme contents/);
    assert.equal(
      fixture.child.window.document.documentElement.style.getPropertyValue(
        "--dvw-background",
      ),
      "",
    );
  } finally {
    host.reset();
    fixture.dispose();
  }
});
