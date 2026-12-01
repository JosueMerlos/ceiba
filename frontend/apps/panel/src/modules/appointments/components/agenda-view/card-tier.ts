import type { AgendaDensity } from "./types";

/** Pixels per hour of the day view: the week's height in comfortable, shorter rows in compact. */
export const HOUR_HEIGHT: Record<AgendaDensity, number> = {
  comfortable: 64,
  compact: 48,
};

// The gap the library leaves around a card, so neighbors never touch.
const CARD_GUTTER_PX = 4;
const FULL_FROM_PX = 52;
const TWO_FROM_PX = 38;
const NAME_FROM_PX = 22;

/** Client, service and time / client and service / client / a minimal line. */
export type CardTier = "full" | "two" | "name" | "mini";

/** The height an appointment of this length takes on screen, in pixels. */
export const cardHeight = (minutes: number, density: AgendaDensity) =>
  (minutes * HOUR_HEIGHT[density]) / 60 - CARD_GUTTER_PX;

/**
 * Columns have a fixed minimum width, so what a card can show depends on its height: the same appointment changes with
 * the density. Decided from the duration, never by measuring the DOM.
 */
export function cardTier(minutes: number, density: AgendaDensity): CardTier {
  const height = cardHeight(minutes, density);
  if (height >= FULL_FROM_PX) return "full";
  if (height >= TWO_FROM_PX) return "two";
  if (height >= NAME_FROM_PX) return "name";
  return "mini";
}
