import {
  formatLongDay,
  formatRecentUse,
  type useTranslation as useTranslationType,
} from "@ceiba/i18n";
import type { ApiKey } from "./api";

type Translate = ReturnType<typeof useTranslationType<"apiKeys">>["t"];

// The keys belong to the organization, not to a branch: dates are read in the viewer's own zone.
export const viewerZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

const DAY = 24 * 3_600_000;

/** Everything a row or a card says about a key. */
export function describeKey(key: ApiKey, t: Translate) {
  const zone = viewerZone();
  const ending = key.expires_at
    ? Math.max(1, Math.ceil((new Date(key.expires_at).getTime() - Date.now()) / DAY))
    : null;
  return {
    name: ending === null ? key.name : t("previous", { name: key.name }),
    mask: `${key.prefix}…`,
    permissions: t(
      key.scopes.includes("write:appointments") ? "permissions.write" : "permissions.read",
    ),
    created: t("createdBy", {
      date: formatLongDay(key.created_at, zone),
      name: key.created_by_name,
    }),
    lastUse: key.last_used_at ? formatRecentUse(key.last_used_at, zone) : null,
    status: ending === null ? t("active") : t("endsIn", { count: ending }),
    ending: ending !== null,
  };
}
