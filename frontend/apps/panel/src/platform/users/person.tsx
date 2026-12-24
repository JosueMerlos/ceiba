import { useTranslation } from "@ceiba/i18n";
import { useState } from "react";
import { Badge, cn } from "@ceiba/ui";
import type { Member, PendingInvitation } from "./api";

const initials = (name: string) =>
  name
    .split(/[\s.@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-8.5 shrink-0 place-items-center rounded-full bg-accent text-xs font-bold text-accent-foreground",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

const DAY = 86_400_000;

export function InvitationStatus({ invitation }: { invitation: PendingInvitation }) {
  const { t } = useTranslation("team");
  const [now] = useState(() => Date.now());
  if (invitation.status === "lapsed") return <Badge variant="outline">{t("status.lapsed")}</Badge>;
  if (invitation.status === "expired")
    return <Badge variant="destructive">{t("status.expired")}</Badge>;
  // Whole days left, so it never reads "0 days" while the link still works.
  const days = Math.max(1, Math.ceil((Date.parse(invitation.expires_at) - now) / DAY));
  return <Badge variant="warning">{t("status.expiresIn", { count: days })}</Badge>;
}

export function TwoFactorStatus({ member }: { member: Member }) {
  const { t } = useTranslation("team");
  if (member.two_factor_enabled) return <Badge>{t("twoFactorOn")}</Badge>;
  return member.two_factor_required ? (
    <Badge variant="warning">{t("twoFactorPending")}</Badge>
  ) : (
    <Badge variant="outline">{t("twoFactorOff")}</Badge>
  );
}
