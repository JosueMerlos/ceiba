import type { SummaryAction } from "../flow/use-summary-lines";
import { ui } from "./ui";

/** The step's main action; while booking it spins and takes no second tap. */
export function SummaryButton({ summary }: { summary: SummaryAction }) {
  const { ready, submitting, label, action } = summary;
  return (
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
  );
}
