import type { components } from "@ceiba/api-client";

export type BookingPage = components["schemas"]["PublicBookingPage"];
export type Branch = BookingPage["branches"][number];
export type Professional = BookingPage["professionals"][number];
export type WeeklyHours = Branch["weekly_hours"];
export type Slot = components["schemas"]["AvailabilitySlot"];

export interface BookableService {
  id: string;
  name: string;
  category: string | null;
  durationMinutes: number;
  priceMinor: number;
}

export const STRIP_DAYS = 14;

/** The company's services with the branch's own duration and price where it sets them. */
export function effectiveServices(page: BookingPage, branchId: string): BookableService[] {
  const overrides = new Map(
    page.branches
      .find((branch) => branch.id === branchId)
      ?.service_overrides.map((o) => [o.service_id, o]) ?? [],
  );
  return page.services.map((service) => {
    const override = overrides.get(service.id);
    return {
      id: service.id,
      name: service.name,
      category: service.category,
      durationMinutes: override?.duration_minutes ?? service.duration_minutes,
      priceMinor: override?.price_minor ?? service.price_minor,
    };
  });
}

export function summarize(services: readonly BookableService[]) {
  return {
    count: services.length,
    minutes: services.reduce((sum, service) => sum + service.durationMinutes, 0),
    priceMinor: services.reduce((sum, service) => sum + service.priceMinor, 0),
  };
}

/** Who works at the branch and does EVERY chosen service: one person attends the whole visit. */
export function capableProfessionals(
  page: BookingPage,
  branchId: string,
  serviceIds: readonly string[],
): Professional[] {
  if (serviceIds.length === 0) return [];
  return page.professionals.filter(
    (person) =>
      person.branch_ids.includes(branchId) &&
      serviceIds.every((id) => person.service_ids.includes(id)),
  );
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : "";
  return `${first}${last}`.toLocaleUpperCase("es-NI");
}

const dayFormats = new Map<string, Intl.DateTimeFormat>();

/** "2026-12-09": the branch's calendar day of an instant, whatever the browser's zone. */
export function localDay(instant: string | Date, timeZone: string): string {
  let format = dayFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dayFormats.set(timeZone, format);
  }
  return format.format(typeof instant === "string" ? new Date(instant) : instant);
}

const hourFormats = new Map<string, Intl.DateTimeFormat>();

function localHour(instant: string, timeZone: string): number {
  let format = hourFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" });
    hourFormats.set(timeZone, format);
  }
  return Number(format.format(new Date(instant)));
}

export function addDays(day: string, count: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

const weekdayOf = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay();

export interface StripDay {
  day: string;
  today: boolean;
  closed: boolean;
}

/** Two weeks from the branch's today; a weekday with no opening hours is closed. */
export function dayStrip(today: string, hours: WeeklyHours): StripDay[] {
  const open = new Set(hours.map((slot) => slot.weekday));
  return Array.from({ length: STRIP_DAYS }, (_, index) => {
    const day = addDays(today, index);
    return { day, today: index === 0, closed: !open.has(weekdayOf(day)) };
  });
}

/** From the first opening to the last closing of that day, or null when the branch is closed. */
export function todayHours(
  hours: WeeklyHours,
  day: string,
): { opens: string; closes: string } | null {
  const slots = hours.filter((slot) => slot.weekday === weekdayOf(day));
  if (slots.length === 0) return null;
  return {
    opens: slots.map((slot) => slot.opens_at).sort()[0]!,
    closes: slots
      .map((slot) => slot.closes_at)
      .sort()
      .at(-1)!,
  };
}

export function slotsOn(slots: readonly Slot[], day: string, timeZone: string): Slot[] {
  return slots.filter((slot) => localDay(slot.starts_at, timeZone) === day);
}

export function splitByNoon(slots: readonly Slot[], timeZone: string) {
  const morning = slots.filter((slot) => localHour(slot.starts_at, timeZone) < 12);
  const afternoon = slots.filter((slot) => localHour(slot.starts_at, timeZone) >= 12);
  return { morning, afternoon };
}

/** The earliest free start on a day AFTER `day`, or null. */
export function nextFreeSlot(slots: readonly Slot[], day: string, timeZone: string): Slot | null {
  const later = slots
    .filter((slot) => localDay(slot.starts_at, timeZone) > day)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  return later[0] ?? null;
}

export interface VisitorDetails {
  name: string;
  phone: string;
  email: string;
}

export type MissingDetail = "name" | "phone" | "email";

// Ruby's URI::MailTo::EMAIL_REGEXP, the rule the API applies (ASCII only); an empty email is no email.
const EMAIL =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
// Only what no Nicaraguan number can be (a first digit of 0, 3, 4 or 9): the API checks the full numbering plan, which
// changes, and names the phone in its 422. Blocking a valid number here would leave the visitor no way to book.
const PHONE = /^[125-8]\d{7}$/;
/** The API takes at most this many services in one appointment. */
export const MAX_SERVICES = 5;

export const isValidEmail = (email: string) => EMAIL.test(email.trim());

/** What still keeps the visitor from confirming, in the form's order. */
export function missingDetails(details: VisitorDetails): MissingDetail[] {
  const missing: MissingDetail[] = [];
  if (details.name.trim().length < 2) missing.push("name");
  if (!PHONE.test(details.phone)) missing.push("phone");
  if (details.email.trim() !== "" && !isValidEmail(details.email)) missing.push("email");
  return missing;
}
