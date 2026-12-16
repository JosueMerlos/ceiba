import { dateBlock, dayTile, formatCurrency, formatTime } from "@ceiba/i18n";
import { localDay } from "./model";

const LOCALE = "es-NI";
const longWeekday = new Intl.DateTimeFormat(LOCALE, { weekday: "long", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat(LOCALE, { month: "long", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat(LOCALE, {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
// Calendar days are formatted at noon UTC so no zone can move them.
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase(LOCALE) + text.slice(1);

/** "miércoles 9": a day inside a sentence. */
export const dayName = (day: string) =>
  `${longWeekday.format(noon(day))} ${Number(day.slice(8, 10))}`;

/** "jueves 10 de diciembre". */
export const dayWithMonth = (day: string) => `${dayName(day)} de ${longMonth.format(noon(day))}`;

/** "Jueves 10 de diciembre". */
export const longDay = (day: string) => capitalize(dayWithMonth(day));

/** "Diciembre 2026". */
export const monthHeading = (day: string) =>
  capitalize(monthYear.format(noon(day)).replace(" de ", " "));

const shortMonth = new Intl.DateTimeFormat(LOCALE, { month: "short", timeZone: "UTC" });

/** The ends of a range of days: { from: "9", to: "15 dic" }, or { from: "28 dic", to: "3 ene" } across months. */
export function dayRange(first: string, last: string) {
  const month = (day: string) => shortMonth.format(noon(day)).replace(".", "");
  const number = (day: string) => String(Number(day.slice(8, 10)));
  return {
    from:
      first.slice(0, 7) === last.slice(0, 7) ? number(first) : `${number(first)} ${month(first)}`,
    to: `${number(last)} ${month(last)}`,
  };
}

/** "jue 10 dic": a day in a one-line summary. */
export function shortDay(instant: string, timeZone: string) {
  const { month, day } = dateBlock(instant, timeZone);
  const { weekday } = dayTile(localDay(instant, timeZone));
  return `${weekday} ${day} ${month}`;
}

/** "10:15": the time without its period, for a grid already split into morning and afternoon. */
export const clockOnly = (instant: string, timeZone: string) =>
  formatTime(instant, timeZone).replace(/\s*[ap]\.\s*m\.$/, "");

export const money = (minor: number, currency: "NIO" | "USD") =>
  formatCurrency(minor / 100, currency);

/** "2270 1234" for "+50522701234": the national number the way it is said aloud. */
export function nationalPhone(e164: string) {
  const national = e164.replace(/^\+505/, "").replace(/\D/g, "");
  return national.length === 8 ? `${national.slice(0, 4)} ${national.slice(4)}` : national;
}

export const groupDigits = (digits: string) =>
  digits.length > 4 ? `${digits.slice(0, 4)} ${digits.slice(4)}` : digits;

export const telLink = (e164: string) => `tel:${e164}`;
export const whatsappLink = (e164: string) => `https://wa.me/${e164.replace(/\D/g, "")}`;
export const mapsLink = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

/** "Rosa" for "Rosa Martínez": how a professional is named on a short button or line. */
export const firstName = (name: string) => name.split(" ")[0] ?? name;
