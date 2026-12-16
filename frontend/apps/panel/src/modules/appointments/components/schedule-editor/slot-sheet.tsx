import { useTranslation } from "@ceiba/i18n";
import { BottomSheet, Button } from "@ceiba/ui";
import { BranchTimeField } from "../../../../platform/forms/branch-fields";
import type { SlotProblem } from "../../lib/schedule";
import type { PopoverDraft } from "./schedule-editor-state";

const EDGES = [
  ["start", "from"],
  ["end", "to"],
] as const;

/** Desde/Hasta/Quitar of one slot on a phone: the list editor's pills open it instead of editing inline. */
export function SlotSheet({
  popover,
  day,
  problem,
  onChange,
  onDone,
  onRemove,
  onClose,
}: {
  popover: PopoverDraft | null;
  /** The slot's weekday name, lowercase: «Franja del lunes». */
  day: string;
  problem: SlotProblem | null;
  onChange(range: { start: string; end: string }): void;
  onDone(): void;
  onRemove(): void;
  onClose(): void;
}) {
  const { t } = useTranslation("appointments");
  return (
    <BottomSheet
      open={popover !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("catalog.schedule.sheet.title", { day })}
    >
      {popover ? (
        <div className="grid gap-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            {EDGES.map(([edge, labelKey]) => {
              const label = t(`catalog.schedule.popover.${labelKey}`);
              return (
                <div key={edge} className="grid gap-1.5">
                  <span aria-hidden="true" className="text-sm font-semibold">
                    {label}
                  </span>
                  <BranchTimeField
                    aria-label={label}
                    aria-invalid={problem ? true : undefined}
                    value={popover[edge]}
                    onChange={(clock) =>
                      onChange({ start: popover.start, end: popover.end, [edge]: clock })
                    }
                    className="h-12 w-full rounded-[10px] text-base"
                  />
                </div>
              );
            })}
          </div>
          {problem ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {t(`catalog.schedule.errors.${problem}`)}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="h-[52px] rounded-xl px-4 font-bold text-destructive hover:text-destructive"
              onClick={onRemove}
            >
              {t("catalog.schedule.removeSlot")}
            </Button>
            <Button
              type="button"
              className="h-[52px] flex-1 rounded-xl font-bold"
              disabled={problem !== null}
              onClick={onDone}
            >
              {t("catalog.schedule.popover.done")}
            </Button>
          </div>
        </div>
      ) : null}
    </BottomSheet>
  );
}
