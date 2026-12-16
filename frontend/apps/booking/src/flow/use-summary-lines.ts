import { formatDuration, formatList, formatTime, useTranslation } from "@ceiba/i18n";
import { money, shortDay } from "./format";
import type { MissingDetail } from "./model";
import type { BookingFlow } from "./use-booking-flow";

const MISSING_KEYS = {
  name: "footer.missingName",
  phone: "footer.missingPhone",
  email: "footer.missingEmail",
} as const satisfies Record<MissingDetail, string>;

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

/**
 * The one action that moves the booking forward and the lines that go with it, for whichever summary is on screen.
 * `pending` says what is still missing (or why to wait), and is empty once the step can move on.
 */
export function useSummaryAction(flow: BookingFlow) {
  const { t } = useTranslation("booking");
  const { state, chosen, page } = flow;
  const submitting = state.submission.status === "submitting";
  const limited = state.submission.status === "limited";
  const whenShort = useWhenShort(flow);
  const withLine = useWithLine(flow);
  const currency = page.company.currency;
  const minutes = chosen.reduce((sum, service) => sum + service.durationMinutes, 0);
  const price = chosen.reduce((sum, service) => sum + service.priceMinor, 0);

  const view = () => {
    if (state.step === 1) {
      const ready = chosen.length > 0;
      return {
        ready,
        label: t("footer.continue"),
        main: ready
          ? t("footer.servicesSummary", {
              services: t("footer.servicesCount", { count: chosen.length }),
              duration: formatDuration(minutes),
              price: money(price, currency),
            })
          : t("footer.pickService"),
        sub: ready ? t("footer.payAfter") : "",
        pending: ready ? "" : t("footer.pickService"),
        action: () => flow.go(2, { conflict: false }),
      };
    }
    if (state.step === 2) {
      const ready = state.slot !== null && flow.capable.length > 0;
      return {
        ready,
        label: t("footer.continue"),
        main: ready ? whenShort : t("footer.pickTime"),
        sub: ready
          ? withLine
          : t("footer.chosenServices", {
              services: chosen.map((service) => service.name).join(" + "),
              duration: formatDuration(minutes),
            }),
        pending: ready ? "" : t("footer.pickTime"),
        action: flow.toDetails,
      };
    }
    const missing = flow.missing.map((detail) => t(MISSING_KEYS[detail]));
    const pending = limited
      ? t("footer.waitLimited")
      : missing.length > 0
        ? t("footer.missing", { list: formatList(missing) })
        : "";
    return {
      ready: missing.length === 0 && !limited && !submitting,
      label: t(submitting ? "footer.booking" : "footer.confirm"),
      main: pending || t("footer.total", { price: money(price, currency) }),
      sub: whenShort,
      pending,
      action: () => void flow.confirm(),
    };
  };
  return { ...view(), submitting, minutes, price };
}

export type SummaryAction = ReturnType<typeof useSummaryAction>;
