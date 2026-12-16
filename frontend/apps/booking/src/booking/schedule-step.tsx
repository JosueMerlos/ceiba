import { formatDuration, formatZoneName, useTranslation } from "@ceiba/i18n";
import { dayName, firstName, money, monthHeading } from "../flow/format";
import { dayStrip } from "../flow/model";
import { ANYONE, type BookingFlow } from "../flow/use-booking-flow";
import { DayStrip } from "./day-strip";
import { WeekDays } from "./week-days";
import { AlertIcon, PeopleIcon } from "./icons";
import { PersonAvatar } from "./person-avatar";
import { TimeSlots as SharedTimeSlots } from "./time-slots";
import { step, ui } from "./ui";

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

export function ScheduleStep({ flow, wide = false }: { flow: BookingFlow; wide?: boolean }) {
  const { t } = useTranslation("booking");
  const { state, capable } = flow;
  const back = () => window.history.back();

  return (
    <div className="flex flex-col gap-[18px] px-4 pt-4 pb-5 lg:gap-6 lg:p-0">
      {/* On a computer «Su cita» lists the services and the step indicator leads back to them. */}
      {wide ? (
        <h1 className={step.heading}>{t("schedule.title")}</h1>
      ) : (
        <ChosenServices flow={flow} onChange={back} />
      )}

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
          <WhoSection flow={flow} wide={wide} />
          <DaySection flow={flow} wide={wide} />
          <section aria-labelledby="booking-h-time" className="flex flex-col gap-3">
            <h2 id="booking-h-time" className={step.section}>
              {t("schedule.time")}
            </h2>
            <TimeSlots flow={flow} wide={wide} />
          </section>
        </>
      )}
    </div>
  );
}

function WhoSection({ flow, wide }: { flow: BookingFlow; wide: boolean }) {
  const { t } = useTranslation("booking");
  const { capable, chosenProfessional, professionalId, page, branch } = flow;
  const atBranch = page.professionals.filter((person) =>
    person.branch_ids.includes(branch.id),
  ).length;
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
    <section aria-labelledby="booking-h-who" className="flex flex-col gap-2 lg:gap-2.5">
      <h2 id="booking-h-who" className={step.section}>
        {t("schedule.who")}
      </h2>
      <div className="booking-row -mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:gap-2.5 lg:px-0">
        {people.map((person) => {
          const Option = wide ? PersonCard : PersonChip;
          return (
            <Option
              key={person.id}
              person={person}
              anyone={person.id === ANYONE}
              selected={person.id === professionalId}
              onPick={() => flow.pickProfessional(person.id)}
            />
          );
        })}
      </div>
      <p className={`m-0 leading-snug ${ui.hint}`}>{hint}</p>
    </section>
  );
}

type PersonOption = {
  person: { id: string; display_name: string };
  anyone: boolean;
  selected: boolean;
  onPick: () => void;
};

function PersonFace({ person, anyone, selected }: Omit<PersonOption, "onPick">) {
  if (!anyone)
    return (
      <PersonAvatar name={person.display_name} size="lg" tone={selected ? "selected" : "muted"} />
    );
  return (
    <span
      aria-hidden="true"
      className={`grid size-12 place-items-center rounded-full ${selected ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}
    >
      <PeopleIcon />
    </span>
  );
}

/** The phone's narrow chip: the face over a first name, in a row that scrolls. */
function PersonChip({ onPick, ...option }: PersonOption) {
  const { person, anyone, selected } = option;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={`flex w-[76px] shrink-0 flex-col items-center gap-1.5 rounded-xl px-1 py-2 text-foreground ${
        selected ? ui.selected : "border-[1.5px] border-transparent bg-background"
      }`}
    >
      <PersonFace {...option} />
      <span className="text-[13px] leading-tight font-semibold">
        {anyone ? person.display_name : firstName(person.display_name)}
      </span>
    </button>
  );
}

/** The computer's card: the face beside the full name and what choosing it means. */
function PersonCard({ onPick, ...option }: PersonOption) {
  const { t } = useTranslation("booking");
  const { person, anyone, selected } = option;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      className={`flex h-16 min-w-[200px] shrink-0 items-center gap-2.5 rounded-[14px] pr-4 pl-2.5 text-foreground ${selected ? ui.selected : ui.idle}`}
    >
      <PersonFace {...option} />
      <span className="flex flex-col gap-px text-left">
        <span className="text-sm font-semibold">{person.display_name}</span>
        <span className="text-xs text-muted-foreground">
          {t(anyone ? "schedule.anyoneSub" : "schedule.oneSub")}
        </span>
      </span>
    </button>
  );
}

function DaySection({ flow, wide }: { flow: BookingFlow; wide: boolean }) {
  const { t } = useTranslation("booking");
  const { state, branch, today } = flow;
  const strip = dayStrip(today, branch.weekly_hours);

  if (wide)
    return (
      <section aria-labelledby="booking-h-day" className="flex flex-col gap-2.5">
        <WeekDays days={strip} selected={state.day} onPick={flow.pickDay} />
      </section>
    );
  return (
    <section aria-labelledby="booking-h-day" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h2 id="booking-h-day" className={ui.section}>
          {t("schedule.day")}
        </h2>
        <span className={ui.hint}>{monthHeading(state.day)}</span>
      </div>
      <DayStrip days={strip} selected={state.day} onPick={flow.pickDay} />
    </section>
  );
}

function TimeSlots({ flow, wide }: { flow: BookingFlow; wide: boolean }) {
  const { t } = useTranslation("booking");
  const { state, availability, slots, branch, chosenProfessional } = flow;
  const zone = branch.time_zone;
  return (
    <SharedTimeSlots
      status={availability.status}
      slots={slots}
      day={state.day}
      zone={zone}
      isChosen={(slot) => state.slot?.starts_at === slot.starts_at}
      onPick={flow.pickSlot}
      onDay={flow.pickDay}
      onRetry={availability.refresh}
      wideGrid={wide}
      emptyTitle={
        chosenProfessional
          ? t("schedule.noSlotsOne", {
              name: firstName(chosenProfessional.display_name),
              day: dayName(state.day),
            })
          : t("schedule.noSlotsAnyone", { day: dayName(state.day) })
      }
      emptyExtra={
        chosenProfessional && (
          <button type="button" onClick={() => flow.pickProfessional(ANYONE)} className={ui.ghost}>
            {t("schedule.tryAnyone")}
          </button>
        )
      }
      footer={
        <p className="m-0 text-xs text-muted-foreground">
          {t("schedule.zone", { city: formatZoneName(zone) })}
        </p>
      }
    />
  );
}
