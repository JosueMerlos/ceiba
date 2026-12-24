import { defaultLocale } from "@ceiba/i18n";

const format = new Intl.DateTimeFormat(defaultLocale, {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "14:30" on the operator's own clock. */
export const clock = (iso: string) => format.format(new Date(iso));
