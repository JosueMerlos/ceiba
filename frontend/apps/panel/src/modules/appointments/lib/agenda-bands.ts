import type { TFunction } from "@ceiba/i18n";
import type { AgendaBlock } from "./agenda-model";
import { clockOfWall } from "./agenda-time";

const SPAN_KEY = {
  professional: { allDay: "absentAllDay", from: "absentFrom", between: "absentBetween" },
  resource: {
    allDay: "outOfServiceAllDay",
    from: "outOfServiceFrom",
    between: "outOfServiceBetween",
  },
} as const;

/** The text of a band: an absence with its reason, or why the hours are closed; unknown hours have none. */
export function bandLabel(
  block: AgendaBlock,
  ownerKind: "professional" | "resource",
  t: TFunction<"appointments">,
): string | undefined {
  if (block.kind === "closed") {
    if (block.reason === "branch") return t("agenda.band.branchClosed");
    if (block.reason === "owner") {
      return t(ownerKind === "professional" ? "agenda.band.ownerOff" : "agenda.band.resourceOff");
    }
    return undefined;
  }
  if (block.kind !== "absence") return undefined;
  const text = t(`agenda.band.${SPAN_KEY[ownerKind][block.span]}`, {
    start: clockOfWall(block.start),
    end: clockOfWall(block.end),
  });
  const reason = block.reason?.trim();
  return reason ? t("agenda.band.withReason", { text, reason }) : text;
}
