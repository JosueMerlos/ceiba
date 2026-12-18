import { formatTime, useTranslation } from "@ceiba/i18n";
import { useId, useState } from "react";
import { cancelManaged, type ManagedAppointment } from "../api/manage-api";
import { BookingColumn } from "../booking/booking-column";
import { BottomSheet } from "../booking/bottom-sheet";
import { ChatIcon, CheckIcon, ClockIcon, PhoneIcon } from "../booking/icons";
import { AppointmentSummary } from "../booking/appointment-summary";
import { ui } from "../booking/ui";
import { dayWithMonth, longDay, nationalPhone, telLink, whatsappLink } from "../flow/format";
import { localDay } from "../flow/model";
import { newIdempotencyKey } from "../flow/use-booking-flow";
import { BookingLink } from "./booking-link";
import type { ManageContext } from "./manage-app";
import { appointmentSentence, limitWhen } from "./manage-format";
import { companyName, ManageHeader } from "./manage-header";
import { RemindersSection } from "./reminders-section";

/** The appointment as its customer sees it, with what they may still do from the link. */
export function AppointmentView({
  context,
  appointment,
  justMoved,
  onReschedule,
  onCancelled,
}: {
  context: ManageContext;
  appointment: ManagedAppointment;
  justMoved: boolean;
  onReschedule: () => void;
  onCancelled: (appointment: ManagedAppointment) => void;
}) {
  const { t } = useTranslation("booking");
  const [sheetKey, setSheetKey] = useState<string | null>(null);
  const zone = appointment.branch.time_zone;
  const day = localDay(appointment.starts_at, zone);
  const isToday = day === localDay(context.now, zone);
  const phone = appointment.branch.phone_e164;
  const window = appointment.cancellation_window_hours;
  // Inside the window the link can always cancel; moving also needs public booking open, so it implies this.
  const changeable = appointment.can_cancel;

  return (
    <BookingColumn header={<ManageHeader context={context} subtitle={t("manage.headerView")} />}>
      <div className="flex flex-col gap-4 px-4 pt-5 pb-6">
        {justMoved && (
          <p
            role="status"
            className="m-0 flex gap-2.5 rounded-xl bg-primary/10 px-3.5 py-3 text-sm leading-snug text-foreground"
          >
            <span className="mt-px text-primary">
              <CheckIcon size={18} stroke={2.4} />
            </span>
            <span>{t("manage.moved")}</span>
          </p>
        )}

        <div className="flex flex-col gap-1.5">
          <StatusPill status={appointment.status} />
          <h1 className="m-0 font-display text-2xl leading-tight font-semibold">
            {isToday ? t("manage.todayDay", { day: dayWithMonth(day) }) : longDay(day)}
          </h1>
          <p className="m-0 text-lg font-bold">
            {t("manage.timeRange", {
              start: formatTime(appointment.starts_at, zone),
              end: formatTime(appointment.ends_at, zone),
            })}
          </p>
        </div>

        <AppointmentSummary
          appointment={appointment}
          className="rounded-[14px] border border-border px-3.5"
        />

        {changeable ? (
          <div className="flex flex-col gap-2.5">
            {appointment.can_reschedule && (
              <button type="button" onClick={onReschedule} className={ui.primary}>
                {t("manage.move")}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSheetKey(newIdempotencyKey())}
              className="flex h-12 w-full items-center justify-center rounded-xl border border-destructive/30 bg-background text-[15px] font-bold text-destructive"
            >
              {t("manage.cancel")}
            </button>
            <p className="m-0 text-center text-[13px] leading-snug text-muted-foreground">
              {window === 0
                ? t("manage.limitZero")
                : t("manage.limit", { count: window, when: limitWhen(t, appointment) })}
            </p>
          </div>
        ) : (
          <div
            role="note"
            className="flex flex-col gap-2.5 rounded-xl bg-warning p-3.5 text-warning-foreground"
          >
            <span className="flex gap-2.5 text-sm leading-snug">
              <span className="mt-px">
                <ClockIcon />
              </span>
              <span>
                <strong>{t("manage.outsideStrong", { count: window })}</strong>{" "}
                {t("manage.outsideText", {
                  name: companyName(context.page) || appointment.branch.name,
                })}
              </span>
            </span>
            {phone && <ContactButtons phone={phone} />}
          </div>
        )}

        <BookingLink
          slug={context.slug}
          className={`${ui.link} flex items-center justify-center self-center`}
        >
          {t("manage.bookAnother")}
        </BookingLink>

        {appointment.reminders && (
          <RemindersSection context={context} reminders={appointment.reminders} />
        )}

        {phone && (
          <p className="m-0 text-center text-[13px] text-muted-foreground">
            {t("manage.doubts")}{" "}
            <a href={telLink(phone)} className="font-bold text-primary">
              {t("manage.doubtsCall", { phone: nationalPhone(phone) })}
            </a>
          </p>
        )}
      </div>

      <CancelSheet
        context={context}
        appointment={appointment}
        idempotencyKey={sheetKey}
        onClose={() => setSheetKey(null)}
        onCancelled={onCancelled}
      />
    </BookingColumn>
  );
}

function StatusPill({ status }: { status: ManagedAppointment["status"] }) {
  const { t } = useTranslation("booking");
  const label =
    status === "confirmed" ? t("manage.status.confirmed") : t("manage.status.scheduled");
  return (
    <span className="flex h-[26px] items-center gap-1.5 self-start rounded-full bg-primary/10 px-2.5 text-[13px] font-bold text-foreground">
      <span aria-hidden="true" className="size-[7px] rounded-full bg-primary" />
      {label}
    </span>
  );
}

/** Call or write to the branch: the way out when the link can no longer change the appointment. */
export function ContactButtons({ phone }: { phone: string }) {
  const { t } = useTranslation("booking");
  return (
    <>
      <a href={telLink(phone)} className={`${ui.primary} h-12 text-[15px]`}>
        <PhoneIcon />
        {t("manage.call", { phone: nationalPhone(phone) })}
      </a>
      <a
        href={whatsappLink(phone)}
        target="_blank"
        rel="noopener noreferrer"
        className={ui.secondary}
      >
        <ChatIcon />
        {t("manage.whatsapp")}
      </a>
    </>
  );
}

function CancelSheet({
  context,
  appointment,
  idempotencyKey,
  onClose,
  onCancelled,
}: {
  context: ManageContext;
  appointment: ManagedAppointment;
  idempotencyKey: string | null;
  onClose: () => void;
  onCancelled: (appointment: ManagedAppointment) => void;
}) {
  const { t } = useTranslation("booking");
  const describedBy = useId();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const cancel = async () => {
    if (!idempotencyKey || busy) return;
    setBusy(true);
    setFailed(false);
    const result = await cancelManaged(context.slug, context.token, idempotencyKey);
    setBusy(false);
    if (result.status === "ready") onCancelled(result.appointment);
    else if (result.status === "invalid") context.invalid();
    else if (result.status === "outside" || result.status === "closed") {
      onClose();
      context.reload();
    } else setFailed(true);
  };

  return (
    <BottomSheet
      open={idempotencyKey !== null}
      title={t("manage.sheetTitle")}
      onClose={onClose}
      role="alertdialog"
      describedBy={describedBy}
    >
      <p id={describedBy} className="m-0 text-sm leading-normal text-muted-foreground">
        {t("manage.sheetText", { appointment: appointmentSentence(t, appointment) })}
      </p>
      {failed && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {t("manage.cancelFailed")}
        </p>
      )}
      <button
        type="button"
        onClick={cancel}
        aria-busy={busy}
        className="flex h-13 w-full items-center justify-center rounded-xl bg-destructive text-base font-bold text-destructive-foreground"
      >
        {t("manage.sheetConfirm")}
      </button>
      <button type="button" onClick={onClose} className={ui.secondary}>
        {t("manage.sheetKeep")}
      </button>
    </BottomSheet>
  );
}
