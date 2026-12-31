import { call, callable, record, text } from "./api.ts";
import type { Report, UnknownRecord } from "./api.ts";

const ID = /^\d{1,22}$/;
const HASH = /^(a_)?[a-f0-9]{32}$/;

function imageUrl(value: unknown, report: Report): string | null {
  const candidate = text(value);
  if (!candidate) return null;
  try {
    const url = new URL(candidate, "https://discord.com");
    const cdn =
      ["cdn.discordapp.com", "media.discordapp.net"].includes(url.hostname) &&
      /^\/(avatars|guilds|icons|embed\/avatars)\//.test(url.pathname);
    const asset =
      url.hostname === "discord.com" && url.pathname.startsWith("/assets/");
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      (cdn || asset)
    )
      return url.href;
  } catch {
    // Report only a static message, never a URL containing user or guild IDs.
  }
  report(
    "image-url",
    "Discord returned an unsupported image URL. The widget will show initials instead.",
  );
  return null;
}

export function avatarUrl(
  user: UnknownRecord | undefined,
  guildId: string | null,
  report: Report,
): string | null {
  if (callable(user?.getAvatarURL)) {
    try {
      return imageUrl(
        call(user, "getAvatarURL", guildId ?? undefined, 128, false),
        report,
      );
    } catch {
      report(
        "image-avatar",
        "Discord's avatar resolver failed. The widget will use a cached avatar or initials.",
      );
    }
  }
  const id = text(user?.id);
  const hash = text(user?.avatar);
  return id && ID.test(id) && hash && HASH.test(hash)
    ? `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=128`
    : null;
}

export function guildIconUrl(
  guild: UnknownRecord | undefined,
  guildId: string | null,
): string | null {
  const hash = text(guild?.icon);
  return guildId && ID.test(guildId) && hash && HASH.test(hash)
    ? `https://cdn.discordapp.com/icons/${guildId}/${hash}.png?size=128`
    : null;
}

export function activityIcon(
  activity: UnknownRecord,
  application: UnknownRecord | undefined,
): { name: string; iconUrl: string } | null {
  const id = text(activity.application_id);
  if (!id || !ID.test(id)) return null;
  const asset = text(record(activity.assets)?.large_image);
  const icon = text(application?.icon);
  const iconUrl =
    asset && (ID.test(asset) || HASH.test(asset))
      ? `https://cdn.discordapp.com/app-assets/${id}/${asset}.png?size=64`
      : icon && HASH.test(icon)
        ? `https://cdn.discordapp.com/app-icons/${id}/${icon}.png?size=64`
        : null;
  return iconUrl
    ? { name: text(activity.name) ?? "Playing a game", iconUrl }
    : null;
}
