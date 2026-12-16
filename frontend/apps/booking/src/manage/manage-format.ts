import { formatList, formatTime, type TFunction } from "@ceiba/i18n";
import type { ManagedAppointment } from "../api/manage-api";
import { dayName, longDay } from "../flow/format";
import { localDay } from "../flow/model";

type T = TFunction<"booking">;

/** "un día antes y 2 horas antes": when the reminders go out. */
export function reminderOffsets(t: T, minutes: readonly number[]) {
  const unit = (value: number) =>
    value % 1440 === 0
      ? t("manage.reminders.day", { count: value / 1440 })
      : value % 60 === 0
        ? t("manage.reminders.hour", { count: value / 60 })
        : t("manage.reminders.minute", { count: value });
  return formatList(minutes.map((value) => t("manage.reminders.before", { offsets: unit(value) })));
}

/** "Jueves 10 de diciembre, 10:15 a. m., con Rosa Martínez.": the appointment in one sentence. */
export function appointmentSentence(t: T, appointment: ManagedAppointment) {
  const zone = appointment.branch.time_zone;
  return t("manage.summary", {
    day: longDay(localDay(appointment.starts_at, zone)),
    time: formatTime(appointment.starts_at, zone),
    name: appointment.professional.display_name,
  });
}

/** "jueves 10 a las 6:15 a. m.": the last moment the customer may change it. */
export function limitWhen(t: T, appointment: ManagedAppointment) {
  const zone = appointment.branch.time_zone;
  return t("manage.limitWhen", {
    day: dayName(localDay(appointment.changeable_until, zone)),
    time: formatTime(appointment.changeable_until, zone),
  });
}

export const durationMinutes = (appointment: ManagedAppointment) =>
  Math.round((Date.parse(appointment.ends_at) - Date.parse(appointment.starts_at)) / 60_000);
