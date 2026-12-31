import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";

const { version } = JSON.parse(
  await readFile(new URL("../package.json", import.meta.url), "utf8"),
);

await build({
  entryPoints: ["src/entry.cjs"],
  outfile: "dist/DiscordVoiceWidget.plugin.js",
  bundle: true,
  platform: "browser",
  format: "cjs",
  target: "es2022",
  minify: false,
  sourcemap: false,
  legalComments: "inline",
  define: { __VERSION__: JSON.stringify(version) },
  banner: {
    js: `/**
 * @name DiscordVoiceWidget
 * @author darkocejkov
 * @version ${version}
 * @description A local, styled desktop popout for Discord microphone and call status.
 */
// Popout integration researched using Snusene's MiniChat as reference.
// Reference: https://github.com/Snusene/BetterDiscordPlugins/blob/481cb38f510b39a768d78ec1c43bcfdda258735b/MiniChat/MiniChat.plugin.js`,
  },
});
const commonjs = { exports: {} };
runInNewContext(
  await readFile(
    new URL("../dist/DiscordVoiceWidget.plugin.js", import.meta.url),
    "utf8",
  ),
  { module: commonjs, exports: commonjs.exports },
  { timeout: 1000 },
);
const Plugin = commonjs.exports;
assert.equal(typeof Plugin, "function", "BetterDiscord must receive a class");
assert.equal(typeof Plugin.prototype.start, "function");
assert.equal(typeof Plugin.prototype.stop, "function");
console.log("Built dist\\DiscordVoiceWidget.plugin.js");
