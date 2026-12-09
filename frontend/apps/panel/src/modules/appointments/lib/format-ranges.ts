import { formatClock, type TFunction } from "@ceiba/i18n";

/** A day's ranges as one reads them: «9:00 a. m. – 1:00 p. m., 2:00 p. m. – 6:00 p. m.». */
export const formatRanges = (
  ranges: ReadonlyArray<readonly [string, string]>,
  t: TFunction<"appointments">,
) =>
  ranges
    .map(([start, end]) =>
      t("catalog.schedule.slotRange", { start: formatClock(start), end: formatClock(end) }),
    )
    .join(", ");
