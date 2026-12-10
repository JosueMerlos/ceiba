import { formatDuration, formatList, useTranslation } from "@ceiba/i18n";
import { money } from "../flow/format";
import type { MissingDetail } from "../flow/model";
import type { BookingFlow } from "../flow/use-booking-flow";
import { useWhenShort, useWithLine } from "../flow/use-summary-lines";
import { ui } from "./ui";

const MISSING_KEYS = {
  name: "footer.missingName",
  phone: "footer.missingPhone",
  email: "footer.missingEmail",
} as const satisfies Record<MissingDetail, string>;

/** What has been chosen so far and the one action that moves the booking forward. */
export function SummaryFooter({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const { state, chosen, page } = flow;
  const submitting = state.submission.status === "submitting";
  const limited = state.submission.status === "limited";
  const whenShort = useWhenShort(flow);
  const withLine = useWithLine(flow);
  const currency = page.company.currency;
  const minutes = chosen.reduce((sum, service) => sum + service.durationMinutes, 0);
  const price = chosen.reduce((sum, service) => sum + service.priceMinor, 0);

  const view = (): {
    main: string;
    sub: string;
    label: string;
    ready: boolean;
    action: () => void;
  } => {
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
        action: flow.toDetails,
      };
    }
    const missing = flow.missing.map((detail) => t(MISSING_KEYS[detail]));
    return {
      ready: missing.length === 0 && !limited && !submitting,
      label: t(submitting ? "footer.booking" : "footer.confirm"),
      main: limited
        ? t("footer.waitLimited")
        : missing.length > 0
          ? t("footer.missing", { list: formatList(missing) })
          : t("footer.total", { price: money(price, currency) }),
      sub: whenShort,
      action: () => void flow.confirm(),
    };
  };
  const { main, sub, label, ready, action } = view();

  return (
    <footer className="flex shrink-0 flex-col gap-2.5 border-t border-border bg-background px-4 pt-3 pb-4 shadow-[0_-8px_24px_color-mix(in_oklab,var(--foreground)_6%,transparent)]">
      <div aria-live="polite" className="flex min-h-[38px] flex-col justify-center gap-0.5">
        <span
          className={`text-[15px] ${ready || submitting ? "font-bold text-foreground" : "font-semibold text-muted-foreground"}`}
        >
          {main}
        </span>
        {sub && <span className={`truncate ${ui.hint}`}>{sub}</span>}
      </div>
      <button
        type="button"
        data-testid="booking-footer-action"
        aria-disabled={!ready}
        onClick={() => ready && action()}
        className={
          submitting
            ? `${ui.primary} cursor-progress opacity-85`
            : ready
              ? ui.primary
              : ui.primaryOff
        }
      >
        {submitting && (
          <span
            aria-hidden="true"
            className="size-[18px] animate-spin rounded-full border-[2.5px] border-primary-foreground/40 border-t-primary-foreground motion-reduce:animate-none"
          />
        )}
        <span>{label}</span>
      </button>
    </footer>
  );
}
