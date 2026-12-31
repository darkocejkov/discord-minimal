import { test } from "node:test";
import assert from "node:assert/strict";
import { activityIcon, avatarUrl, guildIconUrl } from "../src/images.ts";

const hash = "0123456789abcdef0123456789abcdef";

test("avatar resolution preserves the Discord model receiver and guild context", () => {
  const user = {
    id: "123",
    getAvatarURL(guild: unknown, size: unknown, animated: unknown) {
      assert.equal(this, user);
      assert.equal(guild, "456");
      assert.equal(size, 128);
      assert.equal(animated, false);
      return `https://cdn.discordapp.com/guilds/456/users/${this.id}/avatars/${hash}.png?size=64`;
    },
  };
  assert.match(
    avatarUrl(user, "456", () => assert.fail()) ?? "",
    /\/guilds\/456\/users\/123\/avatars\//,
  );
  assert.equal(
    avatarUrl({ getAvatarURL: () => "/assets/default.webp" }, null, () =>
      assert.fail(),
    ),
    "https://discord.com/assets/default.webp",
  );
});

test("cached image hashes use Discord CDN and absent images use initials", () => {
  assert.equal(
    avatarUrl({ id: "123", avatar: hash }, null, () => assert.fail()),
    `https://cdn.discordapp.com/avatars/123/${hash}.png?size=128`,
  );
  assert.equal(
    guildIconUrl({ icon: `a_${hash}` }, "456"),
    `https://cdn.discordapp.com/icons/456/a_${hash}.png?size=128`,
  );
  assert.equal(
    avatarUrl(undefined, null, () => assert.fail()),
    null,
  );
  assert.equal(guildIconUrl({ icon: null }, "456"), null);
  assert.equal(guildIconUrl({ icon: "../unexpected" }, "456"), null);
});

test("untrusted image origins and resolver failures never expose identities in reports", () => {
  const reports: string[] = [];
  const report = (code: string, message: string) =>
    reports.push(`${code}: ${message}`);
  for (const url of [
    "https://example.com/private-avatar",
    "https://cdn.discordapp.com.example.com/avatars/private-avatar",
    "http://cdn.discordapp.com/avatars/private-avatar",
    "data:image/svg+xml,private-avatar",
    "https://user:password@cdn.discordapp.com/avatars/private-avatar",
  ]) {
    assert.equal(avatarUrl({ getAvatarURL: () => url }, null, report), null);
  }
  assert.equal(
    avatarUrl(
      {
        id: "123",
        avatar: hash,
        getAvatarURL: () => {
          throw new Error("private-avatar");
        },
      },
      null,
      report,
    ),
    `https://cdn.discordapp.com/avatars/123/${hash}.png?size=128`,
  );
  assert.equal(reports.length, 6);
  assert.doesNotMatch(
    JSON.stringify(reports),
    /private-avatar|123|password|example\.com/,
  );
});

test("activity icons use cached Discord assets without external image URLs", () => {
  const game = {
    application_id: "123",
    name: "Fixture game",
    assets: { large_image: "456" },
  };
  assert.equal(
    activityIcon(game, undefined)?.iconUrl,
    "https://cdn.discordapp.com/app-assets/123/456.png?size=64",
  );
  assert.equal(
    activityIcon({ ...game, assets: null }, { icon: hash })?.iconUrl,
    `https://cdn.discordapp.com/app-icons/123/${hash}.png?size=64`,
  );
  assert.equal(
    activityIcon({ ...game, application_id: "../unexpected" }, { icon: hash }),
    null,
  );
  assert.equal(
    activityIcon(
      { ...game, assets: { large_image: "https://example.com/image.png" } },
      undefined,
    ),
    null,
  );
});
