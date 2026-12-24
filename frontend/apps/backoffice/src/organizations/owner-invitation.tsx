import {
  describeError,
  useResendOwnerInvitationMutation,
  useRevokeOwnerInvitationMutation,
  type PlatformOrganization,
} from "@ceiba/api-client";
import { useTranslation } from "@ceiba/i18n";
import { ActionDialog, Button, toast } from "@ceiba/ui";
import { useState } from "react";
import { longDate } from "./format";

/** The owner who has not accepted yet: resend the link, or close it knowing what that implies. */
export function OwnerInvitation({
  organizationId,
  invitation,
}: {
  organizationId: string;
  invitation: NonNullable<PlatformOrganization["owner_invitation"]>;
}) {
  const { t } = useTranslation(["backoffice", "errors"]);
  const resend = useResendOwnerInvitationMutation(organizationId);
  const revoke = useRevokeOwnerInvitationMutation(organizationId);
  const [confirming, setConfirming] = useState(false);
  const expired = invitation.status === "expired";

  const close = (open: boolean) => {
    if (!open) revoke.reset();
    setConfirming(open);
  };

  return (
    <div className="grid gap-3 rounded-xl border p-4 text-sm">
      <div className="grid min-w-0">
        <span className="truncate font-semibold">{invitation.full_name}</span>
        <span className="truncate text-muted-foreground">{invitation.email}</span>
      </div>
      <p className="grid">
        <span className="font-semibold">
          {t(`backoffice:organization.ownerInvitation.${invitation.status}`)}
        </span>
        <span className="text-muted-foreground">
          {t(`backoffice:organization.ownerInvitation.${expired ? "expiredOn" : "expires"}`, {
            date: longDate(invitation.expires_at),
          })}
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          loading={resend.isPending}
          onClick={() =>
            resend.mutate(undefined, {
              onSuccess: () => toast.success(t("backoffice:organization.ownerInvitation.resent")),
            })
          }
        >
          {t("backoffice:organization.ownerInvitation.resend")}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
          {t("backoffice:organization.ownerInvitation.revoke")}
        </Button>
      </div>
      {resend.error ? (
        <p role="alert" className="text-destructive">
          {describeError(resend.error, t)}
        </p>
      ) : null}
      <ActionDialog
        open={confirming}
        onOpenChange={close}
        busy={revoke.isPending}
        title={t("backoffice:organization.ownerInvitation.revokeTitle", {
          email: invitation.email,
        })}
        cancelLabel={t("backoffice:organization.ownerInvitation.cancel")}
        description={
          <div className="grid gap-2">
            <p>{t("backoffice:organization.ownerInvitation.revokeBody")}</p>
            {revoke.error ? (
              <p role="alert" className="text-destructive">
                {describeError(revoke.error, t)}
              </p>
            ) : null}
          </div>
        }
        actions={
          <Button
            variant="destructive"
            loading={revoke.isPending}
            onClick={() => revoke.mutate(undefined, { onSuccess: () => close(false) })}
          >
            {t("backoffice:organization.ownerInvitation.revoke")}
          </Button>
        }
      />
    </div>
  );
}
