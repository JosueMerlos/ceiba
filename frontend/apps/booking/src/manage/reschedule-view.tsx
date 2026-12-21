import { formatDuration, formatList, formatTime, useTranslation } from "@ceiba/i18n";
import { useEffect, useState } from "react";
import {
  fetchManagedAvailability,
  type ManagedAppointment,
  rescheduleManaged,
} from "../api/manage-api";
import { isAbort } from "../api/public-api";
import { BookingColumn } from "../booking/booking-column";
import { DayStrip } from "../booking/day-strip";
import { AlertIcon } from "../booking/icons";
import { TimeSlots } from "../booking/time-slots";
import { step, ui } from "../booking/ui";
import { useWideScreen } from "../booking/use-wide-screen";
import { WeekDays } from "../booking/week-days";
import { WideBesideCard } from "../booking/wide-layout";
import { dayName, firstName, monthHeading, shortDay } from "../flow/format";
import { addDays, dayStrip, localDay, type Slot, STRIP_DAYS } from "../flow/model";
import { ANYONE, newIdempotencyKey } from "../flow/use-booking-flow";
import type { ManageContext } from "./manage-app";
import { ManageCard } from "./manage-card";
import { durationMinutes } from "./manage-format";
import { companyName, ManageHeader } from "./manage-header";

type Availability = { key: string; status: "loading" | "ready" | "error"; slots: Slot[] };

/**
 * A new day and time for the same services at the same branch, with the same professional or anyone free. The current
 * appointment stands until the change is confirmed; the answer carries the new link.
 */
export function RescheduleView({
  context,
  appointment,
  onBack,
  onMoved,
}: {
  context: ManageContext;
  appointment: ManagedAppointment;
  onBack: () => void;
  onMoved: (appointment: ManagedAppointment, token: string) => void;
}) {
  const { t } = useTranslation("booking");
  const wide = useWideScreen();
  const zone = appointment.branch.time_zone;
  const today = localDay(context.now, zone);
  const own = appointment.professional;
  const branch = context.page?.branches.find((candidate) => candidate.id === appointment.branch.id);
  const strip = branch
    ? dayStrip(today, branch.weekly_hours)
    : Array.from({ length: STRIP_DAYS }, (_, index) => ({
        day: addDays(today, index),
        today: index === 0,
        closed: false,
      }));

  const [professionalId, setProfessionalId] = useState(own.id);
  const [day, setDay] = useState(() => {
    const current = localDay(appointment.starts_at, zone);
    return strip.some((entry) => entry.day === current) ? current : today;
  });
  const [chosen, setChosen] = useState<Slot | null>(null);
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<"taken" | "rejected" | null>(null);
  // Public booking closed after the page opened: the link still cancels, but there is nothing to move to.
  const [closed, setClosed] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // One key per chosen slot: a retry of the same change is the same request, a new slot is a new one.
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [round, setRound] = useState(0);
  const [availability, setAvailability] = useState<Availability>({
    key: "",
    status: "loading",
    slots: [],
  });
  const queryKey = `${professionalId}|${today}|${round}`;

  useEffect(() => {
    const controller = new AbortController();
    fetchManagedAvailability(
      context.slug,
      context.token,
      { professionalId, from: today, to: addDays(today, STRIP_DAYS - 1) },
      controller.signal,
    )
      .then((result) => {
        if (result.status === "ready") {
          setAvailability({ key: queryKey, status: "ready", slots: result.slots });
        } else if (result.status === "closed") setClosed(true);
        else if (result.status === "invalid") context.invalid();
        else setAvailability({ key: queryKey, status: "error", slots: [] });
      })
      .catch((error: unknown) => {
        if (!isAbort(error)) setAvailability({ key: queryKey, status: "error", slots: [] });
      });
    return () => controller.abort();
    // `queryKey` stands for the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.slug, context.token, queryKey]);

  const slots = availability.slots.filter(
    (slot) => !taken.has(slot.starts_at) && slot.starts_at !== appointment.starts_at,
  );
  const minutes = durationMinutes(appointment);
  const pick = (slot: Slot | null) => {
    setChosen(slot);
    setIdempotencyKey(newIdempotencyKey());
    setFailed(false);
  };

  const confirm = async () => {
    if (!chosen || busy) return;
    setBusy(true);
    setFailed(false);
    const result = await rescheduleManaged(
      context.slug,
      context.token,
      { startsAt: chosen.starts_at, professionalId: chosen.professional_id },
      idempotencyKey,
    );
    setBusy(false);
    if (result.status === "moved") onMoved(result.appointment, result.token);
    else if (result.status === "taken" || result.status === "rejected") {
      setTaken((current) => new Set(current).add(chosen.starts_at));
      setNotice(result.status);
      pick(null);
      setRound((value) => value + 1);
    } else if (result.status === "invalid") context.invalid();
    else if (result.status === "outside") context.reload();
    else if (result.status === "closed") setClosed(true);
    else setFailed(true);
  };

  const pickDay = (next: string) => {
    setDay(next);
    pick(null);
  };
  const chosenEnd = (slot: Slot) =>
    new Date(Date.parse(slot.starts_at) + minutes * 60_000).toISOString();
  const chosenWho = (slot: Slot) =>
    t("manage.withOne", {
      name:
        context.page?.professionals.find((person) => person.id === slot.professional_id)
          ?.display_name ??
        (slot.professional_id === own.id ? own.display_name : t("manage.anyone")),
    });
  const failedAlert = failed && (
    <p role="alert" className="m-0 text-sm text-destructive">
      {t("manage.moveFailed")}
    </p>
  );
  const confirmButton = (
    <button
      type="button"
      onClick={confirm}
      aria-disabled={!chosen}
      aria-busy={busy}
      className={chosen ? ui.primary : ui.primaryOff}
    >
      {t("manage.confirm")}
    </button>
  );

  const noticeAlert = notice && (
    <p
      role="alert"
      className="m-0 flex gap-2.5 rounded-xl bg-warning px-3.5 py-3 text-sm leading-snug text-warning-foreground"
    >
      <AlertIcon />
      <span>
        {notice === "taken" ? (
          <>
            <strong>{t("schedule.conflictStrong")}</strong> {t("manage.conflictText")}
          </>
        ) : (
          <>
            <strong>{t("manage.rejectedStrong")}</strong> {t("manage.rejectedText")}
          </>
        )}
      </span>
    </p>
  );
  const whoSection = (
    <section aria-labelledby="manage-h-who" className="flex flex-col gap-2">
      <h2 id="manage-h-who" className={ui.section}>
        {t("schedule.who")}
      </h2>
      <div className="flex gap-2">
        {[
          { id: own.id, label: t("manage.withOne", { name: firstName(own.display_name) }) },
          { id: ANYONE, label: t("manage.anyone") },
        ].map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={professionalId === option.id}
            onClick={() => {
              if (professionalId === option.id) return;
              setProfessionalId(option.id);
              pick(null);
            }}
            className={`h-11 rounded-full px-4 text-sm font-semibold ${
              professionalId === option.id
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-background text-foreground"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </section>
  );
  const moveText = t("manage.moveText", {
    services: formatList(appointment.services.map((service) => service.name)),
    duration: formatDuration(minutes),
  });
  const timeSlots = (wideGrid: boolean) => (
    <TimeSlots
      status={availability.status}
      slots={slots}
      day={day}
      zone={zone}
      isChosen={(slot) =>
        chosen?.starts_at === slot.starts_at && chosen.professional_id === slot.professional_id
      }
      onPick={pick}
      onDay={(next) => {
        setDay(next);
        pick(null);
      }}
      onRetry={() => setRound((value) => value + 1)}
      wideGrid={wideGrid}
      emptyTitle={t("schedule.noSlotsAnyone", { day: dayName(day) })}
    />
  );

  const footer = (
    <div className="flex flex-col gap-2.5 px-4 pt-3 pb-4">
      <div data-testid="manage-footer-status" aria-live="polite" className="flex flex-col gap-0.5">
        {chosen ? (
          <>
            <span className="text-[15px] font-bold">
              {t("manage.chosen", {
                day: shortDay(chosen.starts_at, zone),
                start: formatTime(chosen.starts_at, zone),
                end: formatTime(chosenEnd(chosen), zone),
              })}
            </span>
            <span className={ui.hint}>{chosenWho(chosen)}</span>
          </>
        ) : (
          <>
            <span className="text-[15px] font-bold">{t("manage.pick")}</span>
            <span className={ui.hint}>{t("manage.keeps")}</span>
          </>
        )}
      </div>
      {failedAlert}
      {confirmButton}
    </div>
  );

  if (closed) {
    // Back re-reads the appointment, so the page no longer offers to move it.
    return (
      <BookingColumn
        header={
          <ManageHeader
            context={context}
            subtitle={t("manage.headerMove")}
            onBack={context.reload}
          />
        }
      >
        <div role="alert" className="flex flex-col gap-2 px-4 pt-5 pb-6">
          <h1 className={ui.heading}>{t("manage.closedTitle")}</h1>
          <p className="m-0 text-[15px] leading-normal text-muted-foreground">
            {t("manage.closedText", {
              name: companyName(context.page) || appointment.branch.name,
            })}
          </p>
        </div>
      </BookingColumn>
    );
  }

  if (wide)
    return (
      <WideBesideCard
        header={
          <ManageHeader context={context} subtitle={t("manage.headerMove")} onBack={onBack} />
        }
        card={
          <ManageCard title={t("manage.cardMoveTitle")} phone={appointment.branch.phone_e164}>
            <div className="flex flex-col gap-1 border-b border-border pb-3">
              <span className={ui.hint}>{t("manage.cardNow")}</span>
              <s className="font-semibold text-muted-foreground">
                {t("manage.slotWhen", {
                  day: shortDay(appointment.starts_at, zone),
                  start: formatTime(appointment.starts_at, zone),
                  end: formatTime(appointment.ends_at, zone),
                })}
              </s>
            </div>
            {/* The card stands in for the phone's footer, so this line is the screen's only live region. */}
            <div
              data-testid="manage-footer-status"
              aria-live="polite"
              className="flex flex-col gap-1"
            >
              <span className={ui.hint}>{t("manage.cardNew")}</span>
              {chosen ? (
                <>
                  <span className="text-[17px] font-bold">
                    {t("manage.slotWhen", {
                      day: shortDay(chosen.starts_at, zone),
                      start: formatTime(chosen.starts_at, zone),
                      end: formatTime(chosenEnd(chosen), zone),
                    })}
                  </span>
                  <span className="text-sm text-muted-foreground">{chosenWho(chosen)}</span>
                </>
              ) : (
                <span className="text-[17px] font-bold text-muted-foreground">
                  {t("manage.pick")}
                </span>
              )}
            </div>
            {failedAlert}
            {confirmButton}
            <p className="m-0 text-[13px] text-muted-foreground">{t("manage.keeps")}</p>
          </ManageCard>
        }
      >
        <div className="flex flex-col gap-1.5">
          <h1 className={step.heading}>{t("manage.moveTitle")}</h1>
          <p className="m-0 leading-snug text-muted-foreground">{moveText}</p>
        </div>
        {noticeAlert}
        {whoSection}
        <section aria-labelledby="booking-h-day" className="flex flex-col gap-2.5">
          <WeekDays days={strip} selected={day} onPick={pickDay} />
        </section>
        <section aria-labelledby="manage-h-time" className="flex flex-col gap-3">
          <h2 id="manage-h-time" className={step.section}>
            {t("schedule.time")}
          </h2>
          {timeSlots(true)}
        </section>
      </WideBesideCard>
    );

  return (
    <BookingColumn
      header={<ManageHeader context={context} subtitle={t("manage.headerMove")} onBack={onBack} />}
      footer={footer}
    >
      <div className="flex flex-col gap-5 px-4 pt-5 pb-6">
        <div className="flex flex-col gap-1.5">
          <h1 className={ui.heading}>{t("manage.moveTitle")}</h1>
          <p className="m-0 text-sm leading-snug text-muted-foreground">{moveText}</p>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl bg-muted px-3.5 py-3 text-sm">
          <span className="text-muted-foreground">{t("manage.current")}</span>
          <span className="text-right font-semibold">
            {t("manage.currentValue", {
              when: `${shortDay(appointment.starts_at, zone)} · ${formatTime(appointment.starts_at, zone)}`,
              name: firstName(own.display_name),
            })}
          </span>
        </div>

        {noticeAlert}

        {whoSection}

        <section aria-labelledby="manage-h-day" className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between">
            <h2 id="manage-h-day" className={ui.section}>
              {t("schedule.day")}
            </h2>
            <span className={ui.hint}>{monthHeading(day)}</span>
          </div>
          <DayStrip
            days={strip}
            selected={day}
            onPick={(next) => {
              setDay(next);
              pick(null);
            }}
          />
        </section>

        <section aria-labelledby="manage-h-time" className="flex flex-col gap-3">
          <h2 id="manage-h-time" className={ui.section}>
            {t("schedule.time")}
          </h2>
          {timeSlots(false)}
        </section>
      </div>
    </BookingColumn>
  );
}
