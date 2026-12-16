import type { BookingFlow } from "../flow/use-booking-flow";
import { useSummaryAction } from "../flow/use-summary-lines";
import { SummaryButton } from "./summary-button";
import { ui } from "./ui";

/** What has been chosen so far and the one action that moves the booking forward. */
export function SummaryFooter({ flow }: { flow: BookingFlow }) {
  const summary = useSummaryAction(flow);
  const { main, sub, ready, submitting } = summary;

  return (
    <footer
      data-testid="booking-footer"
      className="flex shrink-0 flex-col gap-2.5 border-t border-border bg-background px-4 pt-3 pb-4 shadow-[0_-8px_24px_color-mix(in_oklab,var(--foreground)_6%,transparent)]"
    >
      <div aria-live="polite" className="flex min-h-[38px] flex-col justify-center gap-0.5">
        <span
          className={`text-[15px] ${ready || submitting ? "font-bold text-foreground" : "font-semibold text-muted-foreground"}`}
        >
          {main}
        </span>
        {sub && <span className={`truncate ${ui.hint}`}>{sub}</span>}
      </div>
      <SummaryButton summary={summary} />
    </footer>
  );
}
