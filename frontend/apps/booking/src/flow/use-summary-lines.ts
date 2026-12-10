import { formatTime, useTranslation } from "@ceiba/i18n";
import { shortDay } from "./format";
import type { BookingFlow } from "./use-booking-flow";

/** "jue 10 dic · 10:15 a. m. a 11:00 a. m.": the chosen slot in one line. */
export function useWhenShort(flow: BookingFlow) {
  const { t } = useTranslation("booking");
  const slot = flow.state.slot;
  if (!slot) return "";
  const zone = flow.branch.time_zone;
  return t("when.short", {
    day: shortDay(slot.starts_at, zone),
    start: formatTime(slot.starts_at, zone),
    end: formatTime(slot.ends_at, zone),
  });
}

/** "Con Ana Gómez" or, with «Cualquiera», who is free at that time. */
export function useWithLine(flow: BookingFlow) {
  const { t } = useTranslation("booking");
  if (flow.chosenProfessional)
    return t("footer.with", { name: flow.chosenProfessional.display_name });
  return flow.assigned ? t("footer.withAnyone", { name: flow.assigned.display_name }) : "";
}
