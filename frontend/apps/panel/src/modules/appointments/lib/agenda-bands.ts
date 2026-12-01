import { formatClock, type TFunction } from "@ceiba/i18n";
import type { AgendaBlock } from "./agenda-model";

const SPAN_KEY = {
  professional: { allDay: "absentAllDay", from: "absentFrom", between: "absentBetween" },
  resource: {
    allDay: "outOfServiceAllDay",
    from: "outOfServiceFrom",
    between: "outOfServiceBetween",
  },
} as const;

/** The text of an absence's band, "Ausente desde las 2:00 p. m. · Cita médica"; closed hours have none. */
export function bandLabel(
  block: AgendaBlock,
  ownerKind: "professional" | "resource",
  t: TFunction<"appointments">,
): string | undefined {
  if (block.kind !== "absence") return undefined;
  const text = t(`agenda.band.${SPAN_KEY[ownerKind][block.span ?? "between"]}`, {
    start: formatClock(block.start.slice(11, 16)),
    end: formatClock(block.end.slice(11, 16)),
  });
  const reason = block.reason?.trim();
  return reason ? t("agenda.band.withReason", { text, reason }) : text;
}
