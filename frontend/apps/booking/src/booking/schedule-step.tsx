import { dayTile, formatDuration, formatTime, formatZoneName, useTranslation } from "@ceiba/i18n";
import { clockOnly, dayName, dayWithMonth, money, monthHeading } from "../flow/format";
import { dayStrip, localDay, nextFreeSlot, slotsOn, splitByNoon, type Slot } from "../flow/model";
import { ANYONE, type BookingFlow } from "../flow/use-booking-flow";
import { AlertIcon, PeopleIcon } from "./icons";
import { PersonAvatar } from "./person-avatar";
import { ui } from "./ui";

const firstName = (name: string) => name.split(" ")[0] ?? name;

export function ChosenServices({ flow, onChange }: { flow: BookingFlow; onChange: () => void }) {
  const { t } = useTranslation("booking");
  const minutes = flow.chosen.reduce((sum, service) => sum + service.durationMinutes, 0);
  const price = flow.chosen.reduce((sum, service) => sum + service.priceMinor, 0);
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-border py-1.5 pr-1.5 pl-3.5">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">
          {flow.chosen.map((service) => service.name).join(" + ")}
        </span>
        <span className={ui.hint}>
          {t("services.meta", {
            duration: formatDuration(minutes),
            price: money(price, flow.page.company.currency),
          })}
        </span>
      </span>
      <button type="button" onClick={onChange} className={ui.link}>
        {t("header.change")}
      </button>
    </div>
  );
}

export function ScheduleStep({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const { state, capable } = flow;
  const back = () => window.history.back();

  return (
    <div className="flex flex-col gap-[18px] px-4 pt-4 pb-5">
      <ChosenServices flow={flow} onChange={back} />

      {state.conflict && (
        <div role="alert" className={ui.notice}>
          <span className="mt-px">
            <AlertIcon />
          </span>
          <span>
            <strong>{t("schedule.conflictStrong")}</strong> {t("schedule.conflictText")}
          </span>
        </div>
      )}

      {capable.length === 0 ? (
        <div
          role="alert"
          className="flex flex-col gap-2.5 rounded-xl border border-border bg-muted/50 p-3.5"
        >
          <p className="m-0 font-semibold">{t("schedule.noProsTitle")}</p>
          <p className="m-0 text-sm text-muted-foreground">{t("schedule.noProsText")}</p>
          <button type="button" onClick={back} className={ui.soft}>
            {t("schedule.changeServices")}
          </button>
        </div>
      ) : (
        <>
          <WhoSection flow={flow} />
          <DaySection flow={flow} />
          <section aria-labelledby="booking-h-time" className="flex flex-col gap-3">
            <h2 id="booking-h-time" className={ui.section}>
              {t("schedule.time")}
            </h2>
            <TimeSlots flow={flow} />
          </section>
        </>
      )}
    </div>
  );
}

function WhoSection({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const { capable, chosenProfessional, professionalId, page, branch } = flow;
  const atBranch = page.professionals.filter((person) =>
    person.branch_ids.includes(branch.id),
  ).length;
  const pick = (id: string) => flow.set({ professionalId: id, slot: null, conflict: false });
  const people = [{ id: ANYONE, display_name: t("schedule.anyone") }, ...capable];
  const hint = [
    chosenProfessional
      ? t("schedule.oneHint", { name: firstName(chosenProfessional.display_name) })
      : t("schedule.anyHint"),
    capable.length < atBranch ? t("schedule.someMissing") : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section aria-labelledby="booking-h-who" className="flex flex-col gap-2">
      <h2 id="booking-h-who" className={ui.section}>
        {t("schedule.who")}
      </h2>
      <div className="booking-row -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {people.map((person) => {
          const selected = person.id === professionalId;
          const isAnyone = person.id === ANYONE;
          return (
            <button
              key={person.id}
              type="button"
              aria-pressed={selected}
              onClick={() => pick(person.id)}
              className={`flex w-[76px] shrink-0 flex-col items-center gap-1.5 rounded-xl px-1 py-2 text-foreground ${
                selected ? ui.selected : "border-[1.5px] border-transparent bg-background"
              }`}
            >
              {isAnyone ? (
                <span
                  aria-hidden="true"
                  className={`grid size-12 place-items-center rounded-full ${selected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}
                >
                  <PeopleIcon />
                </span>
              ) : (
                <PersonAvatar
                  name={person.display_name}
                  size="lg"
                  tone={selected ? "selected" : "muted"}
                />
              )}
              <span className="text-[13px] leading-tight font-semibold">
                {isAnyone ? person.display_name : firstName(person.display_name)}
              </span>
            </button>
          );
        })}
      </div>
      <p className={`m-0 leading-snug ${ui.hint}`}>{hint}</p>
    </section>
  );
}

function DaySection({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const { state, branch, today } = flow;
  const strip = dayStrip(today, branch.weekly_hours);

  return (
    <section aria-labelledby="booking-h-day" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h2 id="booking-h-day" className={ui.section}>
          {t("schedule.day")}
        </h2>
        <span className={ui.hint}>{monthHeading(state.day)}</span>
      </div>
      <div className="booking-row -mx-4 flex gap-2 overflow-x-auto px-4">
        {strip.map(({ day, today: isToday, closed }) => {
          const selected = day === state.day;
          const tile = dayTile(day);
          const label = dayWithMonth(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={selected}
              aria-disabled={closed}
              aria-label={
                isToday
                  ? t("schedule.dayAriaToday", { day: label })
                  : closed
                    ? t("schedule.dayAriaClosed", { day: label })
                    : label
              }
              onClick={() => !closed && flow.set({ day, slot: null, conflict: false })}
              className={`flex h-[72px] w-14 shrink-0 flex-col items-center justify-center gap-[3px] rounded-xl ${
                selected
                  ? "bg-primary text-primary-foreground"
                  : closed
                    ? "cursor-not-allowed border border-border bg-muted/50 text-muted-foreground"
                    : "border border-border bg-background text-foreground"
              }`}
            >
              <span className="text-xs">{tile.weekday}</span>
              <span className="text-lg leading-none font-bold">{tile.day}</span>
              <span
                className={`min-h-2.5 text-[10px] leading-none ${selected ? "text-primary-foreground" : "text-muted-foreground"}`}
              >
                {isToday ? t("schedule.today") : closed ? t("schedule.closed") : ""}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function TimeSlots({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const { state, availability, slots, branch, chosenProfessional } = flow;
  const zone = branch.time_zone;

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
        <button type="button" onClick={availability.refresh} className={ui.ghost}>
          {t("schedule.retry")}
        </button>
      </div>
    );
  }

  const ofDay = slotsOn(slots, state.day, zone);
  if (ofDay.length === 0) {
    const next = nextFreeSlot(slots, state.day, zone);
    const nextDay = next ? localDay(next.starts_at, zone) : null;
    return (
      <div className="flex flex-col gap-2.5 rounded-xl border border-dashed border-input p-4">
        <p className="m-0 font-semibold">
          {chosenProfessional
            ? t("schedule.noSlotsOne", {
                name: firstName(chosenProfessional.display_name),
                day: dayName(state.day),
              })
            : t("schedule.noSlotsAnyone", { day: dayName(state.day) })}
        </p>
        <p className="m-0 text-sm leading-snug text-muted-foreground">
          {next && nextDay
            ? t("schedule.nextSlot", {
                day: dayName(nextDay),
                time: formatTime(next.starts_at, zone),
              })
            : t("schedule.noNext")}
        </p>
        {nextDay && (
          <button
            type="button"
            onClick={() => flow.set({ day: nextDay, slot: null })}
            className={ui.soft}
          >
            {t("schedule.seeDay", { day: dayName(nextDay) })}
          </button>
        )}
        {chosenProfessional && (
          <button
            type="button"
            onClick={() => flow.set({ professionalId: ANYONE, slot: null })}
            className={ui.ghost}
          >
            {t("schedule.tryAnyone")}
          </button>
        )}
      </div>
    );
  }

  const { morning, afternoon } = splitByNoon(ofDay, zone);
  const groups = [
    { label: t("schedule.morning"), slots: morning },
    { label: t("schedule.afternoon"), slots: afternoon },
  ].filter((group) => group.slots.length > 0);
  const isChosen = (slot: Slot) => state.slot?.starts_at === slot.starts_at;

  return (
    <>
      {groups.map((group) => (
        <div key={group.label} className="flex flex-col gap-2">
          <p className={`m-0 ${ui.hint}`}>{group.label}</p>
          <div className="grid grid-cols-3 gap-2">
            {group.slots.map((slot) => (
              <button
                key={slot.starts_at}
                type="button"
                aria-pressed={isChosen(slot)}
                aria-label={formatTime(slot.starts_at, zone)}
                onClick={() => flow.set({ slot, conflict: false })}
                className={`h-12 rounded-[10px] text-[15px] font-semibold tabular-nums ${
                  isChosen(slot)
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background text-foreground"
                }`}
              >
                {clockOnly(slot.starts_at, zone)}
              </button>
            ))}
          </div>
        </div>
      ))}
      <p className="m-0 text-xs text-muted-foreground">
        {t("schedule.zone", { city: formatZoneName(zone) })}
      </p>
    </>
  );
}
