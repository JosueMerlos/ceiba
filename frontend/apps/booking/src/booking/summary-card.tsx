import { formatDuration, useTranslation } from "@ceiba/i18n";
import { money } from "../flow/format";
import type { BookingFlow } from "../flow/use-booking-flow";
import { useSummaryAction, useWhenShort } from "../flow/use-summary-lines";
import { CalendarIcon, PeopleIcon } from "./icons";
import { PersonAvatar } from "./person-avatar";
import { SummaryButton } from "./summary-button";

const label = "text-xs text-muted-foreground";
const rule = <div aria-hidden="true" className="h-px bg-border" />;

/**
 * «Su cita» on a computer: what has been chosen, the total and the step's action, beside the step and fixed while the
 * page scrolls. It replaces the phone's footer, so its line of what is missing is the summary's only live region.
 */
export function SummaryCard({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const summary = useSummaryAction(flow);
  const whenShort = useWhenShort(flow);
  const currency = flow.page.company.currency;
  const who = flow.chosenProfessional ?? flow.assigned;

  return (
    <aside
      aria-labelledby="booking-card-title"
      className="sticky top-6 flex flex-col gap-3.5 rounded-2xl border border-border bg-background p-5 shadow-[0_8px_24px_color-mix(in_oklab,var(--foreground)_6%,transparent)]"
    >
      <h2 id="booking-card-title" className="m-0 font-display text-xl font-semibold">
        {t("card.title")}
      </h2>
      {flow.chosen.length > 0 ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {flow.chosen.map((service) => (
            <li key={service.id} className="flex justify-between gap-3 text-sm">
              <span>
                <span>{service.name}</span>{" "}
                <span className="text-muted-foreground">
                  · {formatDuration(service.durationMinutes)}
                </span>
              </span>
              <span className="shrink-0 font-semibold">{money(service.priceMinor, currency)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-muted-foreground">{t("card.noServices")}</p>
      )}
      {rule}
      <div className="flex items-center gap-2.5">
        {who ? (
          <PersonAvatar name={who.display_name} />
        ) : (
          <span
            aria-hidden="true"
            className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
          >
            <PeopleIcon />
          </span>
        )}
        <span className="flex min-w-0 flex-col gap-px">
          <span className={label}>{t("card.with")}</span>
          <span className="text-sm font-semibold">{who ? who.display_name : t("card.anyone")}</span>
        </span>
      </div>
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
        >
          <CalendarIcon />
        </span>
        <span className="flex min-w-0 flex-col gap-px">
          <span className={label}>{t("card.when")}</span>
          <span className="text-sm font-semibold">{whenShort || t("card.pickWhen")}</span>
        </span>
      </div>
      {rule}
      <div className="flex items-baseline justify-between">
        <span className="font-bold">{t("card.total")}</span>
        <span className="font-display text-[22px] font-bold">{money(summary.price, currency)}</span>
      </div>
      <p className="-mt-2 mb-0 text-[13px] text-muted-foreground">{t("footer.payAfter")}</p>
      <p aria-live="polite" className="m-0 text-[13px] text-muted-foreground empty:-mt-3.5">
        {summary.pending}
      </p>
      <SummaryButton summary={summary} />
    </aside>
  );
}
