import type { PlatformOrganizationSummary } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Badge } from "@ceiba/ui";
import { daysUntil } from "./format";

/** The state of the owner's invitation, in the list's words. An owner with no open invitation accepted it. */
export function InvitationBadge({
  invitation,
}: {
  invitation: PlatformOrganizationSummary["owner_invitation"];
}) {
  const { t } = useTranslation("backoffice");
  if (!invitation) return <Badge>{t("organizations.invitation.accepted")}</Badge>;
  if (invitation.status === "expired") {
    return <Badge variant="destructive">{t("organizations.invitation.expired")}</Badge>;
  }
  const days = daysUntil(invitation.expires_at);
  return (
    <Badge variant="warning">
      {days === 0
        ? t("organizations.invitation.pendingToday")
        : t("organizations.invitation.pending", { count: days })}
    </Badge>
  );
}
