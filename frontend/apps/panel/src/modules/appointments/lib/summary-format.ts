import {
  formatMinor,
  formatMonthHeading,
  formatNumber,
  type Translate,
} from "@ceiba/i18n";
import type { components } from "@ceiba/api-client";

export type Summary = components["schemas"]["AppointmentsSummary"];
export type SummaryPeriod = Summary["period"];
export type SummaryUnit = SummaryPeriod["unit"];
type Money = components["schemas"]["AvailabilityPrice"];

const NBSP = "\u00a0";
// A calendar day of the company: read in UTC at noon, so no zone can move it.
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const longMonth = new Intl.DateTimeFormat("es-NI", { month: "long", timeZone: "UTC" });
// Three letters: ICU writes September as "sept".
const monthName = (day: string, style: "long" | "short") => {
  const name = longMonth.format(noon(day));
  return style === "long" ? name : name.slice(0, 3);
};
const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase("es-NI") + text.slice(1);
const dayNumber = (day: string) => Number(day.slice(8));
const year = (day: string) => day.slice(0, 4);
const threeMonths = (from: string) => {
  const last = noon(from);
  last.setUTCMonth(last.getUTCMonth() + 2);
  return `${monthName(from, "short")} – ${monthName(last.toISOString().slice(0, 10), "short")}`;
};

/** "Diciembre 2026", "Oct – dic 2026" or "2026". */
export function periodLabel({ unit, from }: Pick<SummaryPeriod, "unit" | "from">): string {
  if (unit === "month") return formatMonthHeading(noon(from), "UTC");
  if (unit === "year") return year(from);
  return `${capitalize(threeMonths(from))} ${year(from)}`;
}

/** How far the series goes: "del 1 al 15 de diciembre". */
export function periodNote({ unit, from, through }: SummaryPeriod, t: Translate): string {
  return t(`summary.series.note.${unit}`, {
    first: monthName(from, "long"),
    day: dayNumber(through),
    month: monthName(through, "long"),
  });
}

/** Monday-based ISO week of a calendar day. */
function isoWeek(day: string): number {
  const date = noon(day);
  // The week belongs to the year of its Thursday.
  date.setUTCDate(date.getUTCDate() + 3 - ((date.getUTCDay() + 6) % 7));
  const firstDay = Date.UTC(date.getUTCFullYear(), 0, 1);
  return Math.floor((date.getTime() - firstDay) / (7 * 86_400_000)) + 1;
}

export function bucketLabel(from: string, unit: Summary["series"]["unit"]): string {
  if (unit === "day") return String(dayNumber(from));
  if (unit === "week") return `S${isoWeek(from)}`;
  return monthName(from, "short");
}

export function money({ amount_minor, currency }: Money): string {
  // Cents are dropped only when there are none: an amount is never rounded.
  return formatMinor(amount_minor, currency as "NIO" | "USD").replace(/\.00$/, "");
}

export const percent = (value: number) => `${formatNumber(value)}${NBSP}%`;

const signed = (value: number) => `${value < 0 ? "\u2212" : "+"}${formatNumber(Math.abs(value))}`;

/** The name of what the period is compared with: "noviembre", "jul – sep" or "2025". */
function previousName({ period, comparison }: Summary): string {
  if (period.unit === "month") return monthName(comparison.from, "long");
  if (period.unit === "year") return year(comparison.from);
  return threeMonths(comparison.from);
}

/** The four variations, in the order of the figures: attended, no shows, online and revenue. */
export function figureDeltas(summary: Summary, t: Translate): [string, string, string, string] {
  const { period, figures, comparison } = summary;
  const nothing: [string, string, string, string] = ["", "", "", ""];
  if (figures.bookings === 0) return nothing;
  const only = (text: string): [string, string, string, string] => [text, "", "", ""];
  if (comparison.first_period) return only(t(`summary.delta.first.${period.unit}`));
  const before = comparison.figures;
  if (!before) {
    return only(t(`summary.delta.${period.in_progress ? "emptyStretch" : "emptyPeriod"}`));
  }

  const previousPeriod = t("summary.delta.previousPeriod");
  const change = (current: number, base: number, previous: string) => {
    if (base === 0) return "";
    const value = Math.round(((current - base) / base) * 100);
    if (value === 0) return t("summary.delta.same", { previous });
    return t("summary.delta.change", { value: signed(value), previous });
  };
  const points = (current: number | null, base: number | null) => {
    if (current === null || base === null) return "";
    // Both arrive rounded: round again only to shed the floating point error.
    const value = Math.round((current - base) * 10) / 10;
    if (value === 0) return t("summary.delta.same", { previous: previousPeriod });
    return t("summary.delta.points", {
      count: Math.abs(value),
      value: signed(value),
      previous: previousPeriod,
    });
  };
  const name = previousName(summary);
  const attendedAgainst = period.in_progress
    ? t("summary.delta.toDate", { previous: name })
    : name;

  return [
    change(figures.attended, before.attended, attendedAgainst),
    points(figures.no_show_rate, before.no_show_rate),
    points(figures.online_rate, before.online_rate),
    change(figures.revenue.amount_minor, before.revenue.amount_minor, previousPeriod),
  ];
}

export function greetingKey(timeZone: string, now: Date): "morning" | "afternoon" | "evening" {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(now),
  );
  if (hour < 12) return "morning";
  return hour < 19 ? "afternoon" : "evening";
}
