import { formatDayMonthYear, useTranslation } from "@ceiba/i18n";
import { Button, ConfirmDialog, toast } from "@ceiba/ui";
import { useState } from "react";
import {
  useGrantConsent,
  useRevokeConsent,
  type Consent,
  type ConsentChannel,
  type Customer,
} from "./api";

export const REMINDER_CHANNELS: readonly ConsentChannel[] = ["whatsapp", "email"];

/** The id of a channel's «Aceptó por …» button, so «Completar la ficha» can take the focus there. */
export const grantButtonId = (channel: ConsentChannel) => `reminders-grant-${channel}`;

/** The consent in force for each channel, if any: the history also carries the withdrawn ones. */
export function currentConsents(consents: readonly Consent[] | undefined) {
  const current = new Map<ConsentChannel, Consent>();
  for (const consent of consents ?? []) {
    if (consent.revoked_at === null && !current.has(consent.channel))
      current.set(consent.channel, consent);
  }
  return current;
}

interface Props {
  branchId: string;
  customer: Customer;
  current: Map<ConsentChannel, Consent>;
  canEdit: boolean;
  timeZone: string;
}

/**
 * Whether the customer accepted reminders, per channel. Staff record the acceptance the customer gave them («Aceptó por
 * WhatsApp») and can withdraw it; without a consent in force no reminder is sent on that channel.
 */
export function CustomerReminders({ branchId, customer, current, canEdit, timeZone }: Props) {
  const { t } = useTranslation(["customers", "common"]);
  const grant = useGrantConsent(branchId, customer.id);
  const revoke = useRevokeConsent(branchId, customer.id);
  const [withdrawing, setWithdrawing] = useState<Consent | null>(null);
  const missing = REMINDER_CHANNELS.filter((channel) => !current.has(channel));

  function accept(channel: ConsentChannel) {
    grant.mutate(channel, {
      onSuccess: () => toast.success(t(`profile.reminders.granted.${channel}`)),
      onError: () => toast.error(t("profile.reminders.grantFailed")),
    });
  }

  function withdraw(consent: Consent) {
    revoke.mutate(consent.id, {
      onSuccess: () => toast.success(t(`profile.reminders.revoked.${consent.channel}`)),
      onError: () => toast.error(t("profile.reminders.revokeFailed")),
    });
  }

  return (
    <>
      {current.size === 0 && canEdit ? (
        <p className="text-[0.8125rem] text-muted-foreground">{t("profile.reminders.none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {REMINDER_CHANNELS.map((channel) => {
            const consent = current.get(channel);
            return (
              <li key={channel} className="flex min-h-6 items-center gap-2">
                <span
                  aria-hidden="true"
                  className={
                    consent
                      ? "size-2 shrink-0 rounded-full bg-primary"
                      : "size-2 shrink-0 rounded-full border-[1.5px] border-muted-foreground/60"
                  }
                />
                <span className="flex-1">{t(`profile.reminders.${channel}`)}</span>
                <span className="text-xs text-muted-foreground">
                  {consent
                    ? t("profile.reminders.acceptedOn", {
                        date: formatDayMonthYear(consent.granted_at, timeZone),
                      })
                    : t("profile.reminders.noConsent")}
                </span>
                {consent && canEdit ? (
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={t(`profile.reminders.revokeLabel.${channel}`)}
                    className="h-6 rounded-md px-1.5 text-xs font-semibold text-muted-foreground hover:text-destructive"
                    disabled={revoke.isPending}
                    onClick={() => setWithdrawing(consent)}
                  >
                    {t("profile.reminders.revoke")}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && missing.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {missing.map((channel) => {
            const unreachable = channel === "email" && !customer.email;
            const hintId = `${grantButtonId(channel)}-hint`;
            return (
              <Button
                key={channel}
                id={grantButtonId(channel)}
                type="button"
                variant="outline"
                className="h-8 rounded-lg px-3 text-[0.8125rem] font-semibold"
                disabled={unreachable || grant.isPending}
                aria-describedby={unreachable ? hintId : undefined}
                onClick={() => accept(channel)}
              >
                {t(`profile.reminders.grant.${channel}`)}
              </Button>
            );
          })}
        </div>
      ) : null}
      {canEdit && missing.includes("email") && !customer.email ? (
        <p id={`${grantButtonId("email")}-hint`} className="text-xs text-muted-foreground">
          {t("profile.reminders.needsEmail")}
        </p>
      ) : null}

      <ConfirmDialog
        open={withdrawing !== null}
        onOpenChange={(open) => {
          if (!open) setWithdrawing(null);
        }}
        title={withdrawing ? t(`profile.reminders.revokeTitle.${withdrawing.channel}`) : ""}
        description={
          withdrawing ? t(`profile.reminders.revokeDescription.${withdrawing.channel}`) : ""
        }
        confirmLabel={t("profile.reminders.revoke")}
        cancelLabel={t("common:cancel")}
        onConfirm={() => {
          if (withdrawing) withdraw(withdrawing);
        }}
      />
    </>
  );
}
