import type { MetricsPeriod } from "@ceiba/api-client";
import { defaultLocale, formatNumber } from "@ceiba/i18n";

export const NONE = "—";

export const percent = (value: number | null) =>
  value === null ? NONE : `${formatNumber(value)} %`;

export const decimal = (value: number | null) =>
  value === null ? NONE : formatNumber(value, { maximumFractionDigits: 1 });

/** A calendar day ("2027-02-08"): read in UTC so no zone moves it. */
function calendarDay(month: "short" | "long", join: string) {
  const formatter = new Intl.DateTimeFormat(defaultLocale, {
    day: "numeric",
    month,
    timeZone: "UTC",
  });
  return (day: string) => {
    const parts = formatter.formatToParts(new Date(`${day}T12:00:00Z`));
    const part = (type: string) => parts.find((item) => item.type === type)!.value;
    return `${part("day")}${join}${part("month").replace(".", "")}`;
  };
}

/** "8 feb". */
export const shortDay = calendarDay("short", " ");
/** "8 de febrero". */
export const longDay = calendarDay("long", " de ");

/** The value of `?periodo=` for each period the API offers. */
export const PERIODS = [
  { key: "4_weeks", param: "4", label: "four" },
  { key: "8_weeks", param: "8", label: "eight" },
  { key: "since_signup", param: "alta", label: "sinceSignup" },
] as const satisfies readonly { key: MetricsPeriod; param: string; label: string }[];
