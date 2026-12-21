import { useTranslation } from "@ceiba/i18n";
import { BottomSheet, Button, Checkbox } from "@ceiba/ui";
import { useState } from "react";
import { WEEK_ORDER } from "../../lib/agenda-time";
import type { SlotDraft } from "../../lib/schedule";
import { useWeekdayLabels } from "../../lib/use-weekday-labels";
import type { EditorAction } from "./schedule-editor-state";

const MONDAY = 1;
const TUESDAY_TO_FRIDAY = [2, 3, 4, 5];
// Monday to Friday, 9:00 to 18:00: the usual opening of a small business, as a starting point to adjust.
const WORKWEEK = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "18:00" }));

/**
 * Starting points for a new week: the usual workweek, Monday's hours copied to the other workdays in one click, and
 * Monday's hours copied to the days picked.
 */
export function ScheduleShortcuts({
  drafts,
  dispatch,
}: {
  drafts: readonly SlotDraft[];
  dispatch(action: EditorAction): void;
}) {
  const { t } = useTranslation("appointments");
  const dayLabels = useWeekdayLabels();
  const [picking, setPicking] = useState(false);
  const [targets, setTargets] = useState<number[]>([]);
  const mondayOpen = drafts.some((slot) => slot.weekday === MONDAY);
  const others = WEEK_ORDER.filter((weekday) => weekday !== MONDAY);

  return (
    <div className="flex gap-2 overflow-x-auto pt-1.5 [scrollbar-width:none]">
      <button
        type="button"
        onClick={() => dispatch({ type: "replace", slots: WORKWEEK })}
        className={CHIP}
      >
        {t("catalog.schedule.sheet.preset")}
      </button>
      <button
        type="button"
        disabled={!mondayOpen}
        onClick={() => dispatch({ type: "copy", targets: TUESDAY_TO_FRIDAY, from: MONDAY })}
        className={CHIP}
      >
        {t("catalog.schedule.sheet.copyWorkweek")}
      </button>
      <button
        type="button"
        disabled={!mondayOpen}
        onClick={() => {
          setTargets([]);
          setPicking(true);
        }}
        className={CHIP}
      >
        {t("catalog.schedule.sheet.copyMonday")}
      </button>
      <BottomSheet
        open={picking}
        onOpenChange={setPicking}
        title={t("catalog.schedule.sheet.copyTitle")}
      >
        <div className="grid gap-3.5">
          <ul className="grid gap-1">
            {others.map((weekday) => {
              const name = dayLabels[weekday] ?? "";
              const checked = targets.includes(weekday);
              return (
                <li key={weekday}>
                  <label className="flex h-11 items-center gap-3 text-base">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(on) =>
                        setTargets((current) =>
                          on === true
                            ? [...current, weekday]
                            : current.filter((day) => day !== weekday),
                        )
                      }
                    />
                    {name}
                  </label>
                </li>
              );
            })}
          </ul>
          <Button
            type="button"
            className="h-[52px] rounded-xl font-bold"
            disabled={targets.length === 0}
            onClick={() => {
              dispatch({ type: "copy", targets, from: MONDAY });
              setPicking(false);
            }}
          >
            {t("catalog.schedule.sheet.copy")}
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}

const CHIP =
  "h-9 shrink-0 rounded-full border border-input bg-card px-3 text-[0.8125rem] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50";
