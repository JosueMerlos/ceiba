import type { PlatformOrganization } from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { Badge, initials } from "@ceiba/ui";
import { longDate } from "./format";
import { OwnerInvitationActions } from "./owner-invitation";

/** The owner, or the invitation still waiting for one. */
export function OwnerCard({ organization }: { organization: PlatformOrganization }) {
  const { t } = useTranslation("backoffice");
  const { owner, owner_invitation: invitation } = organization;
  return (
    <section
      className="grid content-start gap-3 rounded-xl border p-4.5"
      aria-labelledby="owner-title"
    >
      <h2 id="owner-title" className="font-bold">
        {t("organization.owner")}
      </h2>
      {owner ? (
        <Owner owner={owner} />
      ) : invitation ? (
        <Invited organizationId={organization.id} invitation={invitation} />
      ) : (
        <p className="text-sm text-muted-foreground">{t("organization.noOwnerNoInvitation")}</p>
      )}
      <p className="text-sm text-muted-foreground">{t("organization.teamNote")}</p>
    </section>
  );
}

function Owner({ owner }: { owner: NonNullable<PlatformOrganization["owner"]> }) {
  const { t } = useTranslation("backoffice");
  const accepted = owner.accepted_at
    ? t("organization.ownerInvitation.acceptedOn", { date: longDate(owner.accepted_at) })
    : null;
  const secondFactor = t(
    owner.two_factor_enabled
      ? "organization.ownerInvitation.twoFactorOn"
      : "organization.ownerInvitation.twoFactorOff",
  );
  return (
    <>
      <Person name={owner.full_name} email={owner.email}>
        <Badge>{t("organization.ownerInvitation.accepted")}</Badge>
      </Person>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {[accepted, secondFactor].filter(Boolean).join(" ")}
      </p>
    </>
  );
}

function Invited({
  organizationId,
  invitation,
}: {
  organizationId: string;
  invitation: NonNullable<PlatformOrganization["owner_invitation"]>;
}) {
  const { t } = useTranslation("backoffice");
  const expired = invitation.status === "expired";
  return (
    <>
      <Person name={invitation.full_name} email={invitation.email}>
        <Badge variant={expired ? "destructive" : "warning"}>
          {t(`organization.ownerInvitation.${invitation.status}`)}
        </Badge>
      </Person>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {t(`organization.ownerInvitation.${expired ? "sentExpired" : "sentPending"}`, {
          sent: longDate(invitation.sent_at),
          date: longDate(invitation.expires_at),
        })}
      </p>
      <OwnerInvitationActions organizationId={organizationId} invitation={invitation} />
    </>
  );
}

function Person({
  name,
  email,
  children,
}: {
  name: string;
  email: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-accent-foreground"
      >
        {initials(name)}
      </span>
      <div className="grid min-w-0 flex-1 text-sm">
        <span className="truncate font-bold">{name}</span>
        <span className="truncate text-muted-foreground">{email}</span>
      </div>
      {children}
    </div>
  );
}
