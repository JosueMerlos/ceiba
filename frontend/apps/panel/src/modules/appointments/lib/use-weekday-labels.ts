import { useTranslation } from "@ceiba/i18n";
import { useMemo } from "react";
import { WEEK_ORDER } from "./agenda-time";

/** The weekday names, keyed by the contract's number. */
export function useWeekdayLabels(): Record<number, string> {
  const { t } = useTranslation("appointments");
  return useMemo(
    () =>
      Object.fromEntries(
        WEEK_ORDER.map((weekday) => [weekday, t(`catalog.schedule.days.${weekday}`)]),
      ),
    [t],
  );
}
