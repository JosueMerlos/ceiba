import { useSearchParams } from "react-router";
import { isPlainDate } from "./agenda-time";
import type { SummaryUnit } from "./summary-format";

export const UNITS: readonly SummaryUnit[] = ["month", "quarter", "year"];
const MONTHS: Record<SummaryUnit, number> = { month: 1, quarter: 3, year: 12 };

/** The first day of the month `steps` periods away from `date`: any day of a period names it. */
export function shiftPeriod(date: string, unit: SummaryUnit, steps: number): string {
  const [year = 0, month = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + steps * MONTHS[unit], 1)).toISOString().slice(0, 10);
}

/**
 * The period lives in the URL because changing branch remounts the page. Its date is `period_date`: the agenda, which may
 * share this address, already reads `date`.
 */
export function useSummaryPeriod() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("period_date");
  const unit = UNITS.find((each) => each === params.get("period")) ?? "month";
  const date = requested && isPlainDate(requested) ? requested : null;

  const write = (key: string, value: string) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set(key, value);
      return next;
    });

  return {
    unit,
    date,
    /** From the current period, another kind of period is the current one too: the address may still name its first day. */
    setUnit: (value: SummaryUnit, { fromCurrent }: { fromCurrent: boolean }) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.set("period", value);
        if (fromCurrent) next.delete("period_date");
        return next;
      }),
    setDate: (value: string) => write("period_date", value),
    /** Back to the current period. */
    clearDate: () =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("period_date");
        return next;
      }),
  };
}
