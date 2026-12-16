import { useTranslation } from "@ceiba/i18n";
import { useState } from "react";
import { type ManagedReminders, type ReminderChannel, setManagedReminder } from "../api/manage-api";
import { newIdempotencyKey } from "../flow/use-booking-flow";
import type { ManageContext } from "./manage-app";
import { reminderOffsets } from "./manage-format";

/**
 * One block per reminder channel the customer can receive: what is on, and the control to stop it or turn it on again.
 * Each change is its own request; the link still works afterwards.
 */
export function RemindersSection({
  context,
  reminders: initial,
}: {
  context: ManageContext;
  reminders: ManagedReminders;
}) {
  const [reminders, setReminders] = useState(initial);
  const [stopped, setStopped] = useState<ReadonlySet<ReminderChannel>>(new Set());

  return (
    <>
      {reminders.channels.map(({ channel, enabled }) => (
        <ChannelBlock
          key={channel}
          channel={channel}
          enabled={enabled}
          stopped={stopped.has(channel)}
          reminders={reminders}
          onChange={async (on) => {
            const result = await setManagedReminder(
              context.slug,
              context.token,
              channel,
              on,
              newIdempotencyKey(),
            );
            if (result.status === "invalid") {
              context.invalid();
              return false;
            }
            if (result.status !== "ready") return false;
            setReminders(result.reminders);
            setStopped((current) => {
              const next = new Set(current);
              if (on) next.delete(channel);
              else next.add(channel);
              return next;
            });
            return true;
          }}
        />
      ))}
    </>
  );
}

function ChannelBlock({
  channel,
  enabled,
  stopped,
  reminders,
  onChange,
}: {
  channel: ReminderChannel;
  enabled: boolean;
  stopped: boolean;
  reminders: ManagedReminders;
  onChange: (on: boolean) => Promise<boolean>;
}) {
  const { t } = useTranslation("booking");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const titleId = `manage-reminders-${channel}`;
  const when = reminderOffsets(t, reminders.offsets_minutes);

  const change = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const done = await onChange(on);
    setBusy(false);
    setFailed(!done);
  };

  // The board's "Dejar de recibirlos" style: a quiet text button. "Volver a activar" follows it.
  const control =
    "min-h-11 self-start border-0 bg-transparent px-0.5 text-sm font-bold text-primary";
  const text = "m-0 text-[13px] leading-snug text-muted-foreground";

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-1.5 rounded-xl border border-border p-3.5"
    >
      <h2 id={titleId} className="m-0 text-sm font-bold">
        {t(channel === "whatsapp" ? "manage.reminders.whatsapp" : "manage.reminders.email")}
      </h2>
      {enabled ? (
        <>
          <p className={text}>
            {channel === "whatsapp"
              ? t("manage.reminders.onWhatsapp", { phone: reminders.phone, when })
              : t("manage.reminders.onEmail", { when })}
          </p>
          <button type="button" onClick={() => change(false)} aria-busy={busy} className={control}>
            {t("manage.reminders.stop")}
          </button>
        </>
      ) : (
        <>
          <p role={stopped ? "status" : undefined} className={text}>
            {stopped ? t("manage.reminders.stopped") : t("manage.reminders.off")}
          </p>
          <button type="button" onClick={() => change(true)} aria-busy={busy} className={control}>
            {t("manage.reminders.restart")}
          </button>
        </>
      )}
      {failed && (
        <p role="alert" className="m-0 text-[13px] text-destructive">
          {t("manage.reminders.failed")}
        </p>
      )}
    </section>
  );
}
