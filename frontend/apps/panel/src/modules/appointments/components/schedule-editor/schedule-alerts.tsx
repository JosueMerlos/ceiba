import { useTranslation } from "@ceiba/i18n";
import type { SlotDraft, SlotProblem } from "../../lib/schedule";
import { useWeekdayLabels } from "../../lib/use-weekday-labels";
import { FormAlert } from "../form-alert";

interface ScheduleAlertsProps {
  drafts: readonly SlotDraft[];
  /** Only shown after a save was tried. */
  problems: ReadonlyMap<string, SlotProblem>;
  /** Already user-facing messages from a failed save (the 422 on `slots`). */
  serverMessages: readonly string[];
}

/** Why the week cannot be saved: one line per day and problem, and what the server answered. */
export function ScheduleAlerts({ drafts, problems, serverMessages }: ScheduleAlertsProps) {
  const { t } = useTranslation("appointments");
  const dayLabels = useWeekdayLabels();
  const byDay = new Map<number, Set<SlotProblem>>();
  for (const [key, problem] of problems) {
    const slot = drafts.find((item) => item.key === key);
    if (slot) byDay.set(slot.weekday, (byDay.get(slot.weekday) ?? new Set()).add(problem));
  }
  const dayMessages = [...byDay].flatMap(([weekday, list]) =>
    [...list].map((problem) =>
      t("catalog.schedule.errors.inDay", {
        day: dayLabels[weekday] ?? "",
        message: t(`catalog.schedule.errors.${problem}`),
      }),
    ),
  );
  return (
    <>
      <FormAlert messages={dayMessages} />
      <FormAlert
        messages={serverMessages.map((message) => t("catalog.schedule.errors.server", { message }))}
      />
    </>
  );
}
