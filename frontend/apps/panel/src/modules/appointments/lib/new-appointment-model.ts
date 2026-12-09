import type { AvailabilitySlot } from "../api/agenda-availability";
import type { Service, ServiceOverride } from "../api/catalog";
import type { TimeOff, WeeklyScheduleSlot } from "../api/shared";
import { visibleAppointments, type AgendaAppointment } from "./agenda-model";
import type { Interval } from "./effective-schedule";
import {
  addDays,
  clockOfMinutes,
  dayInZone,
  minutesOfWall,
  toWallClock,
  todayInZone,
  weekdayOf,
  type PlainDate,
  type WallClock,
} from "./agenda-time";

/** A professional's id, or whoever the engine assigns. */
export type ProfessionalChoice = string;
export const ANYONE = "any";

/** The hour asked for. Without a professional ("anyone" or a resource's gap) whoever the engine assigns is accepted. */
export interface WantedSlot {
  startsAt: string;
  professionalId: string | null;
}

export interface DayCell {
  day: PlainDate;
  isToday: boolean;
  /** "idle": nothing asked yet, so the day is neither free nor full. */
  state: "idle" | "free" | "full" | "closed";
  count: number;
}

export type MissingPart = "customer" | "service" | "hour";

const STRIP_DAYS = 7;
const NOON = 12 * 60;

const instant = (iso: string) => Date.parse(iso);

export const stripDays = (start: PlainDate, today: PlainDate): PlainDate[] => {
  const first = start > today ? start : today;
  return Array.from({ length: STRIP_DAYS }, (_, index) => addDays(first, index));
};

interface Asked {
  choice: ProfessionalChoice;
  serviceIds: readonly string[];
}

/**
 * Hours are lost for what was asked: with "anyone" the whole hour goes, not only the person the engine had picked, and
 * other services may still fit in it.
 */
export const lostKey = ({ choice, serviceIds }: Asked, startsAt: string) =>
  [choice, ...serviceIds, instant(startsAt)].join("|");

/** The preparation before the service takes the professional's time too, so it cannot start in the past either. */
export const offeredSlots = (
  slots: readonly AvailabilitySlot[],
  {
    now,
    lost,
    bufferBeforeMinutes,
    ...asked
  }: Asked & { now: Date; lost: ReadonlySet<string>; bufferBeforeMinutes: number },
) => {
  const earliest = now.getTime() + bufferBeforeMinutes * 60_000;
  return slots.filter(
    (slot) => instant(slot.starts_at) >= earliest && !lost.has(lostKey(asked, slot.starts_at)),
  );
};

export function slotsByDay(slots: readonly AvailabilitySlot[], timeZone: string) {
  const days = new Map<PlainDate, AvailabilitySlot[]>();
  for (const slot of slots) {
    const day = dayInZone(slot.starts_at, timeZone);
    const known = days.get(day);
    if (known) known.push(slot);
    else days.set(day, [slot]);
  }
  return days;
}

export function dayCells({
  days,
  today,
  byDay,
  schedule,
}: {
  days: readonly PlainDate[];
  today: PlainDate;
  /** Null until the hours are known. */
  byDay: ReadonlyMap<PlainDate, readonly AvailabilitySlot[]> | null;
  /** The branch's week, or null when it is unknown: unknown is not closed. */
  schedule: readonly Pick<WeeklyScheduleSlot, "weekday">[] | null;
}): DayCell[] {
  return days.map((day) => {
    const count = byDay?.get(day)?.length ?? 0;
    const closed = !!schedule && !schedule.some((slot) => slot.weekday === weekdayOf(day));
    const state = count > 0 ? "free" : closed ? "closed" : byDay ? "full" : "idle";
    return { day, isToday: day === today, state, count };
  });
}

/** The day picked, while the strip still has it; otherwise the first one the branch opens. */
export function shownDay(cells: readonly DayCell[], picked: PlainDate | null): PlainDate {
  const cell =
    cells.find(({ day }) => day === picked) ??
    cells.find(({ state }) => state !== "closed") ??
    cells[0]!;
  return cell.day;
}

export function splitByNoon(slots: readonly AvailabilitySlot[], timeZone: string) {
  const morning: AvailabilitySlot[] = [];
  const afternoon: AvailabilitySlot[] = [];
  for (const slot of slots) {
    const minute = minutesOfWall(toWallClock(slot.starts_at, timeZone));
    (minute < NOON ? morning : afternoon).push(slot);
  }
  return { morning, afternoon };
}

/** The hour asked for, as long as it is still offered with the person it was chosen with. */
export function findWanted(slots: readonly AvailabilitySlot[], wanted: WantedSlot | null) {
  if (!wanted) return null;
  return (
    slots.find(
      (slot) =>
        instant(slot.starts_at) === instant(wanted.startsAt) &&
        (wanted.professionalId === null || slot.professional_id === wanted.professionalId),
    ) ?? null
  );
}

/** Where a new appointment starts: the agenda's day or gap, never a day or an hour already gone at the branch. */
export function seedFromAgenda({
  date,
  startsAt,
  professionalId,
  now,
  timeZone,
}: {
  date: PlainDate;
  startsAt: string | null;
  professionalId: string | null;
  now: Date;
  timeZone: string;
}) {
  const today = todayInZone(timeZone, now);
  const upcoming = startsAt && instant(startsAt) >= now.getTime() ? startsAt : null;
  // In a week the agenda's day may be later than the gap: a gap already gone starts over from today.
  const day = upcoming ? dayInZone(upcoming, timeZone) : startsAt ? today : date;
  return {
    day: day > today ? day : today,
    choice: professionalId ?? ANYONE,
    wanted: upcoming ? { startsAt: upcoming, professionalId } : null,
  };
}

/** Each service with the duration and price of the branch. A price of 0 set by the branch is a real price. */
export function effectiveServices(
  services: readonly Service[],
  overrides: readonly ServiceOverride[],
): Service[] {
  const own = new Map(overrides.map((item) => [item.service_id, item]));
  return services.map((service) => ({
    ...service,
    duration_minutes: own.get(service.id)?.duration_minutes ?? service.duration_minutes,
    price_minor: own.get(service.id)?.price_minor ?? service.price_minor,
  }));
}

export const missingService = (
  professional: { service_ids: readonly string[] },
  serviceIds: readonly string[],
) => serviceIds.find((id) => !professional.service_ids.includes(id)) ?? null;

export function missingParts({
  hasCustomer,
  serviceIds,
  chosen,
}: {
  hasCustomer: boolean;
  serviceIds: readonly string[];
  chosen: AvailabilitySlot | null;
}): MissingPart[] {
  return [
    ...(hasCustomer ? [] : (["customer"] as const)),
    ...(serviceIds.length > 0 ? [] : (["service"] as const)),
    ...(chosen ? [] : (["hour"] as const)),
  ];
}

/**
 * What surrounds the new appointment in the professional's day. `freeUntil` is only told when everything that could take
 * that time is known; the listing covers one branch, so it says nothing about someone who also works in another.
 */
export function dayContext({
  chosen,
  timeZone,
  appointments,
  openings,
  timeOffs,
  worksElsewhere,
}: {
  chosen: AvailabilitySlot;
  timeZone: string;
  appointments: readonly AgendaAppointment[] | null;
  openings: readonly Interval[] | null;
  timeOffs: readonly Pick<TimeOff, "starts_at" | "ends_at">[] | null;
  worksElsewhere: boolean;
}): { previous: AgendaAppointment | null; freeUntil: WallClock | null } {
  const start = instant(chosen.starts_at);
  const end = instant(chosen.ends_at);
  const others = visibleAppointments(appointments ?? []);
  const previous =
    others
      .filter((item) => instant(item.ends_at) <= start)
      .sort((a, b) => instant(b.ends_at) - instant(a.ends_at))[0] ?? null;
  if (!appointments || !openings || !timeOffs || worksElsewhere) {
    return { previous, freeUntil: null };
  }

  const endWall = toWallClock(chosen.ends_at, timeZone);
  const endMinute = minutesOfWall(endWall);
  const shift = openings.find(([opens, closes]) => opens <= endMinute && endMinute < closes);
  if (!shift) return { previous, freeUntil: null };
  const taken = [...others, ...timeOffs]
    .filter((item) => instant(item.starts_at) >= end)
    .map((item) => toWallClock(item.starts_at, timeZone));
  const closes = `${endWall.slice(0, 10)}T${clockOfMinutes(shift[1])}`;
  const freeUntil = [closes, ...taken].sort()[0]!;
  return { previous, freeUntil: freeUntil > endWall ? freeUntil : null };
}
