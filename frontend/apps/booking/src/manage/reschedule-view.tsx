import { formatDuration, formatList, formatTime, useTranslation } from "@ceiba/i18n";
import { useEffect, useState } from "react";
import {
  fetchManagedAvailability,
  type ManagedAppointment,
  rescheduleManaged,
} from "../api/manage-api";
import { isAbort } from "../api/public-api";
import { BookingColumn } from "../booking/booking-column";
import { DayStrip, SlotGrid } from "../booking/day-strip";
import { AlertIcon } from "../booking/icons";
import { ui } from "../booking/ui";
import { dayName, monthHeading, shortDay } from "../flow/format";
import {
  addDays,
  dayStrip,
  localDay,
  nextFreeSlot,
  type Slot,
  slotsOn,
  splitByNoon,
  STRIP_DAYS,
} from "../flow/model";
import { newIdempotencyKey } from "../flow/use-booking-flow";
import type { ManageContext } from "./manage-app";
import { durationMinutes } from "./manage-format";
import { ManageHeader } from "./manage-header";

const ANYONE = "any";
const firstName = (name: string) => name.split(" ")[0] ?? name;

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
  const [conflict, setConflict] = useState(false);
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
      .then((slots) => setAvailability({ key: queryKey, status: "ready", slots }))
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
    else if (result.status === "taken") {
      setTaken((current) => new Set(current).add(chosen.starts_at));
      setConflict(true);
      pick(null);
      setRound((value) => value + 1);
    } else if (result.status === "invalid") context.invalid();
    else if (result.status === "outside") context.reload();
    else setFailed(true);
  };

  const footer = (
    <div className="flex flex-col gap-2.5 px-4 pt-3 pb-4">
      <div data-testid="manage-footer-status" aria-live="polite" className="flex flex-col gap-0.5">
        {chosen ? (
          <>
            <span className="text-[15px] font-bold">
              {t("manage.chosen", {
                day: shortDay(chosen.starts_at, zone),
                start: formatTime(chosen.starts_at, zone),
                end: formatTime(
                  new Date(Date.parse(chosen.starts_at) + minutes * 60_000).toISOString(),
                  zone,
                ),
              })}
            </span>
            <span className={ui.hint}>
              {t("manage.withOne", {
                name:
                  context.page?.professionals.find((person) => person.id === chosen.professional_id)
                    ?.display_name ??
                  (chosen.professional_id === own.id ? own.display_name : t("manage.anyone")),
              })}
            </span>
          </>
        ) : (
          <>
            <span className="text-[15px] font-bold">{t("manage.pick")}</span>
            <span className={ui.hint}>{t("manage.keeps")}</span>
          </>
        )}
      </div>
      {failed && (
        <p role="alert" className="m-0 text-sm text-destructive">
          {t("manage.moveFailed")}
        </p>
      )}
      <button
        type="button"
        onClick={confirm}
        aria-disabled={!chosen}
        aria-busy={busy}
        className={chosen ? ui.primary : ui.primaryOff}
      >
        {t("manage.confirm")}
      </button>
    </div>
  );

  return (
    <BookingColumn
      header={
        <ManageHeader page={context.page} subtitle={t("manage.headerMove")} onBack={onBack} />
      }
      footer={footer}
    >
      <div className="flex flex-col gap-5 px-4 pt-5 pb-6">
        <div className="flex flex-col gap-1.5">
          <h1 className={ui.heading}>{t("manage.moveTitle")}</h1>
          <p className="m-0 text-sm leading-snug text-muted-foreground">
            {t("manage.moveText", {
              services: formatList(appointment.services.map((service) => service.name)),
              duration: formatDuration(minutes),
            })}
          </p>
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

        {conflict && (
          <p
            role="alert"
            className="m-0 flex gap-2.5 rounded-xl bg-warning px-3.5 py-3 text-sm leading-snug text-warning-foreground"
          >
            <AlertIcon />
            <span>
              <strong>{t("schedule.conflictStrong")}</strong> {t("manage.conflictText")}
            </span>
          </p>
        )}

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
          <Times
            availability={availability}
            slots={slots}
            day={day}
            zone={zone}
            chosen={chosen}
            onPick={pick}
            onDay={(next) => {
              setDay(next);
              pick(null);
            }}
            onRetry={() => setRound((value) => value + 1)}
          />
        </section>
      </div>
    </BookingColumn>
  );
}

function Times({
  availability,
  slots,
  day,
  zone,
  chosen,
  onPick,
  onDay,
  onRetry,
}: {
  availability: Availability;
  slots: Slot[];
  day: string;
  zone: string;
  chosen: Slot | null;
  onPick: (slot: Slot) => void;
  onDay: (day: string) => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation("booking");
  if (availability.status === "loading" && slots.length === 0) {
    return (
      <p role="status" className={`m-0 ${ui.hint}`}>
        {t("schedule.loading")}
      </p>
    );
  }
  if (availability.status === "error") {
    return (
      <div className="flex flex-col gap-2.5">
        <p role="alert" className="m-0 text-sm text-muted-foreground">
          {t("schedule.loadError")}
        </p>
        <button type="button" onClick={onRetry} className={ui.ghost}>
          {t("schedule.retry")}
        </button>
      </div>
    );
  }

  const ofDay = slotsOn(slots, day, zone);
  if (ofDay.length === 0) {
    const next = nextFreeSlot(slots, day, zone);
    const nextDay = next ? localDay(next.starts_at, zone) : null;
    return (
      <div className="flex flex-col gap-2.5 rounded-xl border border-dashed border-input p-4">
        <p className="m-0 font-semibold">{t("schedule.noSlotsAnyone", { day: dayName(day) })}</p>
        <p className="m-0 text-sm leading-snug text-muted-foreground">
          {next && nextDay
            ? t("schedule.nextSlot", {
                day: dayName(nextDay),
                time: formatTime(next.starts_at, zone),
              })
            : t("schedule.noNext")}
        </p>
        {nextDay && (
          <button type="button" onClick={() => onDay(nextDay)} className={ui.soft}>
            {t("schedule.seeDay", { day: dayName(nextDay) })}
          </button>
        )}
      </div>
    );
  }

  const { morning, afternoon } = splitByNoon(ofDay, zone);
  const isChosen = (slot: Slot) =>
    chosen?.starts_at === slot.starts_at && chosen.professional_id === slot.professional_id;
  return (
    <>
      {[
        { label: t("schedule.morning"), slots: morning },
        { label: t("schedule.afternoon"), slots: afternoon },
      ]
        .filter((group) => group.slots.length > 0)
        .map((group) => (
          <SlotGrid
            key={group.label}
            label={group.label}
            slots={group.slots}
            timeZone={zone}
            isChosen={isChosen}
            onPick={onPick}
          />
        ))}
    </>
  );
}
