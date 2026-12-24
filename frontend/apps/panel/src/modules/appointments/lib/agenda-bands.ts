import type { TFunction } from "@ceiba/i18n";
import type { AgendaBlock, ClosedReason } from "./agenda-model";
import { clockOfWall } from "./agenda-time";
import type { OwnerKind } from "./effective-schedule";

const SPAN_KEY = {
  professional: { allDay: "absentAllDay", from: "absentFrom", between: "absentBetween" },
  resource: {
    allDay: "outOfServiceAllDay",
    from: "outOfServiceFrom",
    between: "outOfServiceBetween",
  },
} as const satisfies Record<OwnerKind, Record<string, string>>;

const CLOSED_KEY = {
  professional: { branch: "branchClosed", owner: "ownerOff", unknown: null },
  resource: { branch: "branchClosed", owner: "resourceOff", unknown: null },
} as const satisfies Record<OwnerKind, Record<ClosedReason, string | null>>;

/** The text of a band: an absence with its reason, or why the hours are closed; busy time and unknown hours have none. */
export function bandLabel(
  block: AgendaBlock,
  ownerKind: OwnerKind,
  t: TFunction<"appointments">,
  /** In support the server keeps every reason: say so, or it reads as an absence without one. */
  reasonHidden = false,
): string | undefined {
  switch (block.kind) {
    case "busy":
      return undefined;
    case "closed": {
      const key = CLOSED_KEY[ownerKind][block.reason];
      return key ? t(`agenda.band.${key}`) : undefined;
    }
    case "absence": {
      const text = t(`agenda.band.${SPAN_KEY[ownerKind][block.span]}`, {
        start: clockOfWall(block.start),
        end: clockOfWall(block.end),
      });
      const reason = reasonHidden ? t("agenda.band.reasonHidden") : block.reason?.trim();
      return reason ? t("agenda.band.withReason", { text, reason }) : text;
    }
  }
}
