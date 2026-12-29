import { formatTime, plainDateParts, type TFunction } from "@ceiba/i18n";
import { asWholeDays } from "./time-off-days";
import { utcToLocalInput } from "./zoned-time";

/** A date this far from today needs its year to be read right. */
const YEAR_SHOWN_BEYOND_DAYS = 180;

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * An absence as one reads it, in the branch's zone: «Jue 31 dic, todo el día», «Lun 11 al vie 15 ene, 5 días» or, with
 * hours, «Vie 25 dic, de 9:00 a. m. a 12:00 p. m.».
 */
export function timeOffLabel(
  timeOff: { starts_at: string; ends_at: string },
  timeZone: string,
  today: string,
  t: TFunction<"appointments">,
): string {
  const year = (day: string, parts: { year: string }) =>
    Math.abs(Date.parse(day) - Date.parse(today)) > YEAR_SHOWN_BEYOND_DAYS * 86_400_000
      ? ` ${parts.year}`
      : "";
  const date = (day: string, { month = true } = {}) => {
    const parts = plainDateParts(day);
    const base = `${parts.weekday} ${parts.day}`;
    return month ? `${base} ${parts.month}${year(day, parts)}` : base;
  };

  const whole = asWholeDays(timeOff, timeZone);
  if (whole) {
    const { firstDay, lastDay, count } = whole;
    if (count === 1) {
      return t("catalog.timeOffs.wholeDay", { date: capitalized(date(firstDay)) });
    }
    // The month is said once when both ends share it.
    const sameMonth = firstDay.slice(0, 7) === lastDay.slice(0, 7);
    return t("catalog.timeOffs.wholeDays", {
      first: capitalized(date(firstDay, { month: !sameMonth })),
      last: date(lastDay),
      count,
    });
  }

  const firstDay = utcToLocalInput(timeOff.starts_at, timeZone).slice(0, 10);
  const lastDay = utcToLocalInput(timeOff.ends_at, timeZone).slice(0, 10);
  const values = {
    first: capitalized(date(firstDay)),
    last: date(lastDay),
    start: formatTime(timeOff.starts_at, timeZone),
    end: formatTime(timeOff.ends_at, timeZone),
  };
  return t(
    firstDay === lastDay ? "catalog.timeOffs.sameDayHours" : "catalog.timeOffs.spanHours",
    values,
  );
}
