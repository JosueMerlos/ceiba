import { formatClock } from "@ceiba/i18n";

/** Escapes a text so it matches itself inside a RegExp. */
export const escaping = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A schedule block's accessible name: on screen a time carries non-breaking spaces, so it is the formatted text itself. */
export const rangeName = (start: string, end: string) =>
  new RegExp(`${escaping(formatClock(start))} – ${escaping(formatClock(end))}`);
